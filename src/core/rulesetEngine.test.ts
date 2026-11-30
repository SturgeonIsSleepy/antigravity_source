import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXAMPLE_RULESET_YAML,
  classifyIpPure,
  evaluateSecurityLayers,
  exportRulesetYaml,
  normalizeDomain,
  normalizeTarget,
  parseRulesetText,
  previewRoute,
  summarizeRuleset,
  usesGcpOutbound,
} from './rulesetEngine';
import type { ProxySettings } from '../types/proxy';

const DEFAULT_SETTINGS: ProxySettings = {
  access_mode: 'global',
  route_policy: 'split',
  selected_node: 'A-美国 01 · 洛杉矶',
  auto_sync_gcp: true,
  app_processes: ['chrome.exe', 'msedge.exe', 'codex.exe'],
  probe_domains: ['chatgpt.com', 'claude.ai', 'google.com'],
};

test('parses example-ruleset.yaml and summarizes rule counts accurately', () => {
  const ruleset = parseRulesetText(EXAMPLE_RULESET_YAML, 'example-ruleset.yaml', '34.168.42.19');
  assert.equal(ruleset.version, 1);
  assert.equal(ruleset.name, '示例智能分流规则组');
  assert.equal(ruleset.default_outbound, 'tyty');
  assert.equal(ruleset.groups.length, 3);

  const summary = summarizeRuleset(ruleset);
  assert.equal(summary.counts.chain, 11);
  assert.equal(summary.counts.direct, 8);
  assert.equal(summary.counts.tyty, 3);
  assert.equal(summary.counts.reject, 0);
  assert.equal(summary.total_rules, 22);
  assert.equal(usesGcpOutbound('split', ruleset), true);
});

test('exportRulesetYaml produces valid v1 YAML that round-trips cleanly', () => {
  const original = parseRulesetText(EXAMPLE_RULESET_YAML, 'example-ruleset.yaml', '34.168.42.19');
  const exported = exportRulesetYaml(original);
  assert.match(exported, /DOMAIN-SUFFIX,openai\.com/);
  assert.match(exported, /IP-CIDR6,fc00::\/7/);
  const reparsed = parseRulesetText(exported, 'exported.yaml', '34.168.42.19');
  assert.equal(reparsed.groups.length, original.groups.length);
  assert.equal(reparsed.groups[0].rules.length, original.groups[0].rules.length);
});

test('blocks direct rules covering GCP IPv4 or 0.0.0.0/0', () => {
  const gcpIp = '34.168.42.19';
  assert.throws(
    () =>
      parseRulesetText(
        JSON.stringify({
          version: 1,
          name: '非法直连 GCP',
          groups: [{ name: '直连', outbound: 'direct', rules: ['IP-CIDR,34.168.42.0/24'] }],
        }),
        'bad.json',
        gcpIp,
      ),
    /禁止直连/,
  );

  assert.throws(
    () =>
      parseRulesetText(
        JSON.stringify({
          version: 1,
          name: '全网直连',
          groups: [{ name: '直连', outbound: 'direct', rules: ['IP-CIDR,0.0.0.0/0'] }],
        }),
        'bad2.json',
        gcpIp,
      ),
    /禁止使用全地址直连规则/,
  );
});

test('previewRoute respects system security, anti-direct-GCP, Per-App whitelist, and ruleset order', () => {
  const gcpIp = '34.168.42.19';
  const ruleset = parseRulesetText(EXAMPLE_RULESET_YAML, 'example-ruleset.yaml', gcpIp);

  // 1. System block play.googleapis.com
  const blocked = previewRoute({
    domain: 'https://sub.play.googleapis.com/log',
    settings: DEFAULT_SETTINGS,
    ruleset,
    gcpIp,
  });
  assert.equal(blocked.outbound, 'reject');
  assert.equal(blocked.group, '系统安全规则');

  // 2. Anti-direct-GCP IPv4 guard
  const gcpGuard = previewRoute({
    domain: gcpIp,
    settings: DEFAULT_SETTINGS,
    ruleset,
    gcpIp,
  });
  assert.equal(gcpGuard.outbound, 'reject');
  assert.equal(gcpGuard.route, '拦截（防直连 GCP）');

  // 3. Chain match
  const ai = previewRoute({
    domain: 'https://api.chatgpt.com/v1/chat',
    settings: DEFAULT_SETTINGS,
    ruleset,
    gcpIp,
  });
  assert.equal(ai.outbound, 'chain');
  assert.equal(ai.dns, 'dns-gcp');

  // 4. Per-App mode non-whitelisted process falls back to direct
  const perAppDirect = previewRoute({
    domain: 'chatgpt.com',
    process: 'notepad.exe',
    settings: { ...DEFAULT_SETTINGS, access_mode: 'per_app' },
    ruleset,
    gcpIp,
  });
  assert.equal(perAppDirect.outbound, 'direct');
  assert.equal(perAppDirect.group, '应用白名单');

  // 5. Per-App mode whitelisted process follows ruleset
  const perAppAllowed = previewRoute({
    domain: 'chatgpt.com',
    process: 'CHROME.EXE',
    settings: { ...DEFAULT_SETTINGS, access_mode: 'per_app' },
    ruleset,
    gcpIp,
  });
  assert.equal(perAppAllowed.outbound, 'chain');

  // 6. Fallback default_outbound
  const fallback = previewRoute({
    domain: 'example.org',
    settings: DEFAULT_SETTINGS,
    ruleset,
    gcpIp,
  });
  assert.equal(fallback.outbound, 'tyty');
  assert.equal(fallback.group, '默认兜底');
});

test('classifyIpPure classifies residential/datacenter and fraud scores accurately', () => {
  const clean = classifyIpPure({
    ip: '34.168.42.19',
    country: 'United States',
    city: 'The Dalles',
    asn: 'AS396982',
    asOrganization: 'Google LLC',
    isResidential: false,
    isBroadcast: false,
    fraudScore: 14,
  });
  assert.equal(clean.ip_type, '机房 · 原生');
  assert.equal(clean.purity_level, '极佳');
  assert.equal(clean.purity_text, '极佳 / 14');

  const risky = classifyIpPure({
    ip: '45.89.112.44',
    isResidential: true,
    isBroadcast: true,
    fraudScore: 82,
  });
  assert.equal(risky.ip_type, '住宅 · 广播');
  assert.equal(risky.purity_level, '高风险');
});

test('normalizeDomain and normalizeTarget sanitize URLs, wildcards, and IPv4-mapped IPv6', () => {
  assert.equal(normalizeDomain('*.OpenAI.COM'), 'openai.com');
  assert.equal(normalizeTarget('https://Claude.AI/new'), 'claude.ai');
  assert.equal(normalizeTarget('::ffff:34.168.42.19'), '34.168.42.19');
});

test('evaluateSecurityLayers reports all 5 anti-direct-GCP layers accurately', () => {
  const layers = evaluateSecurityLayers({
    gcpIp: '34.168.42.19',
    gcpGuardValid: true,
    connected: true,
    usesGcp: true,
    firewallSynced: true,
    firewallCidr: '154.21.88.142/32',
    nodeServer: 'us-lax-01.tyty.edge',
  });
  assert.equal(layers.length, 5);
  assert.ok(layers.every((l) => l.status === 'active'));
});
