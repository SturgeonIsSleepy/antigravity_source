import type {
  ConnectionStatus,
  GeoPoint,
  NavSection,
  OutboundKind,
  RememberedGeoState,
  RoutePolicy,
  Ruleset,
  TytyNode,
} from '../types/proxy';
import { usesGcpOutbound } from './rulesetEngine';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type CameraMode = 'overview' | 'tyty' | 'rulesets' | 'apps' | 'gcp';

export type SceneEventKind =
  | 'connect_ignition'
  | 'disconnect_cool'
  | 'firewall_sync'
  | 'ip_rotate'
  | 'route_preview'
  | 'route_switch';

export interface SceneEvent {
  id: number;
  kind: SceneEventKind;
  outbound?: OutboundKind;
  label?: string;
}

export interface CameraRigState {
  position: Vec3;
  target: Vec3;
  fov: number;
  fovKick: number;
  trauma: number;
}

export const GLOBE_RADIUS = 10.0;

/** Compact rooftop anchor heights so flight arcs connect cleanly above buildings and stay visible when zoomed out. */
export const BUILDING_ROOF_ALT = {
  home: 0.72,
  tyty: 0.78,
  gcp: 1.56,
} as const;

export const DEFAULT_USER_GEO: GeoPoint = {
  lat: 31.23,
  lon: 121.47,
  city: '上海',
  country: 'CN',
  code: 'CN-SHA',
};

export const DEFAULT_TYTY_GEO: GeoPoint = {
  lat: 34.05,
  lon: -118.24,
  city: '洛杉矶',
  country: 'US',
  code: 'US-LAX',
};

export const DEFAULT_GCP_GEO: GeoPoint = {
  lat: 45.59,
  lon: -121.18,
  city: '俄勒冈',
  country: 'US',
  code: 'US-OR',
};

export const NODE_GEO_MAP: Record<string, GeoPoint> = {
  'us-lax-01': DEFAULT_TYTY_GEO,
  'us-sjc-02': {
    lat: 37.34,
    lon: -121.89,
    city: '圣何塞',
    country: 'US',
    code: 'US-SJC',
  },
  'sg-01': {
    lat: 1.35,
    lon: 103.82,
    city: '新加坡',
    country: 'SG',
    code: 'SG-SIN',
  },
  'jp-tyo-01': {
    lat: 35.68,
    lon: 139.65,
    city: '东京',
    country: 'JP',
    code: 'JP-TYO',
  },
  'hk-01': {
    lat: 22.32,
    lon: 114.17,
    city: '香港',
    country: 'HK',
    code: 'HK-HKG',
  },
  'dmit-lax-pro': DEFAULT_TYTY_GEO,
  'dmit-tyo-eb': {
    lat: 35.68,
    lon: 139.65,
    city: '东京',
    country: 'JP',
    code: 'JP-TYO',
  },
  'dmit-hkg-t1': {
    lat: 22.32,
    lon: 114.17,
    city: '香港',
    country: 'HK',
    code: 'HK-HKG',
  },
  'gcp-us-west1': DEFAULT_GCP_GEO,
  'gcp-us-west2': {
    lat: 34.05,
    lon: -118.24,
    city: '洛杉矶',
    country: 'US',
    code: 'US-LAX',
  },
  'gcp-asia-ne1': {
    lat: 35.68,
    lon: 139.65,
    city: '东京',
    country: 'JP',
    code: 'JP-TYO',
  },
};

export interface ProviderNodeGroup {
  provider: string;
  role: TytyNode['role'];
  nodes: TytyNode[];
}

export function groupProxyNodesByProvider(
  relayNodes: TytyNode[],
  landingNodes: TytyNode[],
): ProviderNodeGroup[] {
  const groups: ProviderNodeGroup[] = [];
  const index = new Map<string, ProviderNodeGroup>();

  for (const node of [...relayNodes, ...landingNodes]) {
    let g = index.get(node.provider);
    if (!g) {
      g = { provider: node.provider, role: node.role, nodes: [] };
      index.set(node.provider, g);
      groups.push(g);
    }
    g.nodes.push(node);
  }
  return groups;
}

