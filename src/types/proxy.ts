export type AccessMode = 'global' | 'per_app' | 'tun';
export type RoutePolicy = 'split' | 'chain' | 'tyty' | 'direct';
export type OutboundKind = 'chain' | 'tyty' | 'direct' | 'reject';
export type DefaultOutbound = 'tyty' | 'chain' | 'direct';
export type RuleType = 'domain' | 'domain_suffix' | 'domain_keyword' | 'ip_cidr';
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'disconnecting' | 'error';
export type NavSection = 'overview' | 'exits' | 'rulesets' | 'apps' | 'proxy' | 'gcp' | 'traffic';
export type ProxyNodeRole = 'relay' | 'landing';

export interface RuleItem {
  type: RuleType;
  value: string;
}

export interface RuleGroup {
  name: string;
  outbound: OutboundKind;
  enabled: boolean;
  rules: RuleItem[];
}

export interface Ruleset {
  version: 1;
  name: string;
  description: string;
  default_outbound: DefaultOutbound;
  source: string;
  imported_at: number;
  groups: RuleGroup[];
}

export interface RulesetSummary {
  name: string;
  description: string;
  version: 1;
  source: string;
  imported_at: number;
  default_outbound: DefaultOutbound;
  counts: Record<OutboundKind, number>;
  group_count: number;
  enabled_group_count: number;
  total_rules: number;
}

export interface RouteMatch {
  domain: string;
  outbound: OutboundKind;
  route: string;
  group: string;
  rule: string;
  dns: 'dns-gcp' | 'dns-remote' | 'dns-direct' | 'reject';
}

export interface TytyNode {
  id: string;
  provider: string;
  role: ProxyNodeRole;
  name: string;
  region: string;
  server: string;
  port: number;
  protocol: 'trojan' | 'ssh';
  latencyMs: number;
  exitIp: string;
  exitCountry: string;
  exitCity: string;
  exitAsn: string;
  exitOrg: string;
  isResidential: boolean;
  isBroadcast: boolean;
  fraudScore: number;
  zone?: string;
  machineType?: string;
  networkTier?: string;
}

export interface TytyQuota {
  u: number;
  d: number;
  used: number;
  total: number;
  left: number;
  expires: number;
  updated: number;
}

export interface GcpQuota {
  used: number;
  remaining: number;
  tip: number;
  level: number;
  month: string;
  updated: number;
}

export interface IpPureInfo {
  ip: string;
  country: string;
  country_code: string;
  city: string;
  asn: string;
  organization: string;
  is_residential: boolean | null;
  is_broadcast: boolean | null;
  ip_type: string;
  fraud_score: number | null;
  purity_level: '极佳' | '良好' | '一般' | '高风险' | '未知';
  purity_text: string;
  source: 'IPPure' | 'IPify' | '未探测';
  error?: string;
}

export interface DomainExitRow extends IpPureInfo {
  domain: string;
  outbound: OutboundKind;
  route_tag: 'gcp' | 'tyty' | 'direct' | 'reject';
  route_label: string;
  group: string;
  rule: string;
}

export interface ProxySettings {
  access_mode: AccessMode;
  route_policy: RoutePolicy;
  selected_node: string;
  auto_sync_gcp: boolean;
  app_processes: string[];
  probe_domains: string[];
}

export interface RuntimeLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

export interface TrafficLogEntry {
  id: string;
  timestamp: string;
  category: 'inbound' | 'outbound' | 'dns' | 'reject' | 'router';
  outboundTag?: string;
  target: string;
  process?: string;
  detail: string;
  raw: string;
}

export interface FirewallSyncState {
  status: 'idle' | 'syncing' | 'synced' | 'error';
  sourceCidr: string;
  changed: boolean;
  lastSyncedAt: string | null;
  tytyExitIp: string;
  localDirectIp: string;
  firewallName: string;
  networkName: string;
  targetTag: string;
  error?: string;
}

export interface GcpRotationState {
  instance: string;
  zone: string;
  vpc: string;
  machineType: string;
  networkTier: 'STANDARD';
  phase: 'idle' | 'checking' | 'ready' | 'rotating' | 'verified' | 'error';
  previousIp: string;
  newIp: string | null;
  verifiedAt: string | null;
  message: string;
}

export interface SecurityLayerStatus {
  id: number;
  title: string;
  summary: string;
  status: 'active' | 'warning' | 'standby';
  detail: string;
}

export interface GeoPoint {
  lat: number;
  lon: number;
  city: string;
  country: string;
  code: string;
}

export interface RememberedGeoState {
  hasConnectedOnce: boolean;
  firstNodeId: string | null;
  firstNodeName: string | null;
  firstNodeGeo: GeoPoint | null;
  userGeo: GeoPoint;
  gcpGeo: GeoPoint;
  connectedAt: string | null;
}

