import type {
  GcpQuota,
  GcpRotationState,
  IpPureInfo,
  ProxySettings,
  RuntimeLogEntry,
  TrafficLogEntry,
  TytyNode,
  TytyQuota,
} from '../types/proxy';
import { GIB, classifyIpPure } from './rulesetEngine';

export const DEFAULT_GCP_IP = '34.168.42.19';
export const ROTATION_CANDIDATE_IPS = [
  '34.168.91.104',
  '34.168.14.218',
  '34.168.73.52',
  '34.168.119.67',
];

export const DEMO_TYTY_NODES: TytyNode[] = [
  {
    id: 'us-lax-01',
    name: 'A-美国 01 · 洛杉矶',
    region: 'US-West',
    server: 'lax01.tyty-edge.internal',
    port: 443,
    protocol: 'trojan',
    latencyMs: 142,
    exitIp: '154.21.88.142',
    exitCountry: 'United States',
    exitCity: 'Los Angeles',
    exitAsn: 'AS398493',
    exitOrg: 'Zenlayer Inc',
    isResidential: false,
    isBroadcast: false,
    fraudScore: 28,
  },
  {
    id: 'us-sjc-02',
    name: 'A-美国 02 · 圣何塞',
    region: 'US-West',
    server: 'sjc02.tyty-edge.internal',
    port: 443,
    protocol: 'trojan',
    latencyMs: 148,
    exitIp: '104.224.162.77',
    exitCountry: 'United States',
    exitCity: 'San Jose',
    exitAsn: 'AS25820',
    exitOrg: 'IT7 Networks Inc',
    isResidential: false,
    isBroadcast: true,
    fraudScore: 46,
  },
  {
    id: 'sg-01',
    name: 'B-新加坡 01 · 狮城专线',
    region: 'SG',
    server: 'sg01.tyty-edge.internal',
    port: 443,
    protocol: 'trojan',
    latencyMs: 68,
    exitIp: '103.149.248.91',
    exitCountry: 'Singapore',
    exitCity: 'Singapore',
    exitAsn: 'AS139341',
    exitOrg: 'ACE-SG',
    isResidential: false,
    isBroadcast: false,
    fraudScore: 34,
  },
  {
    id: 'jp-tyo-01',
    name: 'B-日本 01 · 东京低延迟',
    region: 'JP',
    server: 'tyo01.tyty-edge.internal',
    port: 443,
    protocol: 'trojan',
    latencyMs: 74,
    exitIp: '45.14.106.203',
    exitCountry: 'Japan',
    exitCity: 'Tokyo',
    exitAsn: 'AS212238',
    exitOrg: 'Datacamp Limited',
    isResidential: false,
    isBroadcast: true,
    fraudScore: 52,
  },
  {
    id: 'hk-01',
    name: 'C-香港 01 · BGP 直连',
    region: 'HK',
    server: 'hk01.tyty-edge.internal',
    port: 443,
    protocol: 'trojan',
    latencyMs: 41,
    exitIp: '198.44.185.64',
    exitCountry: 'Hong Kong',
    exitCity: 'Hong Kong',
    exitAsn: 'AS46562',
    exitOrg: 'Total Server Solutions',
    isResidential: false,
    isBroadcast: false,
    fraudScore: 63,
  },
];

export const DEFAULT_SETTINGS: ProxySettings = {
  access_mode: 'global',
  route_policy: 'split',
  selected_node: DEMO_TYTY_NODES[0].name,
  auto_sync_gcp: true,
  app_processes: ['chrome.exe', 'msedge.exe', 'codex.exe', 'Antigravity.exe', 'pwsh.exe'],
  probe_domains: ['chatgpt.com', 'claude.ai', 'google.com', 'youtube.com', 'github.com', 'baidu.com'],
};

export const DEMO_TYTY_QUOTA: TytyQuota = {
  u: Math.round(14.8 * GIB),
  d: Math.round(81.6 * GIB),
  used: Math.round(96.4 * GIB),
  total: 300 * GIB,
  left: Math.round(203.6 * GIB),
  expires: Math.floor(new Date('2027-03-18T16:00:00Z').getTime() / 1000),
  updated: Math.floor(Date.now() / 1000) - 180,
};

export const DEMO_GCP_QUOTA: GcpQuota = {
  used: Math.round(64.28 * GIB),
  remaining: Math.round((170 - 64.28) * GIB),
  tip: Math.round((150 - 64.28) * GIB),
  level: 0,
  month: '2026-11',
  updated: Math.floor(Date.now() / 1000) - 120,
};

export const LOCAL_DIRECT_EXIT: IpPureInfo = classifyIpPure({
  ip: '112.64.193.58',
  country: 'China',
  countryCode: 'CN',
  city: 'Shanghai',
  asn: 'AS17621',
  asOrganization: 'China Unicom Shanghai',
  isResidential: true,
  isBroadcast: false,
  fraudScore: 12,
  source: 'IPPure',
});

export function buildGcpExitInfo(gcpIp: string): IpPureInfo {
  return classifyIpPure({
    ip: gcpIp,
    country: 'United States',
    countryCode: 'US',
    city: 'The Dalles, OR',
    asn: 'AS396982',
    asOrganization: 'Google LLC',
    isResidential: false,
    isBroadcast: false,
    fraudScore: 14,
    source: 'IPPure',
  });
}