export function createInitialRememberedGeo(): RememberedGeoState {
  return {
    hasConnectedOnce: false,
    firstNodeId: null,
    firstNodeName: null,
    firstNodeGeo: null,
    userGeo: DEFAULT_USER_GEO,
    gcpGeo: DEFAULT_GCP_GEO,
    connectedAt: null,
  };
}

export function resolveNodeGeo(node: TytyNode | null, remembered: RememberedGeoState): GeoPoint {
  if (node && NODE_GEO_MAP[node.id]) {
    return NODE_GEO_MAP[node.id];
  }
  if (remembered.firstNodeGeo) {
    return remembered.firstNodeGeo;
  }
  return DEFAULT_TYTY_GEO;
}

export interface ActiveGeoAnchors {
  home: GeoPoint;
  tyty: GeoPoint;
  gcp: GeoPoint;
}

export function resolveActiveGeoAnchors(
  selectedNode: TytyNode | null,
  remembered: RememberedGeoState,
  selectedLandingNode?: TytyNode | null,
): ActiveGeoAnchors {
  const gcpGeo =
    selectedLandingNode && NODE_GEO_MAP[selectedLandingNode.id]
      ? NODE_GEO_MAP[selectedLandingNode.id]
      : (remembered.gcpGeo ?? DEFAULT_GCP_GEO);
  return {
    home: remembered.userGeo ?? DEFAULT_USER_GEO,
    tyty: resolveNodeGeo(selectedNode, remembered),
    gcp: gcpGeo,
  };
}

export function latLonToVec3(latDeg: number, lonDeg: number, radius = GLOBE_RADIUS): Vec3 {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;
  return {
    x: -radius * Math.sin(phi) * Math.cos(theta),
    y: radius * Math.cos(phi),
    z: radius * Math.sin(phi) * Math.sin(theta),
  };
}

export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function scaleVec3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/**
 * Sample a smooth great-circle airline flight arc starting/ending cleanly at rooftop altitude
 * and arching proudly above both buildings so the route stays 100% readable at full globe zoom.
 */
export function sampleGreatCircleArc(
  from: GeoPoint,
  to: GeoPoint,
  radius = GLOBE_RADIUS,
  startAlt = 0.72,
  endAlt = 0.78,
  peakAltitude?: number,
  segments = 36,
): Vec3[] {
  const n0 = normalizeVec3(latLonToVec3(from.lat, from.lon, 1));
  const n1 = normalizeVec3(latLonToVec3(to.lat, to.lon, 1));
  const dot = Math.min(1, Math.max(-1, dotVec3(n0, n1)));
  const omega = Math.acos(dot);

  // Ensure even short regional legs (e.g. LA -> Oregon) soar well above the skyscraper spire
  const baseMax = Math.max(startAlt, endAlt);
  const autoPeak = Math.min(3.85, Math.max(baseMax + 1.35, omega * 1.95 + 0.9));
  const maxAlt = peakAltitude ?? autoPeak;

  const pts: Vec3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let dir: Vec3;
    if (omega < 0.0001) {
      dir = n0;
    } else {
      const sinO = Math.sin(omega);
      const w0 = Math.sin((1 - t) * omega) / sinO;
      const w1 = Math.sin(t * omega) / sinO;
      dir = normalizeVec3({
        x: n0.x * w0 + n1.x * w1,
        y: n0.y * w0 + n1.y * w1,
        z: n0.z * w0 + n1.z * w1,
      });
    }
    const baseLine = startAlt + (endAlt - startAlt) * t;
    const archLift = Math.sin(Math.PI * t) * Math.max(0.85, maxAlt - baseLine);
    pts.push(scaleVec3(dir, radius + baseLine + archLift));
  }
  return pts;
}

