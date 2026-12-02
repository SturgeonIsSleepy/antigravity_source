import type { ConnectionStatus, NavSection, OutboundKind, RoutePolicy } from '../types/proxy';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type CameraMode = NavSection | 'cinematic';

export interface CameraShot {
  id: CameraMode;
  code: string;
  label: string;
  subtitle: string;
  position: Vec3;
  target: Vec3;
  fov: number;
  /** Horizontal camera-local offset applied when the right-side console drawer is open so the hero stays visible in the left viewport. */
  drawerTargetShiftX: number;
}

export type SceneEventKind =
  | 'connect_ignition'
  | 'disconnect_cool'
  | 'probe_sweep'
  | 'firewall_sync'
  | 'ip_rotate'
  | 'route_preview';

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
  orbitAngle: number;
}

export interface SceneDirectives {
  activeBranches: {
    entryToCore: boolean;
    coreToTyty: boolean;
    tytyToGcp: boolean;
    coreToDirect: boolean;
  };
  packetSpeedMultiplier: number;
  stationEnergy: {
    gateway: number;
    core: number;
    tyty: number;
    gcp: number;
  };
  shieldAngularSpeed: number;
}

export const STATION_POSITIONS = {
  gateway: { x: -7.2, y: 0, z: 2.0 },
  core: { x: -2.0, y: 0, z: -0.4 },
  tyty: { x: 3.2, y: 0, z: 1.5 },
  gcp: { x: 8.4, y: 0, z: -1.6 },
  directBeacon: { x: -1.6, y: 0, z: 5.8 },
} as const;

export const CAMERA_SHOTS: Record<CameraMode, CameraShot> = {
  overview: {
    id: 'overview',
    code: '01',
    label: '全景战术台',
    subtitle: 'Local TUN → sing-box → Tyty → GCP SSH',
    position: { x: 0.4, y: 9.8, z: 17.8 },
    target: { x: 0.5, y: 1.4, z: 0.2 },
    fov: 42,
    drawerTargetShiftX: 3.4,
  },
  exits: {
    id: 'exits',
    code: '02',
    label: 'Tyty 中继塔',
    subtitle: '独立 Mihomo 上游 · IPPure 出口探测',
    position: { x: 4.8, y: 5.8, z: 9.4 },
    target: { x: 3.2, y: 2.1, z: 1.1 },
    fov: 40,
    drawerTargetShiftX: 2.3,
  },
  rulesets: {
    id: 'rulesets',
    code: '03',
    label: 'sing-box 路由核心',
    subtitle: 'v1 规则组分流引擎 · 四路 DNS 隔离',
    position: { x: -5.4, y: 5.8, z: 7.8 },
    target: { x: -2.0, y: 2.2, z: -0.4 },
    fov: 39,
    drawerTargetShiftX: 2.4,
  },
  apps: {
    id: 'apps',
    code: '04',
    label: '本地接入港',
    subtitle: '127.0.0.1:10808 · TUN 进程白名单',
    position: { x: -11.4, y: 4.9, z: 8.8 },
    target: { x: -7.2, y: 1.8, z: 2.0 },
    fov: 38,
    drawerTargetShiftX: 2.2,
  },
  gcp: {
    id: 'gcp',
    code: '05',
    label: 'GCP SSH 护盾堡垒',
    subtitle: 'us-west1-b · 五层防直连护盾与 IP 轮换',
    position: { x: 11.2, y: 5.2, z: 7.4 },
    target: { x: 8.4, y: 2.3, z: -1.6 },
    fov: 38,
    drawerTargetShiftX: 2.9,
  },
  traffic: {
    id: 'traffic',
    code: '06',
    label: '高空流量俯瞰',
    subtitle: '实时数据包流向与出站日志追踪',
    position: { x: 0.6, y: 14.8, z: 10.6 },
    target: { x: 0.6, y: 0.8, z: 0.5 },
    fov: 44,
    drawerTargetShiftX: 3.6,
  },
  cinematic: {
    id: 'cinematic',
    code: '∞',
    label: '电影环绕巡航',
    subtitle: '自由轨道运镜 · 全链路实时动态巡检',
    position: { x: 0.5, y: 8.4, z: 17.2 },
    target: { x: 0.5, y: 1.6, z: 0.2 },
    fov: 42,
    drawerTargetShiftX: 2.8,
  },
};

