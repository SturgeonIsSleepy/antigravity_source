import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  ConnectionStatus,
  OutboundKind,
  RememberedGeoState,
  RoutePolicy,
  Ruleset,
  TytyNode,
} from '../types/proxy';
import {
  type CameraMode,
  type SceneEvent,
  computeCameraShakeOffset,
  computeGlobeVisibility,
  computeRouteGraph,
  createInitialRigState,
  getGlobeCameraPose,
  resolveActiveGeoAnchors,
  stepGlobeCameraRig,
} from '../core/geoRoutes';
import { createEarthTextures } from '../scene/earthTextures';
import { SLATE_BLUE_PALETTE, createProceduralTextures } from '../scene/materials';
import { type FlightArcHandle, buildGlobeWorld, getOutboundHex } from '../scene/structures';

export interface ProxyScene3DProps {
  cameraMode: CameraMode;
  cameraRequestId: number;
  drawerOpen: boolean;
  connectionStatus: ConnectionStatus;
  routePolicy: RoutePolicy;
  ruleset: Ruleset;
  gcpGuardValid: boolean;
  selectedNode: TytyNode | null;
  selectedLandingNode: TytyNode | null;
  rememberedGeo: RememberedGeoState;
  gcpIp: string;
  sceneEvent: SceneEvent | null;
  onSelectBuilding: (buildingId: 'home' | 'tyty' | 'gcp') => void;
}

interface PacketSlot {
  arc: FlightArcHandle['id'];
  t: number;
  speed: number;
}

const PIN_IDS: Array<'home' | 'tyty' | 'gcp'> = ['home', 'tyty', 'gcp'];

