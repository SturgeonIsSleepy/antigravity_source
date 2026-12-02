import * as THREE from 'three';
import type { NavSection, OutboundKind } from '../types/proxy';
import { STATION_POSITIONS } from '../core/cameraRig';
import type { ProceduralTextureBundle, SceneThemePalette } from './materials';

export interface StationHandle {
  id: 'gateway' | 'core' | 'tyty' | 'gcp';
  section: NavSection;
  label: string;
  code: string;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  anchorLocalY: number;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  hoverRing: THREE.Mesh;
  animate: (elapsed: number, dt: number, energy: number, shieldSpeed: number, boost: number) => void;
}

export interface ConduitHandle {
  id: 'entryToCore' | 'coreToTyty' | 'tytyToGcp' | 'coreToDirect';
  curve: THREE.CatmullRomCurve3;
  tubeMesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  activeColor: THREE.Color;
}

export interface WorldHandles {
  root: THREE.Group;
  floorMesh: THREE.Mesh;
  floorMaterial: THREE.MeshStandardMaterial;
  monoliths: THREE.InstancedMesh;
  monolithMaterial: THREE.MeshStandardMaterial;
  stations: StationHandle[];
  interactables: THREE.Object3D[];
  conduits: Record<ConduitHandle['id'], ConduitHandle>;
  rejectCurve: THREE.CatmullRomCurve3;
  rejectMesh: THREE.Mesh;
  rejectMaterial: THREE.MeshStandardMaterial;
  packetMesh: THREE.InstancedMesh;
  packetCount: number;
  tracerGroup: THREE.Group;
  tracerCoreMat: THREE.MeshStandardMaterial;
  radarRing: THREE.Mesh;
  radarMaterial: THREE.MeshBasicMaterial;
  sharedPlinthMat: THREE.MeshStandardMaterial;
  sharedArmorMat: THREE.MeshStandardMaterial;
  sharedTrimMat: THREE.MeshStandardMaterial;
  applyTheme: (palette: SceneThemePalette, dark: boolean, textures: ProceduralTextureBundle) => void;
  dispose: () => void;
}

function addContactShadow(
  parent: THREE.Group,
  radius: number,
  texture: THREE.CanvasTexture,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): void {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    opacity: 0.78,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.015;
  mesh.renderOrder = 1;
  parent.add(mesh);
  geometries.push(geo);
  materials.push(mat);
}