export interface RouteArcPlan {
  /** Home (CN) -> Tyty Server */
  homeToTyty: boolean;
  /** Tyty Server -> GCP Skyscraper */
  tytyToGcp: boolean;
  /** Active proxy outbounds (empty when direct!) */
  activeOutbounds: OutboundKind[];
  packetSpeedMultiplier: number;
  stationEnergy: {
    home: number;
    tyty: number;
    gcp: number;
  };
  shieldAngularSpeed: number;
}

/**
 * Exact proxy routing graph:
 * - direct: ZERO arcs on the globe ("直连就什么也没有").
 * - tyty: ONLY Home -> Tyty Server.
 * - chain: Home -> Tyty Server -> GCP Skyscraper.
 * - split: Strictly evaluates enabled ruleset groups & default_outbound for chain / tyty.
 * - NEVER draws a direct line from Home to GCP!
 */
export function computeRouteGraph(
  routePolicy: RoutePolicy,
  ruleset: Ruleset,
  connectionStatus: ConnectionStatus,
  gcpGuardValid: boolean,
  nodeLatencyMs: number,
): RouteArcPlan {
  const isLive = connectionStatus === 'connected';
  const isBooting = connectionStatus === 'connecting';
  const energy = isLive ? 1.0 : isBooting ? 0.68 : 0.38;

  let hasChain = false;
  let hasTytyExit = false;

  if (routePolicy === 'direct') {
    hasChain = false;
    hasTytyExit = false;
  } else if (routePolicy === 'tyty') {
    hasTytyExit = true;
  } else if (routePolicy === 'chain') {
    hasChain = true;
  } else {
    hasChain = usesGcpOutbound('split', ruleset);
    hasTytyExit =
      ruleset.default_outbound === 'tyty' ||
      ruleset.groups.some((g) => g.enabled && g.rules.length > 0 && g.outbound === 'tyty');
  }

  const homeToTyty = hasChain || hasTytyExit;
  const tytyToGcp = hasChain;

  const activeOutbounds: OutboundKind[] = [];
  if (hasChain) activeOutbounds.push('chain');
  if (hasTytyExit) activeOutbounds.push('tyty');

  const latencyNorm = Math.max(0.65, Math.min(1.5, 95 / Math.max(32, nodeLatencyMs || 70)));
  const packetSpeedMultiplier = isLive ? latencyNorm : isBooting ? 0.58 : 0.3;

  return {
    homeToTyty,
    tytyToGcp,
    activeOutbounds,
    packetSpeedMultiplier,
    stationEnergy: {
      home: energy,
      tyty: homeToTyty ? energy : 0.14,
      gcp: tytyToGcp ? (gcpGuardValid ? energy : 0.42) : 0.14,
    },
    shieldAngularSpeed: isLive && tytyToGcp ? 0.65 : 0.2,
  };
}

export interface GlobeVisibilityState {
  showHome: boolean;
  showRelay: boolean;
  showLanding: boolean;
  showHomeToRelayArc: boolean;
  showRelayToLandingArc: boolean;
  isLiveTraffic: boolean;
}

/**
 * Strict globe node visibility:
 * - Always displays ONLY the nodes that participate (or will participate upon clicking Connect)
 *   under the current route policy and ruleset — never scattering unused catalog nodes.
 * - Direct policy shows nothing in overview ("直连就什么也没有").
 * - `isLiveTraffic` is true only while connected/connecting so disconnected standby stays calm
 *   and allows the 3D viewport to enter 0% CPU/GPU idle sleep once settled.
 * - While inspecting a specific detail drawer (入口 IP / relay node / landing node),
 *   ensure that focused building is visible so the close-up always has its subject.
 */
