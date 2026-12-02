import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ConnectionStatus, NavSection, OutboundKind, RoutePolicy } from '../types/proxy';
import {
  type CameraMode,
  type SceneEvent,
  computeCameraShakeOffset,
  computeSceneDirectives,
  createInitialRigState,
  stepCameraRig,
} from '../core/cameraRig';
import { DARK_PALETTE, LIGHT_PALETTE, createProceduralTextures } from '../scene/materials';
import { type ConduitHandle, buildProxyWorld, getOutboundHex } from '../scene/structures';

export interface ProxyScene3DProps {
  darkMode: boolean;
  cameraMode: CameraMode;
  cameraRequestId: number;
  drawerOpen: boolean;
  zenMode: boolean;
  activeSection: NavSection;
  connectionStatus: ConnectionStatus;
  routePolicy: RoutePolicy;
  usesGcp: boolean;
  gcpGuardValid: boolean;
  nodeLatencyMs: number;
  selectedNodeName: string;
  gcpIp: string;
  sceneEvent: SceneEvent | null;
  onSelectStation: (section: NavSection) => void;
  onManualOrbitStart?: () => void;
}

interface PacketSlot {
  branch: ConduitHandle['id'];
  t: number;
  speed: number;
}

const STATION_META: Array<{
  id: 'gateway' | 'core' | 'tyty' | 'gcp';
  section: NavSection;
  code: string;
  title: string;
}> = [
  { id: 'gateway', section: 'apps', code: '01', title: '本地接入港' },
  { id: 'core', section: 'rulesets', code: '02', title: 'sing-box 核心' },
  { id: 'tyty', section: 'exits', code: '03', title: 'Tyty 中继塔' },
  { id: 'gcp', section: 'gcp', code: '04', title: 'GCP 五层护盾' },
];