export function buildTytyExitInfo(node: TytyNode): IpPureInfo {
  return classifyIpPure({
    ip: node.exitIp,
    country: node.exitCountry,
    countryCode: node.region.slice(0, 2),
    city: node.exitCity,
    asn: node.exitAsn,
    asOrganization: node.exitOrg,
    isResidential: node.isResidential,
    isBroadcast: node.isBroadcast,
    fraudScore: node.fraudScore,
    source: 'IPPure',
  });
}

export const RUNNING_WINDOWS_PROCESSES: string[] = [
  'Antigravity.exe',
  'Code.exe',
  'Discord.exe',
  'Telegram.exe',
  'WindowsTerminal.exe',
  'chrome.exe',
  'codex.exe',
  'curl.exe',
  'firefox.exe',
  'git.exe',
  'msedge.exe',
  'node.exe',
  'obsidian.exe',
  'pwsh.exe',
  'python.exe',
  'slack.exe',
  'ssh.exe',
];

export const INITIAL_ROTATION_STATE: GcpRotationState = {
  instance: 'gcp-proxy-vm',
  zone: 'us-west1-b',
  vpc: 'proxy-standard-vpc',
  machineType: 'e2-micro',
  networkTier: 'STANDARD',
  phase: 'idle',
  previousIp: DEFAULT_GCP_IP,
  newIp: null,
  verifiedAt: null,
  message: '尚未执行预检。仅支持单网卡 nic0、Standard Tier 的专用 e2-micro 代理机。',
};

export function createInitialRuntimeLogs(): RuntimeLogEntry[] {
  const now = new Date();
  const fmt = (offsetSec: number) => {
    const d = new Date(now.getTime() - offsetSec * 1000);
    return d.toTimeString().slice(0, 8);
  };
  return [
    {
      id: 'rt-1',
      timestamp: fmt(42),
      level: 'info',
      message: '已加载规则组「示例智能分流规则组」（3 个分组，22 条规则，默认出站：仅 Tyty）。',
    },
    {
      id: 'rt-2',
      timestamp: fmt(38),
      level: 'success',
      message: `防直连 GCP 保护已启用：已锁定端点 ${DEFAULT_GCP_IP}/32 并通过规则组直连校验。`,
    },
    {
      id: 'rt-3',
      timestamp: fmt(35),
      level: 'info',
      message: '已载入加密 Tyty 会话（5 个可用 Trojan 节点，首选 A-美国 01 · 洛杉矶）。',
    },
  ];
}

export function createInitialTrafficLogs(gcpIp: string): TrafficLogEntry[] {
  const now = Date.now();
  const iso = (secAgo: number) => new Date(now - secAgo * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const rows: Array<Omit<TrafficLogEntry, 'id' | 'raw'>> = [
    {
      timestamp: iso(115),
      category: 'dns',
      outboundTag: 'dns-gcp',
      target: 'chatgpt.com',
      detail: 'dns: exchange chatgpt.com IN A via dns-gcp (1.1.1.1 DoH) -> 104.18.32.47',
    },
    {
      timestamp: iso(114),
      category: 'router',
      outboundTag: 'gcp',
      target: 'chatgpt.com:443',
      process: 'chrome.exe',
      detail: 'router: match[3] domain_suffix=chatgpt.com => outbound/ssh[gcp]',
    },
    {
      timestamp: iso(108),
      category: 'outbound',
      outboundTag: 'gcp',
      target: 'api.anthropic.com:443',
      process: 'codex.exe',
      detail: 'outbound/ssh[gcp]: outbound connection to api.anthropic.com:443 via detour[tyty]',
    },
    {
      timestamp: iso(94),
      category: 'dns',
      outboundTag: 'dns-remote',
      target: 'github.com',
      detail: 'dns: exchange github.com IN A via dns-remote -> 140.82.113.4',
    },
    {
      timestamp: iso(93),
      category: 'outbound',
      outboundTag: 'tyty',
      target: 'github.com:443',
      process: 'git.exe',
      detail: 'outbound/socks[tyty]: outbound connection to github.com:443',
    },
    {
      timestamp: iso(81),
      category: 'reject',
      outboundTag: 'reject',
      target: 'play.googleapis.com:443',
      process: 'chrome.exe',
      detail: 'router: match[0] domain_suffix=play.googleapis.com => rejected',
    },
    {
      timestamp: iso(64),
      category: 'outbound',
      outboundTag: 'direct',
      target: 'www.bilibili.com:443',
      process: 'msedge.exe',
      detail: 'outbound/direct[direct]: resolved via dns-direct, verified != ' + gcpIp + ' => direct',
    },
    {
      timestamp: iso(42),
      category: 'inbound',
      outboundTag: 'local',
      target: 'aistudio.google.com:443',
      process: 'Antigravity.exe',
      detail: 'inbound/mixed[local]: accepted connection to aistudio.google.com:443',
    },
    {
      timestamp: iso(41),
      category: 'outbound',
      outboundTag: 'gcp',
      target: 'aistudio.google.com:443',
      process: 'Antigravity.exe',
      detail: 'outbound/ssh[gcp]: outbound connection to aistudio.google.com:443 (UDP dropped)',
    },
  ];
  return rows.map((r, i) => ({
    ...r,
    id: `tr-${i + 1}`,
    raw: `${r.timestamp} ${r.detail}`,
  }));
}