export function dampScalar(current: number, target: number, lambda: number, dt: number): number {
  if (dt <= 0) return current;
  const t = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * t;
}

export function createInitialRigState(mode: CameraMode = 'overview'): CameraRigState {
  const shot = CAMERA_SHOTS[mode];
  return {
    position: { ...shot.position },
    target: { ...shot.target },
    fov: shot.fov,
    fovKick: 0,
    trauma: 0,
    orbitAngle: 0,
  };
}

export function getDesiredShotPose(
  mode: CameraMode,
  drawerOpen: boolean,
  orbitAngle: number,
): { position: Vec3; target: Vec3; fov: number } {
  const shot = CAMERA_SHOTS[mode];
  const shiftX = drawerOpen ? shot.drawerTargetShiftX : 0;

  if (mode === 'cinematic') {
    const radius = 17.6;
    const centerX = 0.6 + shiftX * 0.45;
    const centerZ = 0.2;
    const elevation = 7.6 + Math.sin(orbitAngle * 1.5) * 1.4;
    return {
      position: {
        x: centerX + Math.sin(orbitAngle) * radius,
        y: elevation,
        z: centerZ + Math.cos(orbitAngle) * radius,
      },
      target: {
        x: centerX,
        y: 1.65,
        z: centerZ,
      },
      fov: shot.fov,
    };
  }

  return {
    position: {
      x: shot.position.x + shiftX * 0.72,
      y: shot.position.y,
      z: shot.position.z,
    },
    target: {
      x: shot.target.x + shiftX,
      y: shot.target.y,
      z: shot.target.z,
    },
    fov: shot.fov,
  };
}

export function stepCameraRig(
  state: CameraRigState,
  mode: CameraMode,
  drawerOpen: boolean,
  dtRaw: number,
  lambda = 5.6,
): CameraRigState {
  const dt = Math.min(Math.max(dtRaw, 0), 0.1);
  const nextOrbitAngle = mode === 'cinematic' ? state.orbitAngle + dt * 0.22 : state.orbitAngle;
  const desired = getDesiredShotPose(mode, drawerOpen, nextOrbitAngle);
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
    orbitAngle: nextOrbitAngle,
  };
}

export function computeCameraShakeOffset(trauma: number, elapsedSec: number): Vec3 {
  const shake = trauma * trauma;
  if (shake < 0.0005) return { x: 0, y: 0, z: 0 };
  return {
    x: Math.sin(elapsedSec * 31.7) * shake * 0.22,
    y: Math.cos(elapsedSec * 27.3) * shake * 0.18,
    z: Math.sin(elapsedSec * 19.1) * shake * 0.12,
  };
}

export function computeSceneDirectives(
  connectionStatus: ConnectionStatus,
  routePolicy: RoutePolicy,
  usesGcp: boolean,
  gcpGuardValid: boolean,
  nodeLatencyMs: number,
): SceneDirectives {
  const isLive = connectionStatus === 'connected';
  const isBooting = connectionStatus === 'connecting';
  const energyFactor = isLive ? 1.0 : isBooting ? 0.65 : 0.22;

  const coreToTyty = routePolicy !== 'direct';
  const tytyToGcp = usesGcp && routePolicy !== 'direct' && routePolicy !== 'tyty';
  const coreToDirect = routePolicy === 'direct' || routePolicy === 'split';

  const latencyNorm = Math.max(0.55, Math.min(1.6, 85 / Math.max(30, nodeLatencyMs || 65)));
  const packetSpeedMultiplier = isLive ? 1.0 * latencyNorm : isBooting ? 0.55 : 0.18;

  return {
    activeBranches: {
      entryToCore: true,
      coreToTyty,
      tytyToGcp,
      coreToDirect,
    },
    packetSpeedMultiplier,
    stationEnergy: {
      gateway: energyFactor,
      core: energyFactor,
      tyty: coreToTyty ? energyFactor : 0.14,
      gcp: tytyToGcp ? (gcpGuardValid ? energyFactor : 0.4) : 0.18,
    },
    shieldAngularSpeed: isLive && tytyToGcp ? 0.62 : 0.18,
  };
}