export const ProxyScene3D: React.FC<ProxyScene3DProps> = ({
  darkMode,
  cameraMode,
  cameraRequestId,
  drawerOpen,
  zenMode,
  activeSection,
  connectionStatus,
  routePolicy,
  usesGcp,
  gcpGuardValid,
  nodeLatencyMs,
  selectedNodeName,
  gcpIp,
  sceneEvent,
  onSelectStation,
  onManualOrbitStart,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const pinRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Store reactive React state in refs so WebGLRenderer mounts once and never tears down
  const propsRef = useRef({
    darkMode,
    cameraMode,
    cameraRequestId,
    drawerOpen,
    zenMode,
    activeSection,
    connectionStatus,
    routePolicy,
    usesGcp,
    gcpGuardValid,
    nodeLatencyMs,
    onSelectStation,
    onManualOrbitStart,
  });

  propsRef.current = {
    darkMode,
    cameraMode,
    cameraRequestId,
    drawerOpen,
    zenMode,
    activeSection,
    connectionStatus,
    routePolicy,
    usesGcp,
    gcpGuardValid,
    nodeLatencyMs,
    onSelectStation,
    onManualOrbitStart,
  };

  const eventQueueRef = useRef<SceneEvent | null>(null);
  const lastProcessedEventIdRef = useRef<number>(0);

  useEffect(() => {
    if (sceneEvent && sceneEvent.id !== lastProcessedEventIdRef.current) {
      eventQueueRef.current = sceneEvent;
    }
  }, [sceneEvent]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    // 1. Probe WebGL renderer string for software GL safety
    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (probeGl) {
        const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = String(
          dbg ? probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : probeGl.getParameter(probeGl.RENDERER),
        );
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
      }
    } catch {
      isSoftwareGl = false;
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.appendChild(renderer.domElement);

    const paletteInit = propsRef.current.darkMode ? DARK_PALETTE : LIGHT_PALETTE;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(paletteInit.background);
    scene.fog = new THREE.FogExp2(paletteInit.fogColor, paletteInit.fogDensity);

    // RoomEnvironment PBR IBL on every device so metallic stations gleam crisply
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const width0 = mount.clientWidth || window.innerWidth;
    const height0 = mount.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(42, width0 / height0, 0.1, 140);

    let rigState = createInitialRigState(propsRef.current.cameraMode);
    camera.position.set(rigState.position.x, rigState.position.y, rigState.position.z);

    // Three-point + Hemisphere lighting setup
    const hemiLight = new THREE.HemisphereLight(
      paletteInit.hemiSky,
      paletteInit.hemiGround,
      paletteInit.hemiIntensity,
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(paletteInit.keyColor, paletteInit.keyIntensity);
    keyLight.position.set(-12, 20, 14);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 52;
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 14;
      keyLight.shadow.camera.bottom = -14;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(paletteInit.rimColor, paletteInit.rimIntensity);
    rimLight.position.set(16, 10, -14);
    scene.add(rimLight);

    // Build textures & composite 3D world
    const textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());
    const world = buildProxyWorld(paletteInit, propsRef.current.darkMode, textures);
    scene.add(world.root);

    // OrbitControls — user drag cancels scripted glide cleanly
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(rigState.target.x, rigState.target.y, rigState.target.z);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 6.2;
    controls.maxDistance = 30.0;
    controls.maxPolarAngle = Math.PI * 0.465; // Keep above command deck floor
    controls.minPolarAngle = 0.18;
    controls.enablePan = true;
    controls.update();

    let manualOverride = false;
    let lastCameraMode: CameraMode = propsRef.current.cameraMode;
    let lastCameraRequestId = propsRef.current.cameraRequestId;
    let lastDrawerOpen = propsRef.current.drawerOpen;
    let lastDarkMode = propsRef.current.darkMode;

    const handleControlStart = () => {
      manualOverride = true;
      propsRef.current.onManualOrbitStart?.();
    };
    controls.addEventListener('start', handleControlStart);

    // Initialize 72 instanced data packet slots distributed across the 4 branches
    const branches: ConduitHandle['id'][] = ['entryToCore', 'coreToTyty', 'tytyToGcp', 'coreToDirect'];
    const packets: PacketSlot[] = [];
    for (let i = 0; i < world.packetCount; i++) {
      const branch = branches[i % branches.length];
      const idxInBranch = Math.floor(i / branches.length);
      const countInBranch = Math.ceil(world.packetCount / branches.length);
      packets.push({
        branch,
        t: (idxInBranch / countInBranch) % 1,
        speed: 0.24 + ((i * 17) % 7) * 0.025,
      });
    }

    // Dynamic FX states (zero React re-renders)
    const stationBoost: Record<'gateway' | 'core' | 'tyty' | 'gcp', number> = {
      gateway: 0,
      core: 0,
      tyty: 0,
      gcp: 0,
    };
    let radarProgress = 2.0; // > 1 means inactive
    let rejectArcAlpha = 0;
    let tracerActive = false;
    let tracerProgress = 0;
    let tracerOutbound: OutboundKind = 'chain';

    // Pre-allocated scratch objects (zero per-frame GC)
    const scratchPos = new THREE.Vector3();
    const scratchTan = new THREE.Vector3();
    const scratchLook = new THREE.Vector3();
    const scratchProj = new THREE.Vector3();
    const scratchObj = new THREE.Object3D();
    const scratchColor = new THREE.Color();
    const idleColor = new THREE.Color();
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-99, -99);

    let hoveredStationId: string | null = null;
    let lastRaycastMs = 0;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerMove = (e: PointerEvent) => {
      updatePointerNdc(e.clientX, e.clientY);
      const now = performance.now();
      if (now - lastRaycastMs < 48) return;
      lastRaycastMs = now;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(world.interactables, false);
      const nextId = hits.length > 0 ? String(hits[0].object.userData.stationId ?? '') : null;
      hoveredStationId = nextId || null;
      renderer.domElement.style.cursor = hoveredStationId ? 'pointer' : 'grab';
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      // Only trigger click if pointer did not drag-orbit
      if (dx * dx + dy * dy > 36) return;
      updatePointerNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(world.interactables, false);
      if (hits.length > 0) {
        const section = hits[0].object.userData.section as NavSection | undefined;
        if (section) {
          manualOverride = false;
          propsRef.current.onSelectStation(section);
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for crisp responsive viewport
    const resize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);

    // Context lost/restored resilience
    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Pause cleanly when browser tab is hidden
    let tabHidden = document.hidden;
    const onVisibility = () => {
      tabHidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibility);

    // Software-GL GPU fence pacing (never use setTimeout right after render)
    const gl = renderer.getContext() as WebGL2RenderingContext;
    let alive = true;
    let rafId = 0;
    let fenceTimerId = 0;

    const afterDraw = (next: () => void) => {
      if (!alive) return;
      if (!isSoftwareGl) {
        rafId = window.requestAnimationFrame(next);
        return;
      }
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
            if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
              gl.deleteSync(sync);
              fenceTimerId = window.setTimeout(() => {
                if (alive) rafId = window.requestAnimationFrame(next);
              }, 80);
            } else if (status === gl.WAIT_FAILED) {
              gl.deleteSync(sync);
              fenceTimerId = window.setTimeout(() => {
                if (alive) rafId = window.requestAnimationFrame(next);
              }, 90);
            } else {
              fenceTimerId = window.setTimeout(poll, 5);
            }
          };
          poll();
          return;
        }
      }
      rafId = window.requestAnimationFrame(next);
    };

    const clock = new THREE.Clock();
    let elapsed = 0;

    const tick = () => {
      if (!alive) return;
      if (contextLost || tabHidden) {
        afterDraw(tick);
        return;
      }

      const dt = Math.min(clock.getDelta(), 0.08);
      elapsed += dt;
      const cur = propsRef.current;

      // Sync Dark/Light 3D theme dynamically
      if (cur.darkMode !== lastDarkMode) {
        lastDarkMode = cur.darkMode;
        const pal = cur.darkMode ? DARK_PALETTE : LIGHT_PALETTE;
        scene.background = new THREE.Color(pal.background);
        scene.fog = new THREE.FogExp2(pal.fogColor, pal.fogDensity);
        hemiLight.color.setHex(pal.hemiSky);
        hemiLight.groundColor.setHex(pal.hemiGround);
        hemiLight.intensity = pal.hemiIntensity;
        keyLight.color.setHex(pal.keyColor);
        keyLight.intensity = pal.keyIntensity;
        rimLight.color.setHex(pal.rimColor);
        rimLight.intensity = pal.rimIntensity;
        world.applyTheme(pal, cur.darkMode, textures);
      }
      const palette = cur.darkMode ? DARK_PALETTE : LIGHT_PALETTE;

      // Re-engage scripted camera choreography whenever cameraMode, requestId, or drawerOpen changes
      if (
        cur.cameraMode !== lastCameraMode ||
        cur.cameraRequestId !== lastCameraRequestId ||
        cur.drawerOpen !== lastDrawerOpen
      ) {
        if (cur.cameraMode !== lastCameraMode || cur.cameraRequestId !== lastCameraRequestId) {
          manualOverride = false;
          // Sync rig state from current camera pose so glide starts smoothly without jumping
          rigState = {
            ...rigState,
            position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
            target: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
            fov: camera.fov,
          };
        }
        lastCameraMode = cur.cameraMode;
        lastCameraRequestId = cur.cameraRequestId;
        lastDrawerOpen = cur.drawerOpen;
      }

      // Consume queued cinematic action events
      const ev = eventQueueRef.current;
      if (ev && ev.id !== lastProcessedEventIdRef.current) {
        lastProcessedEventIdRef.current = ev.id;
        eventQueueRef.current = null;
        if (ev.kind === 'connect_ignition') {
          stationBoost.gateway = 1.25;
          stationBoost.core = 1.35;
          stationBoost.tyty = 1.25;
          stationBoost.gcp = 1.45;
          radarProgress = 0;
          rigState.fovKick = 3.4;
          rigState.trauma = 0.36;
        } else if (ev.kind === 'disconnect_cool') {
          stationBoost.gateway = 0.4;
          stationBoost.core = 0.4;
        } else if (ev.kind === 'probe_sweep') {
          radarProgress = 0;
          stationBoost.tyty = 1.45;
          stationBoost.gcp = 0.85;
        } else if (ev.kind === 'firewall_sync' || ev.kind === 'ip_rotate') {
          stationBoost.gcp = 1.75;
          radarProgress = 0.15;
          rigState.fovKick = 2.6;
          rigState.trauma = ev.kind === 'ip_rotate' ? 0.44 : 0.25;
        } else if (ev.kind === 'route_preview') {
          tracerActive = true;
          tracerProgress = 0;
          tracerOutbound = ev.outbound ?? 'chain';
          const hex = getOutboundHex(tracerOutbound, palette);
          world.tracerCoreMat.color.setHex(hex);
          world.tracerCoreMat.emissive.setHex(hex);
          stationBoost.core = 1.25;
          if (tracerOutbound === 'reject') {
            rejectArcAlpha = 1.0;
            stationBoost.gcp = 1.2;
          }
        }
      }

      // Update camera choreography when not manually orbiting
      if (!manualOverride) {
        rigState = stepCameraRig(rigState, cur.cameraMode, cur.drawerOpen, dt, 5.6);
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
      controls.update();

      // Compute active topology directives
      const directives = computeSceneDirectives(
        cur.connectionStatus,
        cur.routePolicy,
        cur.usesGcp,
        cur.gcpGuardValid,
        cur.nodeLatencyMs,
      );

      // Decay station boosts & animate composite 3D stations
      for (const st of world.stations) {
        stationBoost[st.id] = Math.max(0, stationBoost[st.id] - dt * 1.15);
        const energy = directives.stationEnergy[st.id];
        st.animate(elapsed, dt, energy, directives.shieldAngularSpeed, stationBoost[st.id]);

        const isHovered = hoveredStationId === st.id;
        const isSelected = cur.activeSection === st.section && cur.cameraMode !== 'overview';
        const ringMat = st.hoverRing.material as THREE.MeshBasicMaterial;
        ringMat.opacity = isHovered ? 0.88 : isSelected ? 0.56 : 0.16;
        const targetScale = isHovered ? 1.08 : isSelected ? 1.03 : 1.0;
        st.hoverRing.scale.setScalar(targetScale);
      }

      // Animate conduits according to active route policy
      idleColor.setHex(palette.conduitIdle);
      for (const key of branches) {
        const conduit = world.conduits[key];
        const active = directives.activeBranches[key];
        const isLive = cur.connectionStatus === 'connected';
        if (active) {
          conduit.material.color.copy(conduit.activeColor);
          conduit.material.emissive.copy(conduit.activeColor);
          conduit.material.emissiveIntensity = isLive ? 0.72 : 0.25;
          conduit.material.opacity = isLive ? 0.9 : 0.52;
        } else {
          conduit.material.color.copy(idleColor);
          conduit.material.emissive.copy(idleColor);
          conduit.material.emissiveIntensity = 0.05;
          conduit.material.opacity = 0.22;
        }
      }

      // Animate instanced data packets along active fiber paths
      for (let i = 0; i < packets.length; i++) {
        const slot = packets[i];
        const active = directives.activeBranches[slot.branch];
        const conduit = world.conduits[slot.branch];

        if (!active) {
          scratchObj.position.set(0, -20, 0);
          scratchObj.scale.set(0.0001, 0.0001, 0.0001);
          scratchObj.updateMatrix();
          world.packetMesh.setMatrixAt(i, scratchObj.matrix);
          continue;
        }

        slot.t = (slot.t + dt * slot.speed * directives.packetSpeedMultiplier) % 1;
        conduit.curve.getPointAt(slot.t, scratchPos);
        conduit.curve.getTangentAt(slot.t, scratchTan);
        scratchLook.copy(scratchPos).add(scratchTan);

        scratchObj.position.copy(scratchPos);
        scratchObj.lookAt(scratchLook);
        const pulseScale = cur.connectionStatus === 'connected' ? 1.0 : 0.65;
        scratchObj.scale.set(pulseScale, pulseScale, pulseScale * 1.15);
        scratchObj.updateMatrix();
        world.packetMesh.setMatrixAt(i, scratchObj.matrix);

        scratchColor.copy(conduit.activeColor);
        if (cur.connectionStatus === 'connected') {
          scratchColor.offsetHSL(0, 0.04, 0.16);
        }
        world.packetMesh.setColorAt(i, scratchColor);
      }
      world.packetMesh.instanceMatrix.needsUpdate = true;
      if (world.packetMesh.instanceColor) world.packetMesh.instanceColor.needsUpdate = true;

      // Animate Route-Preview Tracer Beacon
      if (tracerActive) {
        tracerProgress += dt * 0.62;
        if (tracerProgress >= 1) {
          tracerActive = false;
          world.tracerGroup.visible = false;
        } else {
          world.tracerGroup.visible = true;
          if (tracerOutbound === 'chain') {
            // 3 segments: entryToCore -> coreToTyty -> tytyToGcp
            const seg = tracerProgress * 3;
            if (seg < 1) world.conduits.entryToCore.curve.getPointAt(seg, scratchPos);
            else if (seg < 2) world.conduits.coreToTyty.curve.getPointAt(seg - 1, scratchPos);
            else world.conduits.tytyToGcp.curve.getPointAt(Math.min(1, seg - 2), scratchPos);
          } else if (tracerOutbound === 'tyty') {
            const seg = tracerProgress * 2;
            if (seg < 1) world.conduits.entryToCore.curve.getPointAt(seg, scratchPos);
            else world.conduits.coreToTyty.curve.getPointAt(Math.min(1, seg - 1), scratchPos);
          } else if (tracerOutbound === 'direct') {
            const seg = tracerProgress * 2;
            if (seg < 1) world.conduits.entryToCore.curve.getPointAt(seg, scratchPos);
            else world.conduits.coreToDirect.curve.getPointAt(Math.min(1, seg - 1), scratchPos);
          } else {
            const seg = tracerProgress * 2;
            if (seg < 1) world.conduits.entryToCore.curve.getPointAt(seg, scratchPos);
            else world.rejectCurve.getPointAt(Math.min(1, seg - 1), scratchPos);
          }
          world.tracerGroup.position.copy(scratchPos);
          world.tracerGroup.rotation.y += dt * 5.2;
          world.tracerGroup.rotation.x += dt * 3.1;
        }
      }

      // Animate deflected reject arc fade
      if (rejectArcAlpha > 0.005) {
        rejectArcAlpha = Math.max(0, rejectArcAlpha - dt * 0.55);
        world.rejectMaterial.opacity = rejectArcAlpha * 0.85;
      } else {
        world.rejectMaterial.opacity = 0;
      }

      // Animate expanding deck radar sweep ring
      if (radarProgress < 1.0) {
        radarProgress += dt * 0.72;
        const rScale = 1.5 + radarProgress * 19.5;
        world.radarRing.scale.setScalar(rScale);
        world.radarMaterial.opacity = Math.max(0, (1 - radarProgress) * 0.52);
      } else {
        world.radarMaterial.opacity = 0;
      }

      // Project 3D station anchors to 2D screen pins via direct DOM transform (no React re-render)
      const viewW = mount.clientWidth || window.innerWidth;
      const viewH = mount.clientHeight || window.innerHeight;
      for (const st of world.stations) {
        const el = pinRefs.current[st.id];
        if (!el) continue;
        if (cur.zenMode) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        scratchProj.set(st.group.position.x, st.anchorLocalY, st.group.position.z);
        scratchProj.project(camera);
        const behind = scratchProj.z > 1 || scratchProj.z < -1;
        const sx = (scratchProj.x * 0.5 + 0.5) * viewW;
        const sy = (-scratchProj.y * 0.5 + 0.5) * viewH;
        const occludedByDrawer = cur.drawerOpen && sx > viewW - Math.min(640, viewW * 0.92) - 24;
        const outOfView = behind || sx < 48 || sx > viewW - 48 || sy < 72 || sy > viewH - 120 || occludedByDrawer;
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
      afterDraw(tick);
    };

    tick();

    return () => {
      alive = false;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(fenceTimerId);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      world.dispose();
      textures.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const getStationSublabel = (id: 'gateway' | 'core' | 'tyty' | 'gcp'): string => {
    if (id === 'gateway') return '127.0.0.1:10808';
    if (id === 'core') {
      return routePolicy === 'split'
        ? '规则分流'
        : routePolicy === 'chain'
          ? '全局链式'
          : routePolicy === 'tyty'
            ? '仅 Tyty'
            : '全局直连';
    }
    if (id === 'tyty') return selectedNodeName ? selectedNodeName.slice(0, 14) : '未选节点';
    return gcpIp;
  };

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      {/* Dedicated empty mount node for WebGL canvas */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {/* Projected 3D Spatial Station Callout Markers (no backdrop-blur, lightweight, clickable) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {STATION_META.map((st) => {
          const isFocused = activeSection === st.section && cameraMode !== 'overview';
          const isAccentEmerald = st.id === 'core' || st.id === 'gcp';
          return (
            <button
              key={st.id}
              ref={(node) => {
                pinRefs.current[st.id] = node;
              }}
              type="button"
              onClick={() => onSelectStation(st.section)}
              style={{ opacity: 0, left: 0, top: 0 }}
              aria-label={`聚焦 3D 站点 ${st.title}`}
              className={`group absolute flex items-center gap-2 rounded-md border px-2.5 py-1 text-left transition-colors duration-150 shadow-lg ${
                isFocused
                  ? isAccentEmerald
                    ? 'border-emerald-400/80 bg-[#071915]/94 text-emerald-100 dark:bg-[#071915]/94'
                    : 'border-sky-400/80 bg-[#081728]/94 text-sky-100 dark:bg-[#081728]/94'
                  : 'border-slate-300/90 bg-white/92 text-slate-900 hover:border-emerald-500 dark:border-white/15 dark:bg-[#0C1320]/90 dark:text-slate-100 dark:hover:border-emerald-400/70'
              }`}
            >
              <span
                className={`font-mono text-[10px] font-bold ${
                  isAccentEmerald
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-sky-600 dark:text-sky-400'
                }`}
              >
                {st.code}
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-[11px] font-semibold whitespace-nowrap">{st.title}</span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {getStationSublabel(st.id)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