function createHoverSelectionRing(
  radius: number,
  color: number,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): THREE.Mesh {
  const geo = new THREE.RingGeometry(radius - 0.09, radius, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.032;
  geometries.push(geo);
  materials.push(mat);
  return mesh;
}

export function buildProxyWorld(
  palette: SceneThemePalette,
  dark: boolean,
  textures: ProceduralTextureBundle,
): WorldHandles {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Shared architectural PBR materials (varied roughness >= 0.28 for realism)
  const sharedPlinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.plinthColor,
      roughness: 0.84,
      metalness: 0.14,
    }),
  );

  const sharedArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.armorColor,
      roughness: 0.4,
      metalness: 0.62,
      bumpMap: textures.brushedBump,
      bumpScale: 0.025,
    }),
  );

  const sharedTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.trimMetalColor,
      roughness: 0.3,
      metalness: 0.82,
      bumpMap: textures.brushedBump,
      bumpScale: 0.015,
    }),
  );

  // 1. Grounded Command Deck Floor (y = 0)
  const floorGeo = trackGeo(new THREE.CircleGeometry(95, 72));
  floorGeo.rotateX(-Math.PI / 2);
  const floorMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: dark ? textures.deckDark : textures.deckLight,
      roughness: 0.86,
      metalness: 0.12,
    }),
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMaterial);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // Subtle architectural command rings embedded flush on deck
  const ringRadii = [11.5, 19.5, 29.0];
  for (const r of ringRadii) {
    const rGeo = trackGeo(new THREE.RingGeometry(r - 0.05, r + 0.05, 96));
    rGeo.rotateX(-Math.PI / 2);
    const rMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: palette.sky,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      }),
    );
    const ring = new THREE.Mesh(rGeo, rMat);
    ring.position.set(0.6, 0.02, 0.4);
    root.add(ring);
  }

  // 2. Distant Perimeter Monoliths (InstancedMesh — 36 architectural silhouettes with ±18% variation)
  const monolithCount = 36;
  const monolithGeo = trackGeo(new THREE.BoxGeometry(1.4, 1.0, 1.4));
  monolithGeo.translate(0, 0.5, 0); // bottom-center pivot
  const monolithMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.monolithColor,
      roughness: 0.78,
      metalness: 0.25,
    }),
  );
  const monoliths = new THREE.InstancedMesh(monolithGeo, monolithMaterial, monolithCount);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  for (let i = 0; i < monolithCount; i++) {
    const angle = (i / monolithCount) * Math.PI * 2 + 0.18;
    const radius = 36 + ((i * 7) % 14);
    const x = Math.cos(angle) * radius * 1.18;
    const z = Math.sin(angle) * radius * 0.92;
    const h = 1.6 + ((i * 19) % 8) * 0.48;
    const w = 1.1 + ((i * 11) % 5) * 0.34;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, angle + 0.4, 0);
    dummy.scale.set(w, h, w * 0.72);
    dummy.updateMatrix();
    monoliths.setMatrixAt(i, dummy.matrix);
    const tint = 0.9 + ((i * 13) % 7) * 0.03;
    cTmp.setHex(palette.monolithColor).multiplyScalar(tint);
    monoliths.setColorAt(i, cTmp);
  }
  monoliths.instanceMatrix.needsUpdate = true;
  if (monoliths.instanceColor) monoliths.instanceColor.needsUpdate = true;
  monoliths.computeBoundingSphere();
  root.add(monoliths);

  // Invisible hit-box material shared across clickable stations
  const hitBoxMat = trackMat(
    new THREE.MeshBasicMaterial({
      visible: false,
    }),
  );

  const stations: StationHandle[] = [];
  const interactables: THREE.Object3D[] = [];

  // =========================================================================
  // STATION 01: 本地接入港 (Local Gateway / TUN Harbor)
  // =========================================================================
  {
    const group = new THREE.Group();
    group.position.set(STATION_POSITIONS.gateway.x, 0, STATION_POSITIONS.gateway.z);
    addContactShadow(group, 2.7, textures.contactShadow, geometries, materials);

    const glowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.sky,
        emissive: palette.sky,
        emissiveIntensity: 0.75,
        roughness: 0.28,
        metalness: 0.2,
      }),
    );

    // Octagonal stepped plinth (y = 0)
    const base1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.95, 2.25, 0.36, 8)), sharedPlinthMat);
    base1.position.y = 0.18;
    base1.castShadow = true;
    base1.receiveShadow = true;
    group.add(base1);

    const base2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.45, 1.68, 0.28, 8)), sharedArmorMat);
    base2.position.y = 0.5;
    base2.castShadow = true;
    group.add(base2);

    // Twin angled architectural intake wings
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 1.85, 0.9)), sharedArmorMat);
      wing.position.set(side * 1.1, 1.42, 0);
      wing.rotation.z = side * -0.18;
      wing.castShadow = true;
      group.add(wing);

      const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 1.35, 0.22)), glowMat);
      trim.position.set(side * 0.92, 1.48, 0.38);
      trim.rotation.z = side * -0.18;
      group.add(trim);
    }

    // Central TUN antenna mast
    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.24, 2.5, 12)), sharedTrimMat);
    mast.position.y = 1.85;
    mast.castShadow = true;
    group.add(mast);

    // Rotating telemetry collar
    const collar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.68, 0.065, 10, 32)), sharedTrimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 2.05;
    group.add(collar);

    // Floating ingress crystal prism
    const crystal = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.42, 0)), glowMat);
    crystal.position.y = 3.45;
    group.add(crystal);

    const hoverRing = createHoverSelectionRing(2.5, palette.sky, geometries, materials);
    group.add(hoverRing);

    const hitMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.3, 2.3, 4.1, 12)), hitBoxMat);
    hitMesh.position.y = 2.05;
    hitMesh.userData = { stationId: 'gateway', section: 'apps' as NavSection };
    group.add(hitMesh);
    interactables.push(hitMesh);

    root.add(group);
    stations.push({
      id: 'gateway',
      section: 'apps',
      label: '01 本地接入港',
      code: 'TUN / 10808',
      group,
      hitMesh,
      anchorLocalY: 4.2,
      emissiveMaterials: [glowMat],
      hoverRing,
      animate: (elapsed, dt, energy, _shieldSpeed, boost) => {
        collar.rotation.z += dt * (0.7 + energy * 1.4 + boost * 2.5);
        crystal.rotation.y += dt * (0.9 + energy * 1.6);
        crystal.position.y = 3.35 + energy * 0.24 + Math.sin(elapsed * 2.4) * 0.12;
        glowMat.emissiveIntensity = 0.28 + energy * 0.95 + boost * 1.2;
      },
    });
  }

  // =========================================================================
  // STATION 02: sing-box 路由核心 (Routing Core)
  // =========================================================================
  {
    const group = new THREE.Group();
    group.position.set(STATION_POSITIONS.core.x, 0, STATION_POSITIONS.core.z);
    addContactShadow(group, 3.1, textures.contactShadow, geometries, materials);

    const coreEmissive = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.emerald,
        emissive: palette.emerald,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.22,
      }),
    );

    const skyBladeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.sky,
        emissive: palette.sky,
        emissiveIntensity: 0.55,
        roughness: 0.3,
        metalness: 0.3,
      }),
    );

    const amberBladeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.amber,
        emissive: palette.amber,
        emissiveIntensity: 0.45,
        roughness: 0.32,
        metalness: 0.3,
      }),
    );

    // Hexagonal tiered dais
    const dais1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.25, 2.55, 0.38, 6)), sharedPlinthMat);
    dais1.position.y = 0.19;
    dais1.castShadow = true;
    dais1.receiveShadow = true;
    group.add(dais1);

    const dais2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.65, 1.9, 0.34, 6)), sharedArmorMat);
    dais2.position.y = 0.55;
    dais2.castShadow = true;
    group.add(dais2);

    // 3 radial rule-splitter fins representing chain / tyty / direct
    const finMats = [coreEmissive, skyBladeMat, amberBladeMat];
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3 + 0.25;
      const finPivot = new THREE.Group();
      finPivot.rotation.y = angle;
      const housing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 2.1, 0.85)), sharedArmorMat);
      housing.position.set(1.38, 1.55, 0);
      housing.rotation.z = -0.16;
      housing.castShadow = true;
      finPivot.add(housing);

      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 1.65, 0.14)), finMats[i]);
      strip.position.set(1.22, 1.58, 0);
      strip.rotation.z = -0.16;
      finPivot.add(strip);
      group.add(finPivot);
    }

    // Dual counter-rotating brushed metallic gimbal rings
    const gimbalOuter = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.08, 0.075, 12, 48)), sharedTrimMat);
    gimbalOuter.position.y = 2.35;
    gimbalOuter.castShadow = true;
    group.add(gimbalOuter);

    const gimbalInner = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.82, 0.055, 12, 40)), sharedTrimMat);
    gimbalInner.position.y = 2.35;
    group.add(gimbalInner);

    // Floating crystalline core
    const prism = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.56, 0)), coreEmissive);
    prism.position.y = 2.35;
    group.add(prism);

    const hoverRing = createHoverSelectionRing(2.85, palette.emerald, geometries, materials);
    group.add(hoverRing);

    const hitMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 2.6, 4.3, 12)), hitBoxMat);
    hitMesh.position.y = 2.15;
    hitMesh.userData = { stationId: 'core', section: 'rulesets' as NavSection };
    group.add(hitMesh);
    interactables.push(hitMesh);

    root.add(group);
    stations.push({
      id: 'core',
      section: 'rulesets',
      label: '02 sing-box 路由核心',
      code: 'RULESET v1',
      group,
      hitMesh,
      anchorLocalY: 4.1,
      emissiveMaterials: [coreEmissive, skyBladeMat, amberBladeMat],
      hoverRing,
      animate: (elapsed, dt, energy, _shieldSpeed, boost) => {
        const spin = 0.45 + energy * 1.25 + boost * 3.0;
        gimbalOuter.rotation.x += dt * spin * 0.7;
        gimbalOuter.rotation.y += dt * spin * 0.45;
        gimbalInner.rotation.y -= dt * spin * 1.1;
        gimbalInner.rotation.z += dt * spin * 0.6;
        prism.rotation.y += dt * spin * 1.4;
        prism.position.y = 2.35 + Math.sin(elapsed * 2.1) * 0.14;
        coreEmissive.emissiveIntensity = 0.35 + energy * 1.05 + boost * 1.4;
        skyBladeMat.emissiveIntensity = 0.25 + energy * 0.8 + boost * 0.9;
        amberBladeMat.emissiveIntensity = 0.2 + energy * 0.65;
      },
    });
  }

  // =========================================================================
  // STATION 03: Mihomo Tyty 独立中继塔 (Tyty Relay Tower)
  // =========================================================================
  {
    const group = new THREE.Group();
    group.position.set(STATION_POSITIONS.tyty.x, 0, STATION_POSITIONS.tyty.z);
    addContactShadow(group, 2.8, textures.contactShadow, geometries, materials);

    const relayGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.sky,
        emissive: palette.sky,
        emissiveIntensity: 0.85,
        roughness: 0.26,
        metalness: 0.25,
      }),
    );

    const ped1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.9, 2.2, 0.36, 24)), sharedPlinthMat);
    ped1.position.y = 0.18;
    ped1.castShadow = true;
    ped1.receiveShadow = true;
    group.add(ped1);

    const ped2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.3, 1.55, 0.32, 24)), sharedArmorMat);
    ped2.position.y = 0.52;
    ped2.castShadow = true;
    group.add(ped2);

    // Tapered central communications spire + 3 vertical structural ribs
    const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.68, 2.9, 12)), sharedArmorMat);
    spire.position.y = 2.1;
    spire.castShadow = true;
    group.add(spire);

    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const rib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 2.55, 0.42)), sharedTrimMat);
      rib.position.set(Math.cos(a) * 0.52, 1.9, Math.sin(a) * 0.52);
      rib.rotation.y = -a;
      rib.castShadow = true;
      group.add(rib);
    }

    // Rotating dish / orbital relay assembly
    const dishRig = new THREE.Group();
    dishRig.position.y = 3.05;
    const dishRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.95, 0.06, 10, 40)), sharedTrimMat);
    dishRing.rotation.x = Math.PI * 0.38;
    dishRig.add(dishRing);

    const dishNode = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 16, 16)), relayGlowMat);
    dishNode.position.set(0.95, 0, 0);
    dishRig.add(dishNode);
    group.add(dishRig);

    // Beacon crown
    const crown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.32, 0.45, 16)), relayGlowMat);
    crown.position.y = 3.72;
    group.add(crown);

    const hoverRing = createHoverSelectionRing(2.5, palette.sky, geometries, materials);
    group.add(hoverRing);

    const hitMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.3, 2.3, 4.4, 12)), hitBoxMat);
    hitMesh.position.y = 2.2;
    hitMesh.userData = { stationId: 'tyty', section: 'exits' as NavSection };
    group.add(hitMesh);
    interactables.push(hitMesh);

    root.add(group);
    stations.push({
      id: 'tyty',
      section: 'exits',
      label: '03 Tyty 中继塔',
      code: 'MIHOMO TROJAN',
      group,
      hitMesh,
      anchorLocalY: 4.5,
      emissiveMaterials: [relayGlowMat],
      hoverRing,
      animate: (elapsed, dt, energy, _shieldSpeed, boost) => {
        dishRig.rotation.y += dt * (0.65 + energy * 1.9 + boost * 3.5);
        dishRig.position.y = 3.05 + Math.sin(elapsed * 2.6 + 1.0) * 0.08;
        relayGlowMat.emissiveIntensity = 0.25 + energy * 1.0 + boost * 1.5;
      },
    });
  }

  // =========================================================================
  // STATION 04: GCP SSH 堡垒与五层防直连护盾 (GCP Fortress & 5-Layer Shield)
  // =========================================================================
  {
    const group = new THREE.Group();
    group.position.set(STATION_POSITIONS.gcp.x, 0, STATION_POSITIONS.gcp.z);
    addContactShadow(group, 3.6, textures.contactShadow, geometries, materials);

    const gcpGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.emerald,
        emissive: palette.emerald,
        emissiveIntensity: 0.95,
        roughness: 0.25,
        metalness: 0.25,
      }),
    );

    // Heavy stepped octagonal fortress bunker base
    const fBase1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.5, 2.85, 0.44, 8)), sharedPlinthMat);
    fBase1.position.y = 0.22;
    fBase1.castShadow = true;
    fBase1.receiveShadow = true;
    group.add(fBase1);

    const fBase2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.85, 2.15, 0.36, 8)), sharedArmorMat);
    fBase2.position.y = 0.62;
    fBase2.castShadow = true;
    group.add(fBase2);

    // Twin heavy architectural monolith server blades flanking an illuminated SSH-443 core spine
    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 3.35, 1.32)), sharedArmorMat);
      blade.position.set(side * 0.62, 2.45, 0);
      blade.castShadow = true;
      group.add(blade);

      // Machined horizontal louver accent
      for (let k = 0; k < 3; k++) {
        const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.1, 1.4)), sharedTrimMat);
        fin.position.set(side * 0.62, 1.45 + k * 0.88, 0);
        group.add(fin);
      }
    }

    // Inner glowing SSH-443 vertical energy core spine
    const spine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 3.55, 0.62)), gcpGlowMat);
    spine.position.y = 2.55;
    group.add(spine);

    // Top spire beacon
    const spireCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.34, 0.72, 6)), gcpGlowMat);
    spireCap.position.y = 4.68;
    group.add(spireCap);

    // 5 Concentric Anti-Direct-GCP Shield Rings!
    const shieldRings: THREE.Mesh[] = [];
    const shieldMats: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < 5; i++) {
      const radius = 2.02 + i * 0.25;
      const sMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? palette.emerald : palette.sky,
          emissive: i % 2 === 0 ? palette.emerald : palette.sky,
          emissiveIntensity: 0.45,
          transparent: true,
          opacity: 0.34 + (4 - i) * 0.05,
          roughness: 0.25,
          metalness: 0.4,
        }),
      );
      const sMesh = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(radius, 0.028, 8, 64)), sMat);
      sMesh.position.y = 2.5;
      sMesh.rotation.set(0.35 + i * 0.32, i * 0.65, i * 0.42);
      group.add(sMesh);
      shieldRings.push(sMesh);
      shieldMats.push(sMat);
    }

    const hoverRing = createHoverSelectionRing(3.25, palette.emerald, geometries, materials);
    group.add(hoverRing);

    const hitMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.1, 3.1, 5.2, 12)), hitBoxMat);
    hitMesh.position.y = 2.6;
    hitMesh.userData = { stationId: 'gcp', section: 'gcp' as NavSection };
    group.add(hitMesh);
    interactables.push(hitMesh);

    root.add(group);
    stations.push({
      id: 'gcp',
      section: 'gcp',
      label: '04 GCP SSH 护盾堡垒',
      code: '5-LAYER SHIELD',
      group,
      hitMesh,
      anchorLocalY: 5.4,
      emissiveMaterials: [gcpGlowMat, ...shieldMats],
      hoverRing,
      animate: (elapsed, dt, energy, shieldSpeed, boost) => {
        const s = shieldSpeed + boost * 2.8;
        for (let i = 0; i < shieldRings.length; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          shieldRings[i].rotation.y += dt * s * (0.65 + i * 0.18) * dir;
          shieldRings[i].rotation.x += dt * s * 0.24 * -dir;
          shieldMats[i].emissiveIntensity = 0.24 + energy * 0.65 + boost * 1.5;
          shieldMats[i].opacity = Math.min(0.88, 0.24 + energy * 0.26 + boost * 0.4);
        }
        spireCap.position.y = 4.65 + Math.sin(elapsed * 2.8) * 0.08;
        gcpGlowMat.emissiveIntensity = 0.32 + energy * 1.15 + boost * 1.6;
      },
    });
  }

  // =========================================================================
  // SECONDARY LANDMARK: Direct Bypass Beacon (本机直连出口锚点)
  // =========================================================================
  {
    const directGroup = new THREE.Group();
    directGroup.position.set(STATION_POSITIONS.directBeacon.x, 0, STATION_POSITIONS.directBeacon.z);
    addContactShadow(directGroup, 1.5, textures.contactShadow, geometries, materials);

    const dBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 1.15, 0.28, 6)), sharedPlinthMat);
    dBase.position.y = 0.14;
    directGroup.add(dBase);

    const dPylon = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.36, 1.35, 6)), sharedArmorMat);
    dPylon.position.y = 0.92;
    directGroup.add(dPylon);

    const dCapMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.amber,
        emissive: palette.amber,
        emissiveIntensity: 0.6,
        roughness: 0.3,
        metalness: 0.3,
      }),
    );
    const dCap = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.26, 0)), dCapMat);
    dCap.position.y = 1.85;
    directGroup.add(dCap);
    root.add(directGroup);
  }

  // =========================================================================
  // 3. Elevated Fiber / Energy Conduits (TubeGeometry)
  // =========================================================================
  const makeConduit = (
    id: ConduitHandle['id'],
    points: THREE.Vector3[],
    colorHex: number,
    radius = 0.068,
  ): ConduitHandle => {
    const curve = new THREE.CatmullRomCurve3(points);
    const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 44, radius, 8, false));
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.45,
        roughness: 0.3,
        metalness: 0.2,
        transparent: true,
        opacity: 0.82,
      }),
    );
    const mesh = new THREE.Mesh(tubeGeo, mat);
    root.add(mesh);
    return {
      id,
      curve,
      tubeMesh: mesh,
      material: mat,
      activeColor: new THREE.Color(colorHex),
    };
  };

  const pGw = STATION_POSITIONS.gateway;
  const pCore = STATION_POSITIONS.core;
  const pTyty = STATION_POSITIONS.tyty;
  const pGcp = STATION_POSITIONS.gcp;
  const pDir = STATION_POSITIONS.directBeacon;

  const conduits: Record<ConduitHandle['id'], ConduitHandle> = {
    entryToCore: makeConduit(
      'entryToCore',
      [
        new THREE.Vector3(pGw.x + 0.6, 1.5, pGw.z - 0.3),
        new THREE.Vector3((pGw.x + pCore.x) * 0.5, 2.7, (pGw.z + pCore.z) * 0.5 + 0.6),
        new THREE.Vector3(pCore.x - 0.8, 1.8, pCore.z + 0.2),
      ],
      palette.sky,
      0.072,
    ),
    coreToTyty: makeConduit(
      'coreToTyty',
      [
        new THREE.Vector3(pCore.x + 0.8, 1.9, pCore.z + 0.2),
        new THREE.Vector3((pCore.x + pTyty.x) * 0.5, 3.1, (pCore.z + pTyty.z) * 0.5 - 0.4),
        new THREE.Vector3(pTyty.x - 0.7, 2.1, pTyty.z - 0.2),
      ],
      palette.sky,
      0.072,
    ),
    tytyToGcp: makeConduit(
      'tytyToGcp',
      [
        new THREE.Vector3(pTyty.x + 0.7, 2.3, pTyty.z - 0.3),
        new THREE.Vector3((pTyty.x + pGcp.x) * 0.5, 3.9, (pTyty.z + pGcp.z) * 0.5 - 0.9),
        new THREE.Vector3(pGcp.x - 1.1, 2.5, pGcp.z + 0.2),
      ],
      palette.emerald,
      0.082,
    ),
    coreToDirect: makeConduit(
      'coreToDirect',
      [
        new THREE.Vector3(pCore.x + 0.1, 1.4, pCore.z + 0.8),
        new THREE.Vector3((pCore.x + pDir.x) * 0.5 - 0.4, 2.2, (pCore.z + pDir.z) * 0.5),
        new THREE.Vector3(pDir.x, 1.45, pDir.z - 0.2),
      ],
      palette.amber,
      0.056,
    ),
  };

  // Deflected Reject Arc (bounces off the GCP shield boundary)
  const rejectCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(pCore.x + 0.4, 2.4, pCore.z - 0.4),
    new THREE.Vector3(3.2, 4.9, -2.5),
    new THREE.Vector3(5.6, 3.4, -1.9), // Shield impact point
    new THREE.Vector3(4.3, 6.2, -3.8), // Deflected away
  ]);
  const rejectGeo = trackGeo(new THREE.TubeGeometry(rejectCurve, 36, 0.045, 6, false));
  const rejectMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.crimson,
      emissive: palette.crimson,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.0,
      roughness: 0.3,
    }),
  );
  const rejectMesh = new THREE.Mesh(rejectGeo, rejectMaterial);
  root.add(rejectMesh);

  // =========================================================================
  // 4. Instanced Data Packet Streams (72 animated capsules across all branches)
  // =========================================================================
  const packetCount = 72;
  const packetGeo = trackGeo(new THREE.CapsuleGeometry(0.115, 0.46, 4, 8));
  packetGeo.rotateX(Math.PI / 2); // Align length along +Z so lookAt aims cleanly along tangent
  const packetMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
    }),
  );
  const packetMesh = new THREE.InstancedMesh(packetGeo, packetMat, packetCount);
  packetMesh.frustumCulled = false; // Animated every frame across full world bounds
  root.add(packetMesh);

  // =========================================================================
  // 5. Route-Preview Highlighted Tracer Beacon
  // =========================================================================
  const tracerGroup = new THREE.Group();
  tracerGroup.visible = false;
  const tracerCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.emerald,
      emissive: palette.emerald,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    }),
  );
  const tracerCore = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 16, 16)), tracerCoreMat);
  const tracerHalo = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.42, 0.035, 8, 24)),
    tracerCoreMat,
  );
  tracerGroup.add(tracerCore);
  tracerGroup.add(tracerHalo);
  root.add(tracerGroup);

  // =========================================================================
  // 6. Tactical Deck Radar Sweep Ring (triggered on Exit Probe / Connect)
  // =========================================================================
  const radarGeo = trackGeo(new THREE.RingGeometry(0.85, 1.0, 72));
  radarGeo.rotateX(-Math.PI / 2);
  const radarMaterial = trackMat(
    new THREE.MeshBasicMaterial({
      color: palette.sky,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const radarRing = new THREE.Mesh(radarGeo, radarMaterial);
  radarRing.position.set(pCore.x + 1.8, 0.05, 0.4);
  root.add(radarRing);

  const applyTheme = (
    nextPalette: SceneThemePalette,
    isDark: boolean,
    tex: ProceduralTextureBundle,
  ) => {
    floorMaterial.map = isDark ? tex.deckDark : tex.deckLight;
    floorMaterial.needsUpdate = true;
    sharedPlinthMat.color.setHex(nextPalette.plinthColor);
    sharedArmorMat.color.setHex(nextPalette.armorColor);
    sharedTrimMat.color.setHex(nextPalette.trimMetalColor);
    monolithMaterial.color.setHex(nextPalette.monolithColor);
    for (let i = 0; i < monolithCount; i++) {
      const tint = 0.88 + ((i * 13) % 7) * 0.04;
      cTmp.setHex(nextPalette.monolithColor).multiplyScalar(tint);
      monoliths.setColorAt(i, cTmp);
    }
    if (monoliths.instanceColor) monoliths.instanceColor.needsUpdate = true;
    conduits.entryToCore.activeColor.setHex(nextPalette.sky);
    conduits.coreToTyty.activeColor.setHex(nextPalette.sky);
    conduits.tytyToGcp.activeColor.setHex(nextPalette.emerald);
    conduits.coreToDirect.activeColor.setHex(nextPalette.amber);
    radarMaterial.color.setHex(nextPalette.sky);
  };

  return {
    root,
    floorMesh,
    floorMaterial,
    monoliths,
    monolithMaterial,
    stations,
    interactables,
    conduits,
    rejectCurve,
    rejectMesh,
    rejectMaterial,
    packetMesh,
    packetCount,
    tracerGroup,
    tracerCoreMat,
    radarRing,
    radarMaterial,
    sharedPlinthMat,
    sharedArmorMat,
    sharedTrimMat,
    applyTheme,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function getOutboundHex(outbound: OutboundKind, palette: SceneThemePalette): number {
  if (outbound === 'chain') return palette.emerald;
  if (outbound === 'tyty') return palette.sky;
  if (outbound === 'reject') return palette.crimson;
  return palette.amber;
}
