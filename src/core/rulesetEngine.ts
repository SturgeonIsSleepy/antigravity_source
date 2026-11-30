import yaml from 'js-yaml';
import type {
  DefaultOutbound,
  IpPureInfo,
  OutboundKind,
  ProxySettings,
  RouteMatch,
  RoutePolicy,
  RuleGroup,
  RuleItem,
  Ruleset,
  RulesetSummary,
  RuleType,
  SecurityLayerStatus,
} from '../types/proxy';

export const SCHEMA_VERSION = 1 as const;
export const MAX_GROUPS = 64;
export const MAX_RULES = 5000;
export const MAX_BYTES = 2 * 1024 * 1024;
export const BLOCKED_DOMAINS = ['play.googleapis.com'] as const;
export const GCP_WARN_GIB = 150;
export const GCP_STOP_GIB = 170;
export const GIB = 1024 ** 3;

export const ALLOWED_OUTBOUNDS: readonly OutboundKind[] = ['chain', 'tyty', 'direct', 'reject'];
export const ALLOWED_DEFAULTS: readonly DefaultOutbound[] = ['tyty', 'chain', 'direct'];
export const RULE_TYPES: readonly RuleType[] = ['domain', 'domain_suffix', 'domain_keyword', 'ip_cidr'];

export const ROUTE_LABELS: Record<OutboundKind, string> = {
  chain: 'Tyty → GCP',
  tyty: '仅 Tyty',
  direct: '本机直连',
  reject: '拦截',
};

export const DNS_OUTBOUND: Record<OutboundKind, RouteMatch['dns']> = {
  chain: 'dns-gcp',
  tyty: 'dns-remote',
  direct: 'dns-direct',
  reject: 'reject',
};

const SHORTHAND_MAP: Record<string, RuleType> = {
  domain: 'domain',
  'domain-suffix': 'domain_suffix',
  domain_suffix: 'domain_suffix',
  'domain-keyword': 'domain_keyword',
  domain_keyword: 'domain_keyword',
  'ip-cidr': 'ip_cidr',
  'ip-cidr6': 'ip_cidr',
  ip_cidr: 'ip_cidr',
};

const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const PROCESS_RE = /^[^<>:"/\\|?*\x00-\x1f]+\.exe$/i;
const ROOT_FIELDS = new Set(['version', 'name', 'description', 'default_outbound', 'groups']);
const GROUP_FIELDS = new Set(['name', 'outbound', 'enabled', 'rules']);

export const EXAMPLE_RULESET_YAML = `version: 1
name: 示例智能分流规则组
description: AI 服务走链式代理，国内与局域网直连，其余流量走 Tyty。
default_outbound: tyty

groups:
  - name: 链式代理 · AI 与纯净度敏感服务
    outbound: chain
    rules:
      - "DOMAIN-SUFFIX,openai.com"
      - "DOMAIN-SUFFIX,chatgpt.com"
      - "DOMAIN-SUFFIX,oaistatic.com"
      - "DOMAIN-SUFFIX,oaiusercontent.com"
      - "DOMAIN-SUFFIX,anthropic.com"
      - "DOMAIN-SUFFIX,claude.ai"
      - "DOMAIN-SUFFIX,gemini.google.com"
      - "DOMAIN-SUFFIX,aistudio.google.com"
      - "DOMAIN-SUFFIX,generativelanguage.googleapis.com"
      - "DOMAIN-SUFFIX,labs.google"
      - "DOMAIN-SUFFIX,ippure.com"

  - name: 本机直连 · 局域网与国内常用站点
    outbound: direct
    rules:
      - "IP-CIDR,10.0.0.0/8"
      - "IP-CIDR,172.16.0.0/12"
      - "IP-CIDR,192.168.0.0/16"
      - "IP-CIDR6,fc00::/7"
      - "DOMAIN-SUFFIX,cn"
      - "DOMAIN-SUFFIX,baidu.com"
      - "DOMAIN-SUFFIX,qq.com"
      - "DOMAIN-SUFFIX,bilibili.com"

  - name: 仅 Tyty · 常规海外服务
    outbound: tyty
    rules:
      - "DOMAIN-SUFFIX,youtube.com"
      - "DOMAIN-SUFFIX,googlevideo.com"
      - "DOMAIN-SUFFIX,github.com"
`;

export function parseIpv4ToInt(ip: string): number | null {
  const trimmed = ip.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    value = (value << 8) | octet;
  }
  return value >>> 0;
}