export const ProxyScene3D: React.FC<ProxyScene3DProps> = ({
  cameraMode,
  cameraRequestId,
  drawerOpen,
  connectionStatus,
  routePolicy,
  ruleset,
  gcpGuardValid,
  selectedNode,
  selectedLandingNode,
  rememberedGeo,
  gcpIp,
  sceneEvent,
  onSelectBuilding,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const pinRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const wakeRenderRef = useRef<(() => void) | null>(null);

  const anchors = resolveActiveGeoAnchors(selectedNode, rememberedGeo, selectedLandingNode);

  const propsRef = useRef({
    cameraMode,
    cameraRequestId,
    drawerOpen,
    connectionStatus,
    routePolicy,
    ruleset,
    gcpGuardValid,
    selectedNode,
    selectedLandingNode,
    anchors,
    onSelectBuilding,
  });

  propsRef.current = {
    cameraMode,
    cameraRequestId,
    drawerOpen,
    connectionStatus,
    routePolicy,
    ruleset,
    gcpGuardValid,
    selectedNode,
    selectedLandingNode,
    anchors,
    onSelectBuilding,
  };

  const eventQueueRef = useRef<SceneEvent | null>(null);
  const lastProcessedEventIdRef = useRef<number>(0);

  useEffect(() => {
    if (sceneEvent && sceneEvent.id !== lastProcessedEventIdRef.current) {
      eventQueueRef.current = sceneEvent;
      wakeRenderRef.current?.();
    }
  }, [sceneEvent]);

  // Wake on-demand loop whenever reactive scene props change
  useEffect(() => {
    wakeRenderRef.current?.();
  }, [
    cameraMode,
    cameraRequestId,
    drawerOpen,
    connectionStatus,
    routePolicy,
    ruleset,
    gcpGuardValid,
    selectedNode?.id,
    selectedLandingNode?.id,
    gcpIp,
  ]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (probeGl) {
        const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = String(
          dbg ? probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : probeGl.getParameter(probeGl.RENDERER),
        );
        probeGl.getExtension('WEBGL_lose_context')?.loseContext();
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
      }
    } catch {
      isSoftwareGl = false;
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'low-power',
      alpha: false,
    });
    // Cap pixel ratio at 1.5x on HiDPI desktop screens to reduce GPU fill-rate by ~44%
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.appendChild(renderer.domElement);

    const palette = SLATE_BLUE_PALETTE;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(palette.background);
    scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const width0 = mount.clientWidth || window.innerWidth;
    const height0 = mount.clientHeight || window.innerHeight;
    const aspect0 = width0 / Math.max(1, height0);
    const camera = new THREE.PerspectiveCamera(39, aspect0, 0.1, 180);

    let rigState = createInitialRigState(
      propsRef.current.cameraMode,
      propsRef.current.anchors,
      propsRef.current.drawerOpen,
      aspect0,
    );
    camera.position.set(rigState.position.x, rigState.position.y, rigState.position.z);

    const hemiLight = new THREE.HemisphereLight(palette.hemiSky, palette.hemiGround, palette.hemiIntensity);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(palette.keyColor, palette.keyIntensity);
    keyLight.position.set(-18, 22, 22);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(palette.rimColor, palette.rimIntensity);
    rimLight.position.set(22, 10, -20);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const earthTex = createEarthTextures(maxAniso);
    const textures = createProceduralTextures(maxAniso);
    const world = buildGlobeWorld(palette, earthTex, textures, propsRef.current.anchors);
    scene.add(world.root);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(rigState.target.x, rigState.target.y, rigState.target.z);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 5.2;
    controls.maxDistance = 46.0;
    controls.enablePan = false;
    controls.update();

    let manualOverride = false;
    let userDragging = false;
    let lastCameraMode: CameraMode = propsRef.current.cameraMode;
    let lastCameraRequestId = propsRef.current.cameraRequestId;
    let lastDrawerOpen = propsRef.current.drawerOpen;
    let lastAnchorSignature = `${propsRef.current.anchors.home.code}|${propsRef.current.anchors.tyty.code}|${propsRef.current.anchors.gcp.code}`;
    let lastRoutePolicy: RoutePolicy = propsRef.current.routePolicy;

    const arcKeys: FlightArcHandle['id'][] = ['homeToTyty', 'tytyToGcp'];
    const packets: PacketSlot[] = [];
    for (let i = 0; i < world.packetCount; i++) {
      const arc = arcKeys[i % arcKeys.length];
      const idx = Math.floor(i / arcKeys.length);
      const count = Math.ceil(world.packetCount / arcKeys.length);
      packets.push({
        arc,
        t: (idx / count) % 1,
        speed: 0.22 + ((i * 13) % 7) * 0.02,
      });
    }

    const buildingBoost: Record<'home' | 'tyty' | 'gcp', number> = {
      home: 0,
      tyty: 0,
      gcp: 0,
    };
    let arcReveal = 1.0;
    const planeProgress: Record<FlightArcHandle['id'], number> = {
      homeToTyty: 0.2,
      tytyToGcp: 0.55,
    };
    let rejectArcAlpha = 0;
    let tracerActive = false;
    let tracerProgress = 0;
    let tracerOutbound: OutboundKind = 'chain';

    const scratchPos = new THREE.Vector3();
    const scratchTan = new THREE.Vector3();
    const scratchLook = new THREE.Vector3();
    const scratchUp = new THREE.Vector3();
    const scratchProj = new THREE.Vector3();
    const scratchWorldAnchor = new THREE.Vector3();
    const scratchAnchorNormal = new THREE.Vector3();
    const scratchToCam = new THREE.Vector3();
    const scratchObj = new THREE.Object3D();
    const scratchColor = new THREE.Color();
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-99, -99);

    let hoveredStationId: string | null = null;
    let lastRaycastMs = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const gl = renderer.getContext() as WebGL2RenderingContext;
    let alive = true;
    let rafId = 0;
    let timerId = 0;
    let isLoopRunning = false;
    let contextLost = false;
    let tabHidden = document.hidden;
    let lastFrameMs = performance.now();
    let elapsed = 0;

    const wakeRender = () => {
      if (!alive || contextLost || tabHidden) return;
      if (!isLoopRunning) {
        isLoopRunning = true;
        lastFrameMs = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };
    wakeRenderRef.current = wakeRender;

    const handleControlStart = () => {
      manualOverride = true;
      userDragging = true;
      wakeRender();
    };
    const handleControlEnd = () => {
      userDragging = false;
      wakeRender();
    };
    const handleControlChange = () => {
      wakeRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('end', handleControlEnd);
    controls.addEventListener('change', handleControlChange);

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const getVisibleInteractables = () =>
      world.interactables.filter((mesh) => mesh.parent?.visible !== false);

    const onPointerMove = (e: PointerEvent) => {
      updatePointerNdc(e.clientX, e.clientY);
      const now = performance.now();
      if (now - lastRaycastMs < 64) return;
      lastRaycastMs = now;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(getVisibleInteractables(), false);
      const nextId = hits.length > 0 ? String(hits[0].object.userData.stationId ?? '') : null;
      if (nextId !== hoveredStationId) {
        hoveredStationId = nextId || null;
        renderer.domElement.style.cursor = hoveredStationId ? 'pointer' : 'grab';
        wakeRender();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (dx * dx + dy * dy > 36) return;
      updatePointerNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(getVisibleInteractables(), false);
      if (hits.length > 0) {
        const stationId = hits[0].object.userData.stationId as 'home' | 'tyty' | 'gcp' | undefined;
        if (stationId) {
          manualOverride = false;
          propsRef.current.onSelectBuilding(stationId);
          wakeRender();
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      wakeRender();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      isLoopRunning = false;
    };
    const onContextRestored = () => {
      contextLost = false;
      wakeRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const onVisibility = () => {
      tabHidden = document.hidden;
      if (tabHidden) {
        isLoopRunning = false;
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);
      } else {
        wakeRender();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const scheduleNextFrame = (highResponsiveness: boolean) => {
      if (!alive || contextLost || tabHidden) {
        isLoopRunning = false;
        return;
      }

      if (!isSoftwareGl) {
        if (highResponsiveness) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          // Power-saving ~30 FPS cruise pacing while connected and camera is idle
          timerId = window.setTimeout(() => {
            if (alive && !tabHidden && !contextLost) {
              rafId = window.requestAnimationFrame(tick);
            } else {
              isLoopRunning = false;
            }
          }, 32);
        }
        return;
      }

      // Software WebGL fence-synchronized pacing
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl.flush();
          const poll = () => {
            if (!alive) {
              gl.deleteSync(sync);
              return;
            }
            const status = gl.clientWaitSync(sync, 0, 0);
            if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED || status === gl.WAIT_FAILED) {
              gl.deleteSync(sync);
              timerId = window.setTimeout(() => {
                if (alive && !tabHidden && !contextLost) {
                  rafId = window.requestAnimationFrame(tick);
                } else {
                  isLoopRunning = false;
                }
              }, 80);
            } else {
              timerId = window.setTimeout(poll, 5);
            }
          };
          poll();
          return;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const tick = () => {
      if (!alive || contextLost || tabHidden) {
        isLoopRunning = false;
        return;
      }

      const nowMs = performance.now();
      const dt = Math.min(Math.max((nowMs - lastFrameMs) / 1000, 0.001), 0.08);
      lastFrameMs = nowMs;
      elapsed += dt;
      const cur = propsRef.current;

      const anchorSig = `${cur.anchors.home.code}|${cur.anchors.tyty.code}|${cur.anchors.gcp.code}`;
      if (anchorSig !== lastAnchorSignature) {
        lastAnchorSignature = anchorSig;
        world.syncAnchors(cur.anchors);
        arcReveal = cur.connectionStatus === 'connected' ? 0.04 : 1.0;
        buildingBoost.tyty = 0.9;
      }

      if (cur.routePolicy !== lastRoutePolicy) {
        lastRoutePolicy = cur.routePolicy;
        arcReveal = cur.connectionStatus === 'connected' ? 0.04 : 1.0;
      }

      if (
        cur.cameraMode !== lastCameraMode ||
        cur.cameraRequestId !== lastCameraRequestId ||
        cur.drawerOpen !== lastDrawerOpen
      ) {
        manualOverride = false;
        rigState = {
          ...rigState,
          position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
          target: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
          fov: camera.fov,
        };
        lastCameraMode = cur.cameraMode;
        lastCameraRequestId = cur.cameraRequestId;
        lastDrawerOpen = cur.drawerOpen;
      }

      const ev = eventQueueRef.current;
      if (ev && ev.id !== lastProcessedEventIdRef.current) {
        lastProcessedEventIdRef.current = ev.id;
        eventQueueRef.current = null;
        if (ev.kind === 'connect_ignition') {
          buildingBoost.home = 1.1;
          buildingBoost.tyty = 1.2;
          buildingBoost.gcp = 1.3;
          arcReveal = 0.04;
          rigState.fovKick = 2.2;
          rigState.trauma = 0.22;
        } else if (ev.kind === 'route_switch') {
          arcReveal = cur.connectionStatus === 'connected' ? 0.04 : 1.0;
          buildingBoost.home = 0.6;
          buildingBoost.tyty = 0.6;
        } else if (ev.kind === 'disconnect_cool') {
          buildingBoost.home = 0.35;
          arcReveal = 1.0;
        } else if (ev.kind === 'firewall_sync' || ev.kind === 'ip_rotate') {
          buildingBoost.gcp = 1.4;
          rigState.fovKick = 1.8;
          rigState.trauma = ev.kind === 'ip_rotate' ? 0.28 : 0.16;
        } else if (ev.kind === 'route_preview') {
          if (ev.outbound !== 'direct') {
            tracerActive = true;
            tracerProgress = 0;
            tracerOutbound = ev.outbound ?? 'chain';
            const hex = getOutboundHex(tracerOutbound, palette);
            world.tracerCoreMat.color.setHex(hex);
            world.tracerCoreMat.emissive.setHex(hex);
            buildingBoost.home = 0.9;
            if (tracerOutbound === 'reject') {
              rejectArcAlpha = 1.0;
              buildingBoost.gcp = 1.0;
            }
          }
        }
      }

      let cameraMoving = false;
      if (!manualOverride) {
        const desired = getGlobeCameraPose(cur.cameraMode, cur.anchors, cur.drawerOpen, camera.aspect);
        rigState = stepGlobeCameraRig(
          rigState,
          cur.cameraMode,
          cur.anchors,
          cur.drawerOpen,
          dt,
          camera.aspect,
          5.6,
        );
        const posErr = Math.hypot(
          rigState.position.x - desired.position.x,
          rigState.position.y - desired.position.y,
          rigState.position.z - desired.position.z,
        );
        const tgtErr = Math.hypot(
          rigState.target.x - desired.target.x,
          rigState.target.y - desired.target.y,
          rigState.target.z - desired.target.z,
        );
        cameraMoving = posErr > 0.015 || tgtErr > 0.015 || rigState.trauma > 0.005 || Math.abs(rigState.fovKick) > 0.02;

        const shake = computeCameraShakeOffset(rigState.trauma, elapsed);
        camera.position.set(
          rigState.position.x + shake.x,
          rigState.position.y + shake.y,
          rigState.position.z + shake.z,
        );
        controls.target.set(rigState.target.x, rigState.target.y, rigState.target.z);
        if (Math.abs(camera.fov - rigState.fov) > 0.02) {
          camera.fov = rigState.fov;
          camera.updateProjectionMatrix();
        }
      }
      const prevCamX = camera.position.x;
      const prevCamY = camera.position.y;
      const prevCamZ = camera.position.z;
      controls.update();
      const dampingMoving =
        Math.hypot(camera.position.x - prevCamX, camera.position.y - prevCamY, camera.position.z - prevCamZ) >
        0.001;

      const routePlan = computeRouteGraph(
        cur.routePolicy,
        cur.ruleset,
        cur.connectionStatus,
        cur.gcpGuardValid,
        cur.selectedNode?.latencyMs ?? 72,
      );

      const visibility = computeGlobeVisibility(
        cur.connectionStatus,
        cur.routePolicy,
        cur.ruleset,
        cur.cameraMode,
        cur.drawerOpen,
      );

      const buildingVisibleMap: Record<'home' | 'tyty' | 'gcp', boolean> = {
        home: visibility.showHome,
        tyty: visibility.showRelay,
        gcp: visibility.showLanding,
      };

      const isLive = visibility.isLiveTraffic;
      arcReveal = Math.min(1, arcReveal + dt * 1.5);

      let anyBoost = false;
      for (const b of world.buildings) {
        const visible = buildingVisibleMap[b.id];
        b.group.visible = visible;
        if (!visible) continue;

        buildingBoost[b.id] = Math.max(0, buildingBoost[b.id] - dt * 1.4);
        if (buildingBoost[b.id] > 0.01) anyBoost = true;

        const energy = isLive ? routePlan.stationEnergy[b.id] : 0.24;
        b.animate(
          elapsed,
          isLive ? dt : 0,
          energy,
          isLive ? routePlan.shieldAngularSpeed : 0,
          buildingBoost[b.id],
        );

        const isHovered = hoveredStationId === b.id;
        const isSelected =
          (cur.cameraMode === 'apps' && b.id === 'home') ||
          (cur.cameraMode === 'tyty' && b.id === 'tyty') ||
          (cur.cameraMode === 'gcp' && b.id === 'gcp');
        const ringMat = b.hoverRing.material as THREE.MeshBasicMaterial;
        ringMat.opacity = isHovered ? 0.9 : isSelected ? 0.65 : isLive ? 0.28 : 0.16;
        b.hoverRing.scale.setScalar(isHovered ? 1.12 : isSelected ? 1.05 : 1.0);
      }

      const arcActiveMap: Record<FlightArcHandle['id'], boolean> = {
        homeToTyty: visibility.showHomeToRelayArc,
        tytyToGcp: visibility.showRelayToLandingArc,
      };

      for (const key of arcKeys) {
        const arc = world.arcs[key];
        const active = arcActiveMap[key];
        arc.tubeMesh.visible = active;
        // Airplanes only fly once live connected (calm planned arc in disconnected standby!)
        arc.planeGroup.visible = active && isLive && arcReveal > 0.15;

        if (!active) continue;

        arc.material.color.copy(arc.activeColor);
        arc.material.emissive.copy(arc.activeColor);
        arc.material.emissiveIntensity = isLive ? 0.95 : 0.25;
        arc.material.opacity = isLive ? 0.96 : 0.34;

        const legReveal = !isLive
          ? 1
          : key === 'tytyToGcp'
            ? Math.max(0, Math.min(1, (arcReveal - 0.35) / 0.65))
            : Math.min(1, arcReveal / 0.75);
        const drawCount = Math.floor(arc.totalIndexCount * legReveal);
        arc.tubeMesh.geometry.setDrawRange(0, drawCount);

        if (isLive && legReveal > 0.12) {
          planeProgress[key] =
            (planeProgress[key] + dt * 0.24 * routePlan.packetSpeedMultiplier) % 1;
          const tPlane = Math.min(legReveal * 0.98, planeProgress[key]);
          arc.curve.getPointAt(tPlane, scratchPos);
          arc.curve.getTangentAt(tPlane, scratchTan);
          scratchUp.copy(scratchPos).normalize();
          scratchLook.copy(scratchPos).add(scratchTan);
          arc.planeGroup.position.copy(scratchPos);
          arc.planeGroup.up.copy(scratchUp);
          arc.planeGroup.lookAt(scratchLook);
        }
      }

      // Skip packet matrix updates entirely in disconnected standby (0 CPU overhead!)
      world.packetMesh.visible = isLive;
      if (isLive) {
        for (let i = 0; i < packets.length; i++) {
          const slot = packets[i];
          const active = arcActiveMap[slot.arc];
          const arc = world.arcs[slot.arc];

          if (!active || arcReveal < 0.2) {
            scratchObj.position.set(0, 0, 0);
            scratchObj.scale.set(0.0001, 0.0001, 0.0001);
            scratchObj.updateMatrix();
            world.packetMesh.setMatrixAt(i, scratchObj.matrix);
            continue;
          }

          slot.t = (slot.t + dt * slot.speed * routePlan.packetSpeedMultiplier) % 1;
          const maxT =
            slot.arc === 'tytyToGcp'
              ? Math.max(0.01, Math.min(1, (arcReveal - 0.35) / 0.65))
              : Math.min(1, arcReveal / 0.75);
          if (slot.t > maxT) {
            scratchObj.position.set(0, 0, 0);
            scratchObj.scale.set(0.0001, 0.0001, 0.0001);
            scratchObj.updateMatrix();
            world.packetMesh.setMatrixAt(i, scratchObj.matrix);
            continue;
          }

          arc.curve.getPointAt(slot.t, scratchPos);
          arc.curve.getTangentAt(slot.t, scratchTan);
          scratchLook.copy(scratchPos).add(scratchTan);

          scratchObj.position.copy(scratchPos);
          scratchObj.lookAt(scratchLook);
          scratchObj.scale.set(0.9, 0.9, 1.05);
          scratchObj.updateMatrix();
          world.packetMesh.setMatrixAt(i, scratchObj.matrix);

          scratchColor.copy(arc.activeColor).offsetHSL(0, 0, 0.12);
          world.packetMesh.setColorAt(i, scratchColor);
        }
        world.packetMesh.instanceMatrix.needsUpdate = true;
        if (world.packetMesh.instanceColor) world.packetMesh.instanceColor.needsUpdate = true;
      }

      if (tracerActive) {
        tracerProgress += dt * 0.65;
        if (tracerProgress >= 1) {
          tracerActive = false;
          world.tracerGroup.visible = false;
        } else {
          world.tracerGroup.visible = true;
          if (tracerOutbound === 'chain') {
            const seg = tracerProgress * 2;
            if (seg < 1) world.arcs.homeToTyty.curve.getPointAt(seg, scratchPos);
            else world.arcs.tytyToGcp.curve.getPointAt(Math.min(1, seg - 1), scratchPos);
          } else if (tracerOutbound === 'tyty') {
            world.arcs.homeToTyty.curve.getPointAt(tracerProgress, scratchPos);
          } else {
            world.rejectCurve.getPointAt(tracerProgress, scratchPos);
          }
          world.tracerGroup.position.copy(scratchPos);
          world.tracerGroup.rotation.y += dt * 4.5;
          world.tracerGroup.rotation.x += dt * 2.8;
        }
      }

      if (rejectArcAlpha > 0.005) {
        rejectArcAlpha = Math.max(0, rejectArcAlpha - dt * 0.55);
        world.rejectMat.opacity = rejectArcAlpha * 0.85;
      } else {
        world.rejectMat.opacity = 0;
      }

      // Project crisp front-hemisphere 2D labels ONLY for visible participating buildings
      const viewW = mount.clientWidth || window.innerWidth;
      const viewH = mount.clientHeight || window.innerHeight;
      for (const b of world.buildings) {
        const el = pinRefs.current[b.id];
        if (!el) continue;

        if (!buildingVisibleMap[b.id]) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        scratchAnchorNormal.copy(b.group.position).normalize();
        scratchWorldAnchor.copy(b.group.position).addScaledVector(scratchAnchorNormal, b.anchorLocalY);

        scratchToCam.subVectors(camera.position, scratchWorldAnchor).normalize();
        const frontFacing = scratchAnchorNormal.dot(scratchToCam) > 0.06;

        scratchProj.copy(scratchWorldAnchor).project(camera);
        const behindCam = scratchProj.z > 1 || scratchProj.z < -1;
        const sx = (scratchProj.x * 0.5 + 0.5) * viewW;
        const sy = (-scratchProj.y * 0.5 + 0.5) * viewH;
        const occludedByDrawer = cur.drawerOpen && sx > viewW - Math.min(460, viewW * 0.9) - 24;
        const outOfView =
          !frontFacing || behindCam || sx < 44 || sx > viewW - 44 || sy < 62 || sy > viewH - 96 || occludedByDrawer;

        if (outOfView) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        } else {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
      }

      renderer.render(scene, camera);

      const needsContinuousRender =
        isLive ||
        cameraMoving ||
        userDragging ||
        dampingMoving ||
        anyBoost ||
        arcReveal < 0.999 ||
        tracerActive ||
        rejectArcAlpha > 0.005;

      if (needsContinuousRender) {
        const highResponsiveness = cameraMoving || userDragging || dampingMoving || arcReveal < 0.999;
        scheduleNextFrame(highResponsiveness);
      } else {
        // Enter 0% CPU / 0% GPU idle sleep until next user action or state change!
        isLoopRunning = false;
      }
    };

    wakeRender();

    return () => {
      alive = false;
      isLoopRunning = false;
      wakeRenderRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('end', handleControlEnd);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      world.dispose();
      earthTex.dispose();
      textures.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const getPinTitle = (id: 'home' | 'tyty' | 'gcp'): string => {
    if (id === 'home') return '住房';
    if (id === 'tyty') return selectedNode?.provider ?? 'Tyty';
    return selectedLandingNode?.provider ?? 'Google Cloud';
  };

  const getPinDetail = (id: 'home' | 'tyty' | 'gcp'): string => {
    if (id === 'home') return anchors.home.city;
    if (id === 'tyty') {
      const mem = rememberedGeo.hasConnectedOnce && rememberedGeo.firstNodeId === selectedNode?.id ? ' · 记忆' : '';
      return `${anchors.tyty.city}${mem}`;
    }
    return `${anchors.gcp.city} · ${gcpIp}`;
  };

  const isLive = connectionStatus === 'connected' || connectionStatus === 'connecting';

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {PIN_IDS.map((id) => {
          const title = getPinTitle(id);
          const isFocused =
            (cameraMode === 'apps' && id === 'home') ||
            (cameraMode === 'tyty' && id === 'tyty') ||
            (cameraMode === 'gcp' && id === 'gcp');
          return (
            <button
              key={id}
              ref={(node) => {
                pinRefs.current[id] = node;
              }}
              type="button"
              onClick={() => onSelectBuilding(id)}
              aria-label={`聚焦 ${title}`}
              className={`absolute left-0 top-0 flex items-center gap-2 rounded-md border px-2.5 py-1 text-left transition-colors duration-150 shadow-lg ${
                isFocused
                  ? 'border-blue-400/75 bg-[#122036]/95 text-slate-100'
                  : isLive
                    ? 'border-blue-400/45 bg-[#0e1726]/92 text-slate-100 hover:border-blue-400/70'
                    : 'border-slate-500/30 bg-[#0e1726]/82 text-slate-300 hover:border-blue-400/55'
              }`}
            >
              <span className="text-[11px] font-semibold whitespace-nowrap">{title}</span>
              <span className="font-mono text-[10px] text-slate-400 whitespace-nowrap">
                {getPinDetail(id)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