export function computeGlobeVisibility(
  connectionStatus: ConnectionStatus,
  routePolicy: RoutePolicy,
  ruleset: Ruleset,
  cameraMode: CameraMode,
  drawerOpen: boolean,
): GlobeVisibilityState {
  const isLiveTraffic = connectionStatus === 'connected' || connectionStatus === 'connecting';
  const plan = computeRouteGraph(routePolicy, ruleset, connectionStatus, true, 72);

  const inspectingHome = drawerOpen && cameraMode === 'apps';
  const inspectingRelay = drawerOpen && cameraMode === 'tyty';
  const inspectingLanding = drawerOpen && cameraMode === 'gcp';

  if (routePolicy === 'direct') {
    return {
      showHome: inspectingHome,
      showRelay: inspectingRelay,
      showLanding: inspectingLanding,
      showHomeToRelayArc: false,
      showRelayToLandingArc: false,
      isLiveTraffic: false,
    };
  }

  return {
    showHome: true,
    showRelay: plan.homeToTyty || inspectingRelay,
    showLanding: plan.tytyToGcp || inspectingLanding,
    showHomeToRelayArc: plan.homeToTyty,
    showRelayToLandingArc: plan.tytyToGcp,
    isLiveTraffic,
  };
}

function computeLocalBasis(normal: Vec3): { east: Vec3; north: Vec3 } {
  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
  let east = crossVec3(worldUp, normal);
  if (Math.hypot(east.x, east.y, east.z) < 0.001) {
    east = { x: 1, y: 0, z: 0 };
  } else {
    east = normalizeVec3(east);
  }
  const north = normalizeVec3(crossVec3(normal, east));
  return { east, north };
}

/**
 * Exact camera-space horizontal pan so that when the right-side drawer (~32% width) is open,
 * the focused building or globe lands dead-center in the unobstructed left viewport (~34% from left edge)
 * — NEVER hidden behind the right panel and NEVER clipped off the left screen edge!
 */
function applyDrawerSafePan(
  basePosition: Vec3,
  baseTarget: Vec3,
  fovDeg: number,
  drawerOpen: boolean,
  aspect: number,
  panRatio = 0.28,
): { position: Vec3; target: Vec3 } {
  if (!drawerOpen) {
    return { position: basePosition, target: baseTarget };
  }
  const forward = normalizeVec3(subVec3(baseTarget, basePosition));
  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
  let camRight = crossVec3(forward, worldUp);
  if (Math.hypot(camRight.x, camRight.y, camRight.z) < 0.001) {
    camRight = { x: 1, y: 0, z: 0 };
  } else {
    camRight = normalizeVec3(camRight);
  }
  const distVec = subVec3(basePosition, baseTarget);
  const dist = Math.hypot(distVec.x, distVec.y, distVec.z);
  const halfH = dist * Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
  const halfW = halfH * Math.max(1.0, aspect);
  const worldShift = halfW * panRatio;
  const offset = scaleVec3(camRight, worldShift);

  return {
    position: addVec3(basePosition, offset),
    target: addVec3(baseTarget, offset),
  };
}

/**
 * Compute camera position & look-at target on the 3D globe for overview or zoomed station inspection.
 */
