import * as THREE from 'three';
import type { GeoPoint, NavSection, OutboundKind } from '../types/proxy';
import {
  type ActiveGeoAnchors,
  BUILDING_ROOF_ALT,
  GLOBE_RADIUS,
  latLonToVec3,
  sampleGreatCircleArc,
} from '../core/geoRoutes';
import type { EarthTextureBundle } from './earthTextures';
import type { ProceduralTextureBundle, SceneThemePalette } from './materials';

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _tmpNormal = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();

export function placeOnGlobe(obj: THREE.Object3D, geo: GeoPoint, radius = GLOBE_RADIUS): void {
  const p = latLonToVec3(geo.lat, geo.lon, radius);
  _tmpPos.set(p.x, p.y, p.z);
  obj.position.copy(_tmpPos);
  _tmpNormal.copy(_tmpPos).normalize();
  obj.quaternion.setFromUnitVectors(WORLD_UP, _tmpNormal);
}

export interface BuildingHandle {
  id: 'home' | 'tyty' | 'gcp';
  section: NavSection;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  anchorLocalY: number;
  hoverRing: THREE.Mesh;
  animate: (elapsed: number, dt: number, energy: number, shieldSpeed: number, boost: number) => void;
}

export interface FlightArcHandle {
  id: 'homeToTyty' | 'tytyToGcp';
  curve: THREE.CatmullRomCurve3;
  tubeMesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  planeGroup: THREE.Group;
  planeMat: THREE.MeshStandardMaterial;
  activeColor: THREE.Color;
  totalIndexCount: number;
  rebuild: (from: GeoPoint, to: GeoPoint) => void;
}

export interface GlobeWorldHandles {
  root: THREE.Group;
  earthMesh: THREE.Mesh;
  earthMat: THREE.MeshStandardMaterial;
  atmosphereMat: THREE.MeshBasicMaterial;
  stars: THREE.Points;
  buildings: BuildingHandle[];
  interactables: THREE.Object3D[];
  arcs: Record<FlightArcHandle['id'], FlightArcHandle>;
  rejectCurve: THREE.CatmullRomCurve3;
  rejectMesh: THREE.Mesh;
  rejectMat: THREE.MeshStandardMaterial;
  packetMesh: THREE.InstancedMesh;
  packetCount: number;
  tracerGroup: THREE.Group;
  tracerCoreMat: THREE.MeshStandardMaterial;
  syncAnchors: (anchors: ActiveGeoAnchors) => void;
  dispose: () => void;
}

function createSelectionRing(
  radius: number,
  color: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): THREE.Mesh {
  const geo = trackGeo(new THREE.RingGeometry(radius - 0.04, radius, 40));
  geo.rotateX(-Math.PI / 2);
  const mat = trackMat(
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.04;
  return mesh;
}

function createAirplaneMesh(
  colorHex: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): { group: THREE.Group; mat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const mat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      emissive: colorHex,
      emissiveIntensity: 0.72,
      roughness: 0.25,
      metalness: 0.45,
    }),
  );

  const fuselage = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.072, 0.48, 8)), mat);
  fuselage.rotation.x = Math.PI / 2;
  group.add(fuselage);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.12);
  wingShape.lineTo(0.36, -0.12);
  wingShape.lineTo(0.36, -0.18);
  wingShape.lineTo(0, -0.04);
  wingShape.lineTo(-0.36, -0.18);
  wingShape.lineTo(-0.36, -0.12);
  wingShape.closePath();
  const wingGeo = trackGeo(new THREE.ExtrudeGeometry(wingShape, { depth: 0.022, bevelEnabled: false }));
  wingGeo.rotateX(Math.PI / 2);
  wingGeo.translate(0, 0.01, 0);
  group.add(new THREE.Mesh(wingGeo, mat));

  const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.14, 0.12)), mat);
  tail.position.set(0, 0.065, -0.16);
  group.add(tail);

  return { group, mat };
}