export function intToIpv4(value: number): string {
  return [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ].join('.');
}

export function isValidIpv4(ip: string): boolean {
  return parseIpv4ToInt(ip) !== null;
}

function parseIpv6ToBigInt(raw: string): bigint | null {
  let addr = raw.trim().toLowerCase();
  if (addr.startsWith('[') && addr.endsWith(']')) {
    addr = addr.slice(1, -1);
  }
  if (!addr.includes(':')) return null;

  // Handle IPv4-mapped suffix e.g. ::ffff:203.0.113.10
  const lastColon = addr.lastIndexOf(':');
  const tail = addr.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIpv4ToInt(tail);
    if (v4 === null) return null;
    const hi = ((v4 >>> 16) & 0xffff).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const doubleColonParts = addr.split('::');
  if (doubleColonParts.length > 2) return null;

  const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const right = doubleColonParts.length === 2 && doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (doubleColonParts.length === 1 && missing !== 0) return null;
  if (doubleColonParts.length === 2 && missing < 1) return null;

  const groups = [
    ...left,
    ...Array.from({ length: Math.max(0, missing) }, () => '0'),
    ...right,
  ];
  if (groups.length !== 8) return null;

  let result = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    result = (result << 16n) | BigInt(parseInt(g, 16));
  }
  return result;
}