export function getGlobeCameraPose(
  mode: CameraMode,
  anchors: ActiveGeoAnchors,
  drawerOpen: boolean,
  aspect = 1.6,
): { position: Vec3; target: Vec3; fov: number } {
  if (mode === 'overview') {
    const fov = 39;
    const pacificDir = normalizeVec3(latLonToVec3(27, 173, 1));
    const pacificBasis = computeLocalBasis(pacificDir);
    const basePos = addVec3(scaleVec3(pacificDir, 33.2), scaleVec3(pacificBasis.north, -0.4));
    const baseTarget = scaleVec3(pacificDir, 0.5);
    const framed = applyDrawerSafePan(basePos, baseTarget, fov, drawerOpen, aspect, 0.24);
    return { ...framed, fov };
  }

  if (mode === 'rulesets') {
    const fov = 40;
    const dir = normalizeVec3(latLonToVec3(30, 168, 1));
    const basis = computeLocalBasis(dir);
    const basePos = addVec3(scaleVec3(dir, 30.8), scaleVec3(basis.north, -1.0));
    const baseTarget = scaleVec3(dir, 1.5);
    const framed = applyDrawerSafePan(basePos, baseTarget, fov, drawerOpen, aspect, 0.26);
    return { ...framed, fov };
  }

  // Balanced 3/4 architectural close-up on Home (apps), Tyty Server (tyty), or GCP Skyscraper (gcp)
  const fov = 36;
  const focusGeo =
    mode === 'apps' ? anchors.home : mode === 'tyty' ? anchors.tyty : anchors.gcp;
  const normal = normalizeVec3(latLonToVec3(focusGeo.lat, focusGeo.lon, 1));
  const { east, north } = computeLocalBasis(normal);

  const midHeight = mode === 'gcp' ? 0.85 : 0.42;
  const baseTarget = scaleVec3(normal, GLOBE_RADIUS + midHeight);

  // Generous 3/4 orbital distance so the building, local horizon, and connecting flight arc frame comfortably
  const normalLift = mode === 'gcp' ? 5.6 : 4.8;
  const southPull = mode === 'gcp' ? -7.4 : -6.4;
  const sidePull = mode === 'gcp' ? 2.8 : -2.4;

  const basePos = addVec3(
    baseTarget,
    addVec3(
      scaleVec3(normal, normalLift),
      addVec3(scaleVec3(north, southPull), scaleVec3(east, sidePull)),
    ),
  );

  const framed = applyDrawerSafePan(basePos, baseTarget, fov, drawerOpen, aspect, 0.28);
  return { ...framed, fov };
}

export function sectionToCameraMode(section: NavSection): CameraMode {
  if (section === 'apps') return 'apps';
  if (section === 'proxy' || section === 'exits') return 'tyty';
  if (section === 'gcp') return 'gcp';
  if (section === 'rulesets') return 'rulesets';
  return 'overview';
}

export function dampScalar(current: number, target: number, lambda: number, dt: number): number {
  if (dt <= 0) return current;
  const t = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * t;
}

export function createInitialRigState(
  mode: CameraMode,
  anchors: ActiveGeoAnchors,
  drawerOpen = false,
  aspect = 1.6,
): CameraRigState {
  const pose = getGlobeCameraPose(mode, anchors, drawerOpen, aspect);
  return {
    position: { ...pose.position },
    target: { ...pose.target },
    fov: pose.fov,
    fovKick: 0,
    trauma: 0,
  };
}

export function stepGlobeCameraRig(
  state: CameraRigState,
  mode: CameraMode,
  anchors: ActiveGeoAnchors,
  drawerOpen: boolean,
  dtRaw: number,
  aspect = 1.6,
  lambda = 5.4,
): CameraRigState {
  const dt = Math.min(Math.max(dtRaw, 0), 0.1);
  const desired = getGlobeCameraPose(mode, anchors, drawerOpen, aspect);
  const nextFovKick = dampScalar(state.fovKick, 0, 5.2, dt);
  const nextTrauma = Math.max(0, state.trauma - dt * 1.6);

  return {
    position: {
      x: dampScalar(state.position.x, desired.position.x, lambda, dt),
      y: dampScalar(state.position.y, desired.position.y, lambda, dt),
      z: dampScalar(state.position.z, desired.position.z, lambda, dt),
    },
    target: {
      x: dampScalar(state.target.x, desired.target.x, lambda, dt),
      y: dampScalar(state.target.y, desired.target.y, lambda, dt),
      z: dampScalar(state.target.z, desired.target.z, lambda, dt),
    },
    fov: dampScalar(state.fov, desired.fov + nextFovKick, 6.0, dt),
    fovKick: nextFovKick,
    trauma: nextTrauma,
  };
}

export function computeCameraShakeOffset(trauma: number, elapsedSec: number): Vec3 {
  const shake = trauma * trauma;
  if (shake < 0.0005) return { x: 0, y: 0, z: 0 };
  return {
    x: Math.sin(elapsedSec * 31.7) * shake * 0.16,
    y: Math.cos(elapsedSec * 27.3) * shake * 0.12,
    z: Math.sin(elapsedSec * 19.1) * shake * 0.1,
  };
}