export function buildGlobeWorld(
  palette: SceneThemePalette,
  earthTex: EarthTextureBundle,
  textures: ProceduralTextureBundle,
  initialAnchors: ActiveGeoAnchors,
): GlobeWorldHandles {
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

  // =========================================================================
  // 1. SLATE-BLUE EARTH GLOBE + ATMOSPHERE RIM + SUBTLE STARFIELD
  // =========================================================================
  const earthGeo = trackGeo(new THREE.SphereGeometry(GLOBE_RADIUS, 44, 32));
  const earthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: earthTex.albedoMap,
      bumpMap: earthTex.bumpMap,
      bumpScale: 0.12,
      roughness: 0.9,
      metalness: 0.05,
      envMapIntensity: 0.22,
    }),
  );
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  root.add(earthMesh);

  const atmoGeo = trackGeo(new THREE.SphereGeometry(GLOBE_RADIUS * 1.032, 32, 24));
  const atmosphereMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: palette.atmosphereColor,
      transparent: true,
      opacity: 0.13,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  root.add(new THREE.Mesh(atmoGeo, atmosphereMat));

  const starCount = 260;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const u = ((i * 1973 + 9277) % 10000) / 10000;
    const v = ((i * 4219 + 3571) % 10000) / 10000;
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = 56 + (i % 19) * 1.4;
    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi);
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xbfd4ee,
      size: 0.2,
      transparent: true,
      opacity: 0.45,
      sizeAttenuation: true,
    }),
  );
  const stars = new THREE.Points(starGeo, starMat);
  root.add(stars);

  const plinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.plinthColor,
      roughness: 0.85,
      metalness: 0.16,
    }),
  );
  const trimMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.trimMetalColor,
      roughness: 0.32,
      metalness: 0.78,
      bumpMap: textures.brushedBump,
      bumpScale: 0.015,
    }),
  );
  const hitBoxMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));

  const buildings: BuildingHandle[] = [];
  const interactables: THREE.Object3D[] = [];

  // =========================================================================
  // BUILDING 01: 本地住房 — Compact Blue-Grey Architectural House (CN)
  // Scaled sleekly (~0.72 tall) so flight arcs soar completely unobstructed above it
  // =========================================================================
  {
    const group = new THREE.Group();

    const wallMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.houseWallColor,
        roughness: 0.8,
        metalness: 0.05,
      }),
    );
    const roofMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.houseRoofColor,
        roughness: 0.65,
        metalness: 0.16,
      }),
    );
    const windowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x93c5fd,
        emissiveIntensity: 0.72,
        roughness: 0.22,
        metalness: 0.18,
      }),
    );
    const lawnMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.houseLawnColor,
        roughness: 0.88,
        metalness: 0.05,
      }),
    );
    const signalMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.arcPrimary,
        emissive: palette.arcPrimary,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      }),
    );

    const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.52, 0.12, 16)), plinthMat);
    base.position.y = 0.01;
    group.add(base);

    const yard = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.4, 0.42, 0.035, 16)), lawnMat);
    yard.position.y = 0.085;
    group.add(yard);

    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.34, 0.4)), wallMat);
    body.position.set(-0.02, 0.27, 0);
    body.castShadow = true;
    group.add(body);

    const sideWing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.21, 0.3)), wallMat);
    sideWing.position.set(0.26, 0.205, 0.02);
    group.add(sideWing);

    const gable = new THREE.Shape();
    gable.moveTo(-0.29, 0);
    gable.lineTo(0, 0.22);
    gable.lineTo(0.29, 0);
    gable.closePath();
    const roofGeo = trackGeo(
      new THREE.ExtrudeGeometry(gable, {
        depth: 0.48,
        bevelEnabled: true,
        bevelThickness: 0.014,
        bevelSize: 0.014,
        bevelSegments: 2,
      }),
    );
    roofGeo.translate(-0.02, 0.44, -0.24);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.castShadow = true;
    group.add(roof);

    const chimney = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.18, 0.07)), roofMat);
    chimney.position.set(0.12, 0.6, -0.09);
    group.add(chimney);

    for (const wx of [-0.15, 0.09]) {
      const winF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.085, 0.026)), windowMat);
      winF.position.set(wx, 0.34, 0.2);
      group.add(winF);

      const winB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.085, 0.026)), windowMat);
      winB.position.set(wx, 0.34, -0.2);
      group.add(winB);
    }
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.15, 0.026)), roofMat);
    door.position.set(-0.02, 0.18, 0.2);
    group.add(door);

    const winLow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.085, 0.026)), windowMat);
    winLow.position.set(0.11, 0.21, 0.2);
    group.add(winLow);

    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.02, 0.24, 8)), trimMetalMat);
    mast.position.set(-0.14, 0.65, 0.08);
    group.add(mast);

    const signalRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.085, 0.012, 8, 20)), signalMat);
    signalRing.rotation.x = Math.PI / 2;
    signalRing.position.set(-0.14, 0.76, 0.08);
    group.add(signalRing);

    const hoverRing = createSelectionRing(0.6, palette.arcPrimary, trackGeo, trackMat);
    group.add(hoverRing);

    const hitMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 1.05, 12)), hitBoxMat);
    hitMesh.position.y = 0.5;
    hitMesh.userData = { stationId: 'home', section: 'apps' as NavSection };
    group.add(hitMesh);
    interactables.push(hitMesh);

    placeOnGlobe(group, initialAnchors.home);
    root.add(group);

    buildings.push({
      id: 'home',
      section: 'apps',
      group,
      hitMesh,
      anchorLocalY: 0.96,
      hoverRing,
      animate: (elapsed, dt, energy, _shieldSpeed, boost) => {
        signalRing.rotation.z += dt * (1.0 + energy * 1.6);
        signalRing.scale.setScalar(1 + Math.sin(elapsed * 2.8) * 0.07);
        windowMat.emissiveIntensity = 0.4 + energy * 0.65 + boost * 0.5;
        signalMat.emissiveIntensity = 0.35 + energy * 0.9 + boost * 1.0;
      },
    });
  }

  // =========================================================================
  // BUILDING 02: Tyty 服务器机房 — Compact Steel-Blue IDC Facility (~0.78 tall)
  // =========================================================================
  {
    const group = new THREE.Group();

    const chassisMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.serverChassisColor,
        roughness: 0.42,
        metalness: 0.62,
        bumpMap: textures.brushedBump,
        bumpScale: 0.018,
      }),
    );
    const rackFrontMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.serverRackFront,
        emissive: palette.arcPrimary,
        emissiveMap: textures.serverRackFront,
        emissiveIntensity: 0.6,
        roughness: 0.28,
        metalness: 0.35,
      }),
    );
    const accentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.arcPrimary,
        emissive: palette.arcPrimary,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      }),
    );

    const pad = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.52, 0.58, 0.12, 16)), plinthMat);
    pad.position.y = 0.01;
    group.add(pad);

    const hall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.66, 0.52, 0.44)), chassisMat);
    hall.position.y = 0.33;
    hall.castShadow = true;
    group.add(hall);

    const rackFront = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.56, 0.42)), rackFrontMat);
    rackFront.position.set(0, 0.33, 0.225);
    group.add(rackFront);

    const rackBack = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.56, 0.42)), rackFrontMat);
    rackBack.position.set(0, 0.33, -0.225);
    rackBack.rotation.y = Math.PI;
    group.add(rackBack);

    const fascia = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 0.05, 0.48)), accentMat);
    fascia.position.y = 0.61;
    group.add(fascia);

    const fans: THREE.Mesh[] = [];
    for (const cx of [-0.16, 0.12]) {
      const hvac = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.1, 0.18)), trimMetalMat);
      hvac.position.set(cx, 0.69, 0);
      group.add(hvac);

      const fan = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.016, 0.028)), chassisMat);
      fan.position.set(cx, 0.745, 0);
      group.add(fan);
      fans.push(fan);
    }

    const hoverRing = createSelectionRing(0.66, palette.arcPrimary, trackGeo, trackMat);
    group.add(hoverRing);

    const hitMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.66, 0.66, 1.1, 12)), hitBoxMat);
    hitMesh.position.y = 0.52;
    hitMesh.userData = { stationId: 'tyty', section: 'exits' as NavSection };
    group.add(hitMesh);
    interactables.push(hitMesh);

    placeOnGlobe(group, initialAnchors.tyty);
    root.add(group);

    buildings.push({
      id: 'tyty',
      section: 'exits',
      group,
      hitMesh,
      anchorLocalY: 0.98,
      hoverRing,
      animate: (_elapsed, dt, energy, _shieldSpeed, boost) => {
        for (const f of fans) {
          f.rotation.y += dt * (2.5 + energy * 7.0 + boost * 5.0);
        }
        rackFrontMat.emissiveIntensity = 0.25 + energy * 0.7 + boost * 0.85;
        accentMat.emissiveIntensity = 0.2 + energy * 0.85 + boost * 1.1;
      },
    });
  }

  // =========================================================================
  // BUILDING 03: GCP 落地大楼 — Slender Blue-Grey Glass Skyscraper (~1.56 tall)
  // Compact footprint so LA -> Oregon flight arch stays completely clear!
  // =========================================================================
  {
    const group = new THREE.Group();

    const glassTowerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.skyscraperWindows,
        emissive: 0x93c5fd,
        emissiveMap: textures.skyscraperWindows,
        emissiveIntensity: 0.36,
        roughness: 0.26,
        metalness: 0.56,
      }),
    );
    const crownMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: palette.arcSecondary,
        emissive: palette.arcPrimary,
        emissiveIntensity: 0.9,
        roughness: 0.24,
      }),
    );

    const plaza = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.48, 0.55, 0.12, 8)), plinthMat);
    plaza.position.y = 0.01;
    group.add(plaza);

    const lobby = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.16, 0.46)), trimMetalMat);
    lobby.position.y = 0.15;
    group.add(lobby);

    const tier1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.52, 0.4)), glassTowerMat);
    tier1.position.y = 0.49;
    tier1.castShadow = true;
    group.add(tier1);

    const tier2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.31, 0.4, 0.31)), glassTowerMat);
    tier2.position.y = 0.95;
    tier2.castShadow = true;
    group.add(tier2);

    const tier3 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.2, 0.22)), glassTowerMat);
    tier3.position.y = 1.25;
    group.add(tier3);

    const crownCollar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.25, 0.04, 0.25)), crownMat);
    crownCollar.position.y = 1.36;
    group.add(crownCollar);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.92, 0.036)), trimMetalMat);
        col.position.set(sx * 0.2, 0.68, sz * 0.2);
        group.add(col);
      }
    }

    const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.022, 0.24, 8)), trimMetalMat);
    spire.position.y = 1.5;
    group.add(spire);

    const spireTip = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.045, 0)), crownMat);
    spireTip.position.y = 1.63;
    group.add(spireTip);

    // 5 Sleek Blue-Grey Anti-Direct-GCP Shield Rings
    const shieldRings: THREE.Mesh[] = [];
    const shieldMats: THREE.MeshStandardMaterial[] = [];
    for (let i = 0; i < 5; i++) {
      const r = 0.44 + i * 0.068;
      const sMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? palette.arcSecondary : palette.arcPrimary,
          emissive: i % 2 === 0 ? palette.arcPrimary : 0x64748b,
          emissiveIntensity: 0.42,
          transparent: true,
          opacity: 0.26 + (4 - i) * 0.04,
          roughness: 0.25,
          metalness: 0.4,
        }),
      );
      const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(r, 0.009, 8, 44)), sMat);
      ring.position.y = 0.8;
      ring.rotation.set(0.38 + i * 0.3, i * 0.65, i * 0.4);
      group.add(ring);
      shieldRings.push(ring);
      shieldMats.push(sMat);
    }

    const hoverRing = createSelectionRing(0.68, palette.arcSecondary, trackGeo, trackMat);
    group.add(hoverRing);

    const hitMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.68, 0.68, 1.8, 12)), hitBoxMat);
    hitMesh.position.y = 0.88;
    hitMesh.userData = { stationId: 'gcp', section: 'gcp' as NavSection };
    group.add(hitMesh);
    interactables.push(hitMesh);

    placeOnGlobe(group, initialAnchors.gcp);
    root.add(group);

    buildings.push({
      id: 'gcp',
      section: 'gcp',
      group,
      hitMesh,
      anchorLocalY: 1.82,
      hoverRing,
      animate: (elapsed, dt, energy, shieldSpeed, boost) => {
        const s = shieldSpeed + boost * 2.2;
        for (let i = 0; i < shieldRings.length; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          shieldRings[i].rotation.y += dt * s * (0.65 + i * 0.18) * dir;
          shieldRings[i].rotation.x += dt * s * 0.22 * -dir;
          shieldMats[i].emissiveIntensity = 0.2 + energy * 0.65 + boost * 1.1;
          shieldMats[i].opacity = Math.min(0.82, 0.18 + energy * 0.24 + boost * 0.32);
        }
        glassTowerMat.emissiveIntensity = 0.16 + energy * 0.48 + boost * 0.45;
        crownMat.emissiveIntensity = 0.3 + energy * 1.0 + boost * 1.2;
        spireTip.position.y = 1.63 + Math.sin(elapsed * 2.6) * 0.025;
      },
    });
  }

  // =========================================================================
  // 2. HIGH-ARCH AIRLINE FLIGHT ARCS (Completely clear above rooftops!)
  // =========================================================================
  const createFlightArc = (
    id: FlightArcHandle['id'],
    from: GeoPoint,
    to: GeoPoint,
    startAlt: number,
    endAlt: number,
    colorHex: number,
    radius: number,
  ): FlightArcHandle => {
    const pts = sampleGreatCircleArc(from, to, GLOBE_RADIUS, startAlt, endAlt, undefined, 32).map(
      (p) => new THREE.Vector3(p.x, p.y, p.z),
    );
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 36, radius, 6, false);
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.78,
        roughness: 0.25,
        metalness: 0.18,
        transparent: true,
        opacity: 0.94,
      }),
    );
    const tubeMesh = new THREE.Mesh(tubeGeo, mat);
    root.add(tubeMesh);

    const { group: planeGroup, mat: planeMat } = createAirplaneMesh(colorHex, trackGeo, trackMat);
    root.add(planeGroup);

    const handle: FlightArcHandle = {
      id,
      curve,
      tubeMesh,
      material: mat,
      planeGroup,
      planeMat,
      activeColor: new THREE.Color(colorHex),
      totalIndexCount: tubeGeo.index ? tubeGeo.index.count : tubeGeo.attributes.position.count,
      rebuild: (nextFrom: GeoPoint, nextTo: GeoPoint) => {
        const nextPts = sampleGreatCircleArc(
          nextFrom,
          nextTo,
          GLOBE_RADIUS,
          startAlt,
          endAlt,
          undefined,
          32,
        ).map((p) => new THREE.Vector3(p.x, p.y, p.z));
        handle.curve = new THREE.CatmullRomCurve3(nextPts);
        const oldGeo = handle.tubeMesh.geometry;
        const nextGeo = new THREE.TubeGeometry(handle.curve, 36, radius, 6, false);
        handle.tubeMesh.geometry = nextGeo;
        handle.totalIndexCount = nextGeo.index
          ? nextGeo.index.count
          : nextGeo.attributes.position.count;
        oldGeo.dispose();
      },
    };
    return handle;
  };

  const arcs: Record<FlightArcHandle['id'], FlightArcHandle> = {
    homeToTyty: createFlightArc(
      'homeToTyty',
      initialAnchors.home,
      initialAnchors.tyty,
      BUILDING_ROOF_ALT.home,
      BUILDING_ROOF_ALT.tyty,
      palette.arcPrimary,
      0.064,
    ),
    tytyToGcp: createFlightArc(
      'tytyToGcp',
      initialAnchors.tyty,
      initialAnchors.gcp,
      BUILDING_ROOF_ALT.tyty,
      BUILDING_ROOF_ALT.gcp,
      palette.arcSecondary,
      0.068,
    ),
  };

  // Deflected Reject Arc (triggered only when testing blocked route in Rulesets)
  const buildRejectCurve = (home: GeoPoint, gcp: GeoPoint): THREE.CatmullRomCurve3 => {
    const raw = sampleGreatCircleArc(home, gcp, GLOBE_RADIUS, BUILDING_ROOF_ALT.home, BUILDING_ROOF_ALT.gcp, 3.2, 24);
    const pts = raw.slice(0, 15).map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const last = pts[pts.length - 1].clone();
    pts.push(last.clone().normalize().multiplyScalar(last.length() + 2.6));
    return new THREE.CatmullRomCurve3(pts);
  };
  const rejectCurve = buildRejectCurve(initialAnchors.home, initialAnchors.gcp);
  const rejectGeo = new THREE.TubeGeometry(rejectCurve, 34, 0.04, 6, false);
  const rejectMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.rejectTint,
      emissive: palette.rejectTint,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0,
      roughness: 0.25,
    }),
  );
  const rejectMesh = new THREE.Mesh(rejectGeo, rejectMat);
  root.add(rejectMesh);

  // =========================================================================
  // 3. INSTANCED DATA PACKET PULSES ALONG FLIGHT ARCS
  // =========================================================================
  const packetCount = 24;
  const packetGeo = trackGeo(new THREE.CapsuleGeometry(0.06, 0.24, 4, 8));
  packetGeo.rotateX(Math.PI / 2);
  const packetMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
    }),
  );
  const packetMesh = new THREE.InstancedMesh(packetGeo, packetMat, packetCount);
  packetMesh.frustumCulled = false;
  root.add(packetMesh);

  // =========================================================================
  // 4. ROUTE-PREVIEW TRACER BEACON
  // =========================================================================
  const tracerGroup = new THREE.Group();
  tracerGroup.visible = false;
  const tracerCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: palette.arcSecondary,
      emissive: palette.arcPrimary,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    }),
  );
  tracerGroup.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 12, 12)), tracerCoreMat));
  tracerGroup.add(new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.32, 0.028, 8, 20)), tracerCoreMat));
  root.add(tracerGroup);

  const syncAnchors = (anchors: ActiveGeoAnchors) => {
    const homeB = buildings.find((b) => b.id === 'home');
    const tytyB = buildings.find((b) => b.id === 'tyty');
    const gcpB = buildings.find((b) => b.id === 'gcp');

    if (homeB) placeOnGlobe(homeB.group, anchors.home);
    if (tytyB) placeOnGlobe(tytyB.group, anchors.tyty);
    if (gcpB) placeOnGlobe(gcpB.group, anchors.gcp);

    arcs.homeToTyty.rebuild(anchors.home, anchors.tyty);
    arcs.tytyToGcp.rebuild(anchors.tyty, anchors.gcp);
  };

  return {
    root,
    earthMesh,
    earthMat,
    atmosphereMat,
    stars,
    buildings,
    interactables,
    arcs,
    rejectCurve,
    rejectMesh,
    rejectMat,
    packetMesh,
    packetCount,
    tracerGroup,
    tracerCoreMat,
    syncAnchors,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      arcs.homeToTyty.tubeMesh.geometry.dispose();
      arcs.tytyToGcp.tubeMesh.geometry.dispose();
      rejectMesh.geometry.dispose();
    },
  };
}

export function getOutboundHex(outbound: OutboundKind, palette: SceneThemePalette): number {
  if (outbound === 'chain') return palette.arcSecondary;
  if (outbound === 'tyty') return palette.arcPrimary;
  return palette.rejectTint;
}