function formatIpv6(value: bigint): string {
  const groups: number[] = [];
  for (let i = 7; i >= 0; i--) {
    groups.push(Number((value >> BigInt(i * 16)) & 0xffffn));
  }
  // Compress longest run of zeroes (>= 2)
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  for (let i = 0; i < 8; i++) {
    if (groups[i] === 0) {
      if (curStart === -1) curStart = i;
      curLen++;
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }
  if (bestLen < 2) {
    return groups.map((g) => g.toString(16)).join(':');
  }
  const head = groups.slice(0, bestStart).map((g) => g.toString(16)).join(':');
  const tail = groups.slice(bestStart + bestLen).map((g) => g.toString(16)).join(':');
  return `${head}::${tail}`;
}

interface ParsedIp {
  version: 4 | 6;
  value: bigint;
  canonical: string;
}

function parseIp(raw: string): ParsedIp | null {
  const v4 = parseIpv4ToInt(raw);
  if (v4 !== null) {
    return { version: 4, value: BigInt(v4), canonical: intToIpv4(v4) };
  }
  const v6 = parseIpv6ToBigInt(raw);
  if (v6 !== null) {
    // Check IPv4-mapped IPv6 (::ffff:0:0/96)
    if ((v6 >> 32n) === 0xffffn) {
      const mapped = Number(v6 & 0xffffffffn);
      return { version: 4, value: BigInt(mapped), canonical: intToIpv4(mapped) };
    }
    return { version: 6, value: v6, canonical: formatIpv6(v6) };
  }
  return null;
}

interface ParsedCidr {
  version: 4 | 6;
  network: bigint;
  prefix: number;
  canonical: string;
}

export function parseCidr(raw: string): ParsedCidr | null {
  const trimmed = raw.trim();
  const slash = trimmed.lastIndexOf('/');
  if (slash <= 0) return null;
  const addrPart = trimmed.slice(0, slash);
  const prefixPart = trimmed.slice(slash + 1);
  if (!/^\d+$/.test(prefixPart)) return null;
  const prefix = Number(prefixPart);

  const v4 = parseIpv4ToInt(addrPart);
  if (v4 !== null) {
    if (prefix < 0 || prefix > 32) return null;
    const mask = prefix === 0 ? 0n : ((0xffffffffn << BigInt(32 - prefix)) & 0xffffffffn);
    const network = BigInt(v4) & mask;
    return {
      version: 4,
      network,
      prefix,
      canonical: `${intToIpv4(Number(network))}/${prefix}`,
    };
  }

  const v6 = parseIpv6ToBigInt(addrPart);
  if (v6 !== null) {
    if (prefix < 0 || prefix > 128) return null;
    const fullMask = (1n << 128n) - 1n;
    const mask = prefix === 0 ? 0n : ((fullMask << BigInt(128 - prefix)) & fullMask);
    const network = v6 & mask;
    return {
      version: 6,
      network,
      prefix,
      canonical: `${formatIpv6(network)}/${prefix}`,
    };
  }

  return null;
}

export function ipInCidr(ipStr: string, cidrStr: string): boolean {
  const cidr = parseCidr(cidrStr);
  if (!cidr) return false;
  const ip = parseIp(ipStr);
  if (!ip) return false;
  if (cidr.version === 4 && ip.version === 4) {
    const mask = cidr.prefix === 0 ? 0n : ((0xffffffffn << BigInt(32 - cidr.prefix)) & 0xffffffffn);
    return (ip.value & mask) === cidr.network;
  }
  if (cidr.version === 6) {
    const v6Val = ip.version === 6 ? ip.value : (0xffffn << 32n) | ip.value;
    const fullMask = (1n << 128n) - 1n;
    const mask = cidr.prefix === 0 ? 0n : ((fullMask << BigInt(128 - cidr.prefix)) & fullMask);
    return (v6Val & mask) === cidr.network;
  }
  return false;
}

function normalizeHostname(raw: string): string {
  const host = raw.replace(/\.$/, '').toLowerCase();
  if (!host || host.length > 253) return '';
  const labels = host.split('.');
  if (labels.every((label) => LABEL_RE.test(label))) {
    return host;
  }
  return '';
}

export function normalizeDomain(value: string): string {
  const cleaned = value.trim().replace(/^\*\./, '').replace(/^\.+/, '');
  if (!cleaned) return '';
  try {
    const url = new URL(cleaned.includes('://') ? cleaned : `http://${cleaned}`);
    return normalizeHostname(url.hostname);
  } catch {
    return '';
  }
}

export function normalizeTarget(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const directIp = parseIp(trimmed);
  if (directIp) return directIp.canonical;
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`);
    const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
    const parsedHostIp = parseIp(host);
    if (parsedHostIp) return parsedHostIp.canonical;
    return normalizeDomain(trimmed);
  } catch {
    return '';
  }
}

export function isValidProcessName(value: string): boolean {
  return PROCESS_RE.test(value.trim());
}

export function parseProcessList(rawLines: string[]): string[] {
  const seen = new Map<string, string>();
  rawLines.forEach((line, idx) => {
    const parts = line.split(/[,;，；\r\n]+/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (!isValidProcessName(trimmed)) {
        throw new Error(`第 ${idx + 1} 行进程名称格式无效（需以 .exe 结尾）：${trimmed}`);
      }
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) seen.set(key, trimmed);
    }
  });
  return Array.from(seen.values());
}

export function parseProbeDomainList(rawLines: string[]): string[] {
  const seen = new Map<string, string>();
  rawLines.forEach((line, idx) => {
    const parts = line.split(/[,;，；\r\n]+/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const normalized = normalizeTarget(trimmed);
      if (!normalized) {
        throw new Error(`第 ${idx + 1} 行探测域名格式无效：${trimmed}`);
      }
      const key = normalized.toLowerCase();
      if (!seen.has(key)) seen.set(key, normalized);
    }
  });
  return Array.from(seen.values());
}

function assertObjectFields(obj: unknown, allowed: Set<string>, context: string): Record<string, unknown> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error(`${context}必须是对象，且只能包含规范定义的字段`);
  }
  const record = obj as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new Error(`${context}包含未知字段：${key}`);
    }
  }
  return record;
}

function normalizeRule(rawRule: unknown, context: string): RuleItem {
  let kind: RuleType | undefined;
  let rawValue: unknown;

  if (typeof rawRule === 'string') {
    const commaIdx = rawRule.indexOf(',');
    if (commaIdx <= 0) {
      throw new Error(`${context}的规则简写格式无效`);
    }
    const key = rawRule.slice(0, commaIdx).trim().toLowerCase();
    kind = SHORTHAND_MAP[key];
    rawValue = rawRule.slice(commaIdx + 1);
  } else {
    const obj = assertObjectFields(rawRule, new Set(['type', 'value']), context);
    kind = typeof obj.type === 'string' ? (obj.type as RuleType) : undefined;
    rawValue = obj.value;
  }

  if (!kind || !RULE_TYPES.includes(kind)) {
    throw new Error(`${context}的规则类型无效`);
  }
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    throw new Error(`${context}的值必须是非空字符串`);
  }
  const trimmed = rawValue.trim();

  if (kind === 'ip_cidr') {
    const parsed = parseCidr(trimmed);
    if (!parsed) {
      throw new Error(`${context}的 CIDR 无效：${trimmed}`);
    }
    return { type: 'ip_cidr', value: parsed.canonical };
  }

  if (kind === 'domain_keyword') {
    if (/[\s\x00-\x1f\x7f]/.test(trimmed)) {
      throw new Error(`${context}的域名关键词不能包含空白或控制字符`);
    }
    return { type: 'domain_keyword', value: trimmed.toLowerCase() };
  }

  const host = normalizeHostname(trimmed);
  if (!host) {
    throw new Error(`${context}的域名无效：${trimmed}`);
  }
  return { type: kind, value: host };
}

function guardDirectRule(rule: RuleItem, gcpIp: string | null, context: string): void {
  if (rule.type === 'ip_cidr') {
    const cidr = parseCidr(rule.value);
    if (!cidr) return;
    if (cidr.prefix === 0) {
      throw new Error(`${context}禁止使用全地址直连规则，请使用 default_outbound`);
    }
    if (gcpIp && ipInCidr(gcpIp, rule.value)) {
      throw new Error(`${context}包含 GCP 地址（${gcpIp}），禁止直连`);
    }
  } else if ((rule.type === 'domain' || rule.type === 'domain_suffix') && gcpIp) {
    const parsed = parseIp(rule.value);
    if (parsed && parsed.canonical === gcpIp) {
      throw new Error(`${context}包含 GCP 地址（${gcpIp}），禁止直连`);
    }
  }
}

export function validateRuleset(
  data: unknown,
  gcpIp: string | null = null,
  meta: { source?: string; imported_at?: number } = {},
): Ruleset {
  const root = assertObjectFields(data, ROOT_FIELDS, '规则组文件');
  if (root.version !== SCHEMA_VERSION) {
    throw new Error('规则组文件的 version 必须为 1');
  }
  if (typeof root.name !== 'string' || !root.name.trim()) {
    throw new Error('规则组文件名称必须是非空字符串');
  }
  const description = root.description === undefined ? '' : root.description;
  if (typeof description !== 'string') {
    throw new Error('规则组说明必须是字符串');
  }
  const defaultOutbound = (root.default_outbound ?? 'tyty') as DefaultOutbound;
  if (!ALLOWED_DEFAULTS.includes(defaultOutbound)) {
    throw new Error('default_outbound 必须为 tyty、chain 或 direct');
  }
  if (!Array.isArray(root.groups) || root.groups.length > MAX_GROUPS) {
    throw new Error(`groups 必须是列表，最多 ${MAX_GROUPS} 组`);
  }

  const validGcpIp = gcpIp && isValidIpv4(gcpIp) ? gcpIp.trim() : null;
  const groups: RuleGroup[] = [];
  let totalRules = 0;

  root.groups.forEach((rawGroup, gIdx) => {
    const context = `第 ${gIdx + 1} 组`;
    const groupObj = assertObjectFields(rawGroup, GROUP_FIELDS, context);
    if (typeof groupObj.name !== 'string' || !groupObj.name.trim()) {
      throw new Error(`${context}的名称必须是非空字符串`);
    }
    const enabled = groupObj.enabled === undefined ? true : groupObj.enabled;
    const outbound = groupObj.outbound as OutboundKind;
    if (!ALLOWED_OUTBOUNDS.includes(outbound) || typeof enabled !== 'boolean') {
      throw new Error(`${context}的 outbound 或 enabled 无效`);
    }
    if (!Array.isArray(groupObj.rules)) {
      throw new Error(`${context}的 rules 必须是列表`);
    }
    totalRules += groupObj.rules.length;
    if (totalRules > MAX_RULES) {
      throw new Error(`规则组文件最多允许 ${MAX_RULES} 条规则`);
    }

    const dedup = new Map<string, RuleItem>();
    groupObj.rules.forEach((rawRule, rIdx) => {
      const loc = `${context}第 ${rIdx + 1} 条规则`;
      const normalized = normalizeRule(rawRule, loc);
      if (outbound === 'direct' && enabled) {
        guardDirectRule(normalized, validGcpIp, loc);
      }
      const key = `${normalized.type}:${normalized.value}`;
      if (!dedup.has(key)) dedup.set(key, normalized);
    });

    groups.push({
      name: groupObj.name.trim(),
      outbound,
      enabled,
      rules: Array.from(dedup.values()),
    });
  });

  return {
    version: SCHEMA_VERSION,
    name: root.name.trim(),
    description: description.trim(),
    default_outbound: defaultOutbound,
    source: meta.source ?? '',
    imported_at: meta.imported_at ?? Date.now(),
    groups,
  };
}

export function parseRulesetText(
  text: string,
  sourceName = 'ruleset.yaml',
  gcpIp: string | null = null,
): Ruleset {
  const byteSize = new TextEncoder().encode(text).length;
  if (byteSize > MAX_BYTES) {
    throw new Error('规则组文件不能超过 2 MiB');
  }
  const cleanText = text.replace(/^\ufeff/, '');
  let parsed: unknown;
  try {
    if (sourceName.toLowerCase().endsWith('.json')) {
      parsed = JSON.parse(cleanText);
    } else {
      parsed = yaml.load(cleanText);
    }
  } catch {
    throw new Error('无法解析规则组文件，请检查 YAML 或 JSON 格式及重复字段');
  }
  return validateRuleset(parsed, gcpIp, { source: sourceName, imported_at: Date.now() });
}

export function exportRulesetYaml(ruleset: Ruleset): string {
  const payload = {
    version: ruleset.version,
    name: ruleset.name,
    description: ruleset.description,
    default_outbound: ruleset.default_outbound,
    groups: ruleset.groups.map((g) => ({
      name: g.name,
      outbound: g.outbound,
      enabled: g.enabled,
      rules: g.rules.map((r) => {
        const prefix =
          r.type === 'ip_cidr' && r.value.includes(':')
            ? 'IP-CIDR6'
            : r.type.replace('_', '-').toUpperCase();
        return `${prefix},${r.value}`;
      }),
    })),
  };
  return yaml.dump(payload, { indent: 2, lineWidth: 120, noRefs: true });
}

export function summarizeRuleset(ruleset: Ruleset): RulesetSummary {
  const counts: Record<OutboundKind, number> = { chain: 0, tyty: 0, direct: 0, reject: 0 };
  let totalRules = 0;
  let enabledGroups = 0;
  for (const g of ruleset.groups) {
    if (g.enabled) {
      enabledGroups++;
      counts[g.outbound] += g.rules.length;
      totalRules += g.rules.length;
    }
  }
  return {
    name: ruleset.name,
    description: ruleset.description,
    version: ruleset.version,
    source: ruleset.source,
    imported_at: ruleset.imported_at,
    default_outbound: ruleset.default_outbound,
    counts,
    group_count: ruleset.groups.length,
    enabled_group_count: enabledGroups,
    total_rules: totalRules,
  };
}

function ruleMatchesTarget(target: string, isIp: boolean, rule: RuleItem): boolean {
  if (isIp) {
    return rule.type === 'ip_cidr' && ipInCidr(target, rule.value);
  }
  if (rule.type === 'domain') {
    return target === rule.value;
  }
  if (rule.type === 'domain_suffix') {
    return target === rule.value || target.endsWith(`.${rule.value}`);
  }
  if (rule.type === 'domain_keyword') {
    return target.includes(rule.value);
  }
  return false;
}

export function matchSystemRoute(target: string, gcpIp: string | null): RouteMatch | null {
  for (const suffix of BLOCKED_DOMAINS) {
    if (target === suffix || target.endsWith(`.${suffix}`)) {
      return {
        domain: target,
        outbound: 'reject',
        route: ROUTE_LABELS.reject,
        group: '系统安全规则',
        rule: `domain_suffix:${suffix}`,
        dns: 'reject',
      };
    }
  }
  if (gcpIp && target === gcpIp) {
    return {
      domain: target,
      outbound: 'reject',
      route: '拦截（防直连 GCP）',
      group: '防直连 GCP 保护',
      rule: `ip_cidr:${gcpIp}/32`,
      dns: 'reject',
    };
  }
  return null;
}

export function matchDomainRoute(
  rawTarget: string,
  routePolicy: RoutePolicy,
  ruleset: Ruleset,
  gcpIp: string | null,
): RouteMatch {
  const target = normalizeTarget(rawTarget);
  const sys = matchSystemRoute(target, gcpIp);
  if (sys) return sys;

  if (routePolicy !== 'split') {
    const outbound: OutboundKind = routePolicy;
    return {
      domain: target,
      outbound,
      route: ROUTE_LABELS[outbound],
      group: '全局策略',
      rule: `route_policy:${routePolicy}`,
      dns: DNS_OUTBOUND[outbound],
    };
  }

  const parsedIp = parseIp(target);
  const isIp = parsedIp !== null;
  for (const group of ruleset.groups) {
    if (!group.enabled) continue;
    for (const rule of group.rules) {
      if (ruleMatchesTarget(target, isIp, rule)) {
        return {
          domain: target,
          outbound: group.outbound,
          route: ROUTE_LABELS[group.outbound],
          group: group.name,
          rule: `${rule.type}:${rule.value}`,
          dns: DNS_OUTBOUND[group.outbound],
        };
      }
    }
  }

  return {
    domain: target,
    outbound: ruleset.default_outbound,
    route: ROUTE_LABELS[ruleset.default_outbound],
    group: '默认兜底',
    rule: 'default_outbound',
    dns: DNS_OUTBOUND[ruleset.default_outbound],
  };
}

export function previewRoute(params: {
  domain: string;
  process?: string;
  settings: ProxySettings;
  ruleset: Ruleset;
  gcpIp: string | null;
}): RouteMatch {
  const target = normalizeTarget(params.domain);
  if (!target) {
    throw new Error('请输入有效的域名、IP 或 URL');
  }
  const sys = matchSystemRoute(target, params.gcpIp);
  if (sys) return sys;

  const proc = (params.process ?? '').trim();
  if (params.settings.access_mode === 'per_app' && proc) {
    if (!isValidProcessName(proc)) {
      throw new Error('进程名称应以 .exe 结尾');
    }
    const allowed = new Set(params.settings.app_processes.map((p) => p.toLowerCase()));
    if (!allowed.has(proc.toLowerCase())) {
      return {
        domain: target,
        outbound: 'direct',
        route: ROUTE_LABELS.direct,
        group: '应用白名单',
        rule: '未列入白名单',
        dns: 'dns-direct',
      };
    }
  }

  return matchDomainRoute(target, params.settings.route_policy, params.ruleset, params.gcpIp);
}

export function classifyIpPure(raw: {
  ip?: string;
  country?: string;
  countryCode?: string;
  city?: string;
  asn?: string | number;
  asOrganization?: string;
  isResidential?: boolean;
  isBroadcast?: boolean;
  fraudScore?: number;
  source?: 'IPPure' | 'IPify' | '未探测';
  error?: string;
}): IpPureInfo {
  const isResidential = typeof raw.isResidential === 'boolean' ? raw.isResidential : null;
  const isBroadcast = typeof raw.isBroadcast === 'boolean' ? raw.isBroadcast : null;
  let ip_type = '未知';
  if (isResidential !== null && isBroadcast !== null) {
    ip_type = `${isResidential ? '住宅' : '机房'} · ${isBroadcast ? '广播' : '原生'}`;
  }

  let score: number | null = null;
  if (typeof raw.fraudScore === 'number' && Number.isFinite(raw.fraudScore) && raw.fraudScore >= 0 && raw.fraudScore <= 100) {
    score = Math.round(raw.fraudScore * 10) / 10;
  }

  let purity_level: IpPureInfo['purity_level'] = '未知';
  if (score !== null) {
    if (score <= 20) purity_level = '极佳';
    else if (score <= 40) purity_level = '良好';
    else if (score <= 70) purity_level = '一般';
    else purity_level = '高风险';
  }

  return {
    ip: raw.ip ?? '',
    country: raw.country ?? '',
    country_code: raw.countryCode ?? '',
    city: raw.city ?? '',
    asn: raw.asn !== undefined ? String(raw.asn) : '',
    organization: raw.asOrganization ?? '',
    is_residential: isResidential,
    is_broadcast: isBroadcast,
    ip_type,
    fraud_score: score,
    purity_level,
    purity_text: score !== null ? `${purity_level} / ${score}` : purity_level,
    source: raw.source ?? 'IPPure',
    error: raw.error,
  };
}

export function evaluateSecurityLayers(params: {
  gcpIp: string;
  gcpGuardValid: boolean;
  connected: boolean;
  usesGcp: boolean;
  firewallSynced: boolean;
  firewallCidr: string;
  nodeServer: string | null;
}): SecurityLayerStatus[] {
  const ipValid = isValidIpv4(params.gcpIp);
  const nodeIsNotGcp = !params.nodeServer || normalizeTarget(params.nodeServer) !== params.gcpIp;

  return [
    {
      id: 1,
      title: '配置校验（强制 detour: tyty）',
      summary: 'GCP SSH 出站强制经由本机回环 Tyty SOCKS5，拒绝任何直连 SSH 配置。',
      status: ipValid && nodeIsNotGcp ? 'active' : 'warning',
      detail: ipValid ? `目标端点 ${params.gcpIp}:443 · 强制 detour=tyty` : 'GCP IPv4 格式待修正',
    },
    {
      id: 2,
      title: '路由与 DNS 解析后拦截',
      summary: '客户端首条规则拒绝 GCP /32 及 IPv4 映射地址；直连域名先解析再二次校对目的 IP。',
      status: params.gcpGuardValid && ipValid ? 'active' : 'warning',
      detail: params.gcpGuardValid
        ? `已拦截 ${params.gcpIp}/32 与 play.googleapis.com`
        : '规则组校验未通过或地址待修正',
    },
    {
      id: 3,
      title: '防火墙单一 /32 白名单',
      summary: '双源核验 Tyty IPv4 且确认异于本机公网 IP 后，才通过同一回环代理更新 TCP 443 规则。',
      status: params.firewallSynced ? 'active' : 'standby',
      detail: params.firewallSynced
        ? `白名单已锁定 ${params.firewallCidr}`
        : '等待同步验证 Tyty 出口 /32',
    },
    {
      id: 4,
      title: '物理网卡独立上游隔离',
      summary: 'Mihomo 绑定物理网卡仅执行 MATCH,UPSTREAM；GCP 额度查询经回环 SOCKS5 中继。',
      status: params.connected ? 'active' : 'standby',
      detail: params.connected ? 'Mihomo 回环上游运行中 · SSH 仅连 127.0.0.1' : '连接启动时自动拉起独立 Mihomo',
    },
    {
      id: 5,
      title: '运行时出口身份核对',
      summary: '实时比对 Tyty、本机直连与 GCP 出口 IPv4，重合或失配立即断开以防高额直连费用。',
      status: params.connected && params.usesGcp ? 'active' : 'standby',
      detail:
        params.connected && params.usesGcp
          ? `已确认 GCP 出口与 ${params.gcpIp} 一致`
          : '启用链式或含链式规则组分流时实时生效',
    },
  ];
}

export function usesGcpOutbound(policy: RoutePolicy, ruleset: Ruleset): boolean {
  if (policy !== 'split') return policy === 'chain';
  if (ruleset.default_outbound === 'chain') return true;
  return ruleset.groups.some((g) => g.enabled && g.outbound === 'chain');
}
