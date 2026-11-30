import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Power, Radar } from 'lucide-react';
import type {
  ConnectionStatus,
  DomainExitRow,
  FirewallSyncState,
  GcpQuota,
  GcpRotationState,
  IpPureInfo,
  NavSection,
  ProxySettings,
  Ruleset,
  RuntimeLogEntry,
  TrafficLogEntry,
  TytyNode,
  TytyQuota,
} from './types/proxy';
import {
  EXAMPLE_RULESET_YAML,
  GIB,
  classifyIpPure,
  evaluateSecurityLayers,
  exportRulesetYaml,
  isValidIpv4,
  matchDomainRoute,
  parseRulesetText,
  summarizeRuleset,
  usesGcpOutbound,
  validateRuleset,
} from './core/rulesetEngine';
import {
  DEFAULT_GCP_IP,
  DEFAULT_SETTINGS,
  DEMO_GCP_QUOTA,
  DEMO_TYTY_NODES,
  DEMO_TYTY_QUOTA,
  INITIAL_ROTATION_STATE,
  LOCAL_DIRECT_EXIT,
  ROTATION_CANDIDATE_IPS,
  buildGcpExitInfo,
  buildTytyExitInfo,
  createInitialRuntimeLogs,
  createInitialTrafficLogs,
} from './core/demoData';
import { Sidebar } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { ExitsView } from './components/ExitsView';
import { RulesetsView } from './components/RulesetsView';
import { AppsView } from './components/AppsView';
import { GcpSecurityView } from './components/GcpSecurityView';
import { TrafficView } from './components/TrafficView';
import {
  ImportRulesetModal,
  ProcessPickerModal,
  RulesetSpecModal,
  TytyLoginModal,
} from './components/Modals';

const SECTION_TITLES: Record<NavSection, string> = {
  overview: '总览与连接',
  exits: '出口探测',
  rulesets: '分流规则组',
  apps: '分应用白名单',
  gcp: 'GCP 与安全',
  traffic: '流量日志',
};

const STORAGE_KEY = 'proxy_desktop_state_v1';

interface PersistedState {
  darkMode: boolean;
  settings: ProxySettings;
  gcpIp: string;
  ruleset: Ruleset;
  loggedIn: boolean;
  email: string;
}

function nowTimeStr(): string {
  return new Date().toTimeString().slice(0, 8);
}

function loadInitialState(): PersistedState {
  const defaultRuleset = parseRulesetText(EXAMPLE_RULESET_YAML, 'example-ruleset.yaml', DEFAULT_GCP_IP);
  const fallback: PersistedState = {
    darkMode: true,
    settings: DEFAULT_SETTINGS,
    gcpIp: DEFAULT_GCP_IP,
    ruleset: defaultRuleset,
    loggedIn: true,
    email: 'operator@tyty.cloud',
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const gcpIp = typeof parsed.gcpIp === 'string' && isValidIpv4(parsed.gcpIp) ? parsed.gcpIp : DEFAULT_GCP_IP;
    let ruleset = defaultRuleset;
    if (parsed.ruleset) {
      try {
        ruleset = validateRuleset(
          {
            version: parsed.ruleset.version,
            name: parsed.ruleset.name,
            description: parsed.ruleset.description,
            default_outbound: parsed.ruleset.default_outbound,
            groups: parsed.ruleset.groups,
          },
          gcpIp,
          { source: parsed.ruleset.source, imported_at: parsed.ruleset.imported_at },
        );
      } catch {
        ruleset = defaultRuleset;
      }
    }
    return {
      darkMode: typeof parsed.darkMode === 'boolean' ? parsed.darkMode : true,
      settings: parsed.settings ? { ...DEFAULT_SETTINGS, ...parsed.settings } : DEFAULT_SETTINGS,
      gcpIp,
      ruleset,
      loggedIn: typeof parsed.loggedIn === 'boolean' ? parsed.loggedIn : true,
      email: typeof parsed.email === 'string' ? parsed.email : fallback.email,
    };
  } catch {
    return fallback;
  }
}

export function App() {
  const initial = useMemo(() => loadInitialState(), []);

  const [darkMode, setDarkMode] = useState<boolean>(initial.darkMode);
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<ProxySettings>(initial.settings);
  const [gcpIp, setGcpIp] = useState<string>(initial.gcpIp);
  const [ruleset, setRuleset] = useState<Ruleset>(initial.ruleset);

  const [loggedIn, setLoggedIn] = useState<boolean>(initial.loggedIn);
  const [email, setEmail] = useState<string>(initial.email);
  const [nodes, setNodes] = useState<TytyNode[]>(initial.loggedIn ? DEMO_TYTY_NODES : []);
  const [tytyQuota, setTytyQuota] = useState<TytyQuota | null>(initial.loggedIn ? DEMO_TYTY_QUOTA : null);
  const [gcpQuota, setGcpQuota] = useState<GcpQuota | null>(DEMO_GCP_QUOTA);

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [localPort] = useState<number>(10808);
  const [probingExits, setProbingExits] = useState(false);
  const [refreshingQuotas, setRefreshingQuotas] = useState(false);
  const [lastProbeTime, setLastProbeTime] = useState<string | null>(null);
  const [outboundExits, setOutboundExits] = useState<Partial<Record<'gcp' | 'tyty' | 'direct', IpPureInfo>>>({});
  const [domainExits, setDomainExits] = useState<DomainExitRow[]>([]);

  const [firewall, setFirewall] = useState<FirewallSyncState>({
    status: 'synced',
    sourceCidr: `${DEMO_TYTY_NODES[0].exitIp}/32`,
    changed: false,
    lastSyncedAt: null,
    tytyExitIp: DEMO_TYTY_NODES[0].exitIp,
    localDirectIp: LOCAL_DIRECT_EXIT.ip,
    firewallName: 'gcp-ssh-firewall',
    networkName: 'default',
    targetTag: 'proxy-ssh-ingress',
  });

  const [rotation, setRotation] = useState<GcpRotationState>({
    ...INITIAL_ROTATION_STATE,
    previousIp: initial.gcpIp,
  });
  const rotationCursorRef = useRef(0);

  const [runtimeLogs, setRuntimeLogs] = useState<RuntimeLogEntry[]>(() => createInitialRuntimeLogs());
  const [trafficLogs, setTrafficLogs] = useState<TrafficLogEntry[]>(() =>
    createInitialTrafficLogs(initial.gcpIp),
  );
  const [trafficPaused, setTrafficPaused] = useState(false);

  const [notice, setNotice] = useState<{ text: string; tone: 'neutral' | 'success' | 'warn' }>({
    text: '就绪 · 防直连 GCP 护盾已启用',
    tone: 'neutral',
  });

  // Modals
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [resumeAfterLogin, setResumeAfterLogin] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [processPickerOpen, setProcessPickerOpen] = useState(false);
  const [specModalOpen, setSpecModalOpen] = useState(false);

  const timerRefs = useRef<number[]>([]);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Persist state
  useEffect(() => {
    try {
      const payload: PersistedState = {
        darkMode,
        settings,
        gcpIp,
        ruleset,
        loggedIn,
        email,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [darkMode, settings, gcpIp, ruleset, loggedIn, email]);

  // Clear pending timeouts on unmount
  useEffect(() => {
    return () => {
      timerRefs.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timerRefs.current.push(id);
    return id;
  };

  const appendRuntimeLog = useCallback((message: string, level: RuntimeLogEntry['level'] = 'info') => {
    setRuntimeLogs((prev) => [
      {
        id: `rt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTimeStr(),
        level,
        message,
      },
      ...prev.slice(0, 99),
    ]);
    setNotice({
      text: message,
      tone: level === 'warn' || level === 'error' ? 'warn' : level === 'success' ? 'success' : 'neutral',
    });
  }, []);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.name === settings.selected_node) ?? nodes[0] ?? null,
    [nodes, settings.selected_node],
  );

  const summary = useMemo(() => summarizeRuleset(ruleset), [ruleset]);
  const usesGcp = useMemo(() => usesGcpOutbound(settings.route_policy, ruleset), [settings.route_policy, ruleset]);

  const gcpGuardValid = useMemo(() => {
    if (!isValidIpv4(gcpIp)) return false;
    try {
      validateRuleset(
        {
          version: ruleset.version,
          name: ruleset.name,
          description: ruleset.description,
          default_outbound: ruleset.default_outbound,
          groups: ruleset.groups,
        },
        gcpIp,
      );
      return true;
    } catch {
      return false;
    }
  }, [gcpIp, ruleset]);

  const securityLayers = useMemo(
    () =>
      evaluateSecurityLayers({
        gcpIp,
        gcpGuardValid,
        connected: connectionStatus === 'connected',
        usesGcp,
        firewallSynced: firewall.status === 'synced',
        firewallCidr: firewall.sourceCidr,
        nodeServer: selectedNode?.server ?? null,
      }),
    [gcpIp, gcpGuardValid, connectionStatus, usesGcp, firewall, selectedNode],
  );

  const executeExitProbe = useCallback(
    (overrideDomains?: string[]) => {
      setProbingExits(true);
      const targetDomains = overrideDomains ?? settings.probe_domains;
      schedule(() => {
        const outbounds: Partial<Record<'gcp' | 'tyty' | 'direct', IpPureInfo>> = {
          direct: LOCAL_DIRECT_EXIT,
        };
        if (settings.route_policy !== 'direct' && selectedNode) {
          outbounds.tyty = buildTytyExitInfo(selectedNode);
        }
        if (usesGcp) {
          outbounds.gcp = buildGcpExitInfo(gcpIp);
        }

        const rows: DomainExitRow[] = targetDomains.map((domain) => {
          const match = matchDomainRoute(domain, settings.route_policy, ruleset, gcpIp);
          const tag: DomainExitRow['route_tag'] =
            match.outbound === 'chain'
              ? 'gcp'
              : match.outbound === 'tyty'
                ? 'tyty'
                : match.outbound === 'direct'
                  ? 'direct'
                  : 'reject';
          const exitInfo = outbounds[tag as 'gcp' | 'tyty' | 'direct'] ?? classifyIpPure({ source: '未探测' });
          return {
            ...exitInfo,
            domain,
            outbound: match.outbound,
            route_tag: tag,
            route_label: match.route,
            group: match.group,
            rule: match.rule,
          };
        });

        setOutboundExits(outbounds);
        setDomainExits(rows);
        setLastProbeTime(nowTimeStr());
        setProbingExits(false);
        appendRuntimeLog(
          `出口探测完成：共核验 ${rows.length} 个域名${usesGcp ? `，GCP 出口确认 ${gcpIp}` : ''}。`,
          'success',
        );
      }, 420);
    },
    [settings.probe_domains, settings.route_policy, selectedNode, usesGcp, gcpIp, ruleset, appendRuntimeLog],
  );

  const startConnection = useCallback(() => {
    if (settings.route_policy !== 'direct' && !loggedIn) {
      setResumeAfterLogin(true);
      setLoginModalOpen(true);
      appendRuntimeLog('请先登录 Tyty 账号后再建立代理连接。', 'warn');
      return;
    }
    if (settings.route_policy !== 'direct' && !selectedNode) {
      appendRuntimeLog('当前订阅没有可用的 Tyty 节点，请先刷新订阅。', 'warn');
      return;
    }
    if (!gcpGuardValid && usesGcp) {
      appendRuntimeLog('防直连 GCP 安全校验未通过，请先修正 GCP IPv4 或直连规则组。', 'error');
      setConnectionStatus('error');
      return;
    }

    setConnectionStatus('connecting');
    setDomainExits([]);
    appendRuntimeLog(
      `正在启动 ${settings.route_policy === 'direct' ? 'sing-box 直连模式' : '独立 Mihomo 上游与 sing-box 路由内核'}…`,
      'info',
    );

    schedule(() => {
      setConnectionStatus('connected');
      if (selectedNode && usesGcp && settings.auto_sync_gcp) {
        const cidr = `${selectedNode.exitIp}/32`;
        setFirewall((prev) => ({
          ...prev,
          status: 'synced',
          sourceCidr: cidr,
          tytyExitIp: selectedNode.exitIp,
          changed: prev.sourceCidr !== cidr,
          lastSyncedAt: nowTimeStr(),
        }));
      }
      appendRuntimeLog(`127.0.0.1:${localPort} 已就绪，正在并行检测出口 IP 与纯净度…`, 'success');
      executeExitProbe();
    }, 520);
  }, [
    settings.route_policy,
    settings.auto_sync_gcp,
    loggedIn,
    selectedNode,
    gcpGuardValid,
    usesGcp,
    localPort,
    appendRuntimeLog,
    executeExitProbe,
  ]);

  const handleToggleConnect = () => {
    if (connectionStatus === 'connected') {
      setConnectionStatus('disconnecting');
      appendRuntimeLog('正在安全停止 sing-box 与独立 Mihomo 上游并恢复系统代理…', 'info');
      schedule(() => {
        setConnectionStatus('disconnected');
        appendRuntimeLog('代理连接已断开。', 'info');
      }, 280);
    } else if (connectionStatus === 'connecting') {
      setConnectionStatus('disconnected');
      appendRuntimeLog('已取消本次连接。', 'warn');
    } else {
      startConnection();
    }
  };

  // Stream realistic live traffic log lines while connected
  useEffect(() => {
    if (connectionStatus !== 'connected' || trafficPaused) return;
    const sampleTargets = [
      { host: 'chatgpt.com', proc: 'chrome.exe' },
      { host: 'api.anthropic.com', proc: 'codex.exe' },
      { host: 'aistudio.google.com', proc: 'Antigravity.exe' },
      { host: 'github.com', proc: 'git.exe' },
      { host: 'www.bilibili.com', proc: 'msedge.exe' },
      { host: 'youtube.com', proc: 'chrome.exe' },
      { host: 'play.googleapis.com', proc: 'chrome.exe' },
    ];
    let tick = 0;
    const interval = window.setInterval(() => {
      const sample = sampleTargets[tick % sampleTargets.length];
      tick++;
      const match = matchDomainRoute(sample.host, settings.route_policy, ruleset, gcpIp);
      const ts = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const isReject = match.outbound === 'reject';
      const outTag = match.outbound === 'chain' ? 'gcp' : match.outbound;
      const category: TrafficLogEntry['category'] = isReject ? 'reject' : tick % 3 === 0 ? 'dns' : 'outbound';
      const detail = isReject
        ? `router: match[0] ${match.rule} => rejected`
        : category === 'dns'
          ? `dns: exchange ${sample.host} IN A via ${match.dns}`
          : `outbound/${outTag === 'gcp' ? 'ssh[gcp]' : outTag === 'tyty' ? 'socks[tyty]' : 'direct[direct]'}: connection to ${sample.host}:443 (${match.group})`;
      const entry: TrafficLogEntry = {
        id: `tr-${Date.now()}-${tick}`,
        timestamp: ts,
        category,
        outboundTag: outTag,
        target: `${sample.host}:443`,
        process: sample.proc,
        detail,
        raw: `${ts} ${detail}`,
      };
      setTrafficLogs((prev) => [entry, ...prev.slice(0, 499)]);
    }, 3500);
    return () => window.clearInterval(interval);
  }, [connectionStatus, trafficPaused, settings.route_policy, ruleset, gcpIp]);

  const handleManualSync = () => {
    if (!loggedIn || !selectedNode) {
      setLoginModalOpen(true);
      appendRuntimeLog('请先登录 Tyty 并选择可用节点后再同步 GCP 防火墙白名单。', 'warn');
      return;
    }
    setFirewall((prev) => ({ ...prev, status: 'syncing' }));
    appendRuntimeLog('正在通过双公网 IP 源校验 Tyty 出口并比对本机直连 IP…', 'info');
    schedule(() => {
      const cidr = `${selectedNode.exitIp}/32`;
      const changed = firewall.sourceCidr !== cidr;
      setFirewall((prev) => ({
        ...prev,
        status: 'synced',
        sourceCidr: cidr,
        tytyExitIp: selectedNode.exitIp,
        changed,
        lastSyncedAt: nowTimeStr(),
      }));
      appendRuntimeLog(
        `GCP 入口白名单${changed ? '已更新' : '已确认一致'} ${cidr}（已验证异于本机直连 ${LOCAL_DIRECT_EXIT.ip}）。`,
        'success',
      );
    }, 500);
  };

  const handleRefreshQuotas = () => {
    setRefreshingQuotas(true);
    schedule(() => {
      const nowSec = Math.floor(Date.now() / 1000);
      if (loggedIn) {
        setTytyQuota((prev) => {
          const base = prev ?? DEMO_TYTY_QUOTA;
          const delta = Math.round(0.08 * GIB);
          const used = Math.min(base.total, base.used + delta);
          return { ...base, d: base.d + delta, used, left: Math.max(0, base.total - used), updated: nowSec };
        });
      }
      setGcpQuota((prev) => {
        const base = prev ?? DEMO_GCP_QUOTA;
        const delta = Math.round(0.04 * GIB);
        const used = Math.min(170 * GIB, base.used + delta);
        return {
          ...base,
          used,
          remaining: Math.max(0, 170 * GIB - used),
          tip: Math.max(0, 150 * GIB - used),
          updated: nowSec,
        };
      });
      setRefreshingQuotas(false);
      appendRuntimeLog('Tyty 订阅额度与 GCP 账单月出站用量已刷新。', 'success');
    }, 420);
  };

  const handleUpdateSettings = (patch: Partial<ProxySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleSaveProbeDomains = (domains: string[]) => {
    setSettings((prev) => ({ ...prev, probe_domains: domains }));
    appendRuntimeLog(`已更新出口检测域名列表（共 ${domains.length} 项）。`, 'success');
    if (connectionStatus === 'connected') {
      executeExitProbe(domains);
    }
  };

  const handleSaveProcesses = (next: string[]) => {
    setSettings((prev) => ({ ...prev, app_processes: next }));
    appendRuntimeLog(
      `已保存应用白名单（共 ${next.length} 个进程）${connectionStatus === 'connected' ? '，重新连接后生效' : ''}。`,
      'success',
    );
  };

  const handleUpdateRuleset = (next: Ruleset, message: string) => {
    setRuleset(next);
    appendRuntimeLog(message, 'success');
  };

  const handleResetExampleRuleset = () => {
    const example = parseRulesetText(EXAMPLE_RULESET_YAML, 'example-ruleset.yaml', gcpIp);
    setRuleset(example);
    appendRuntimeLog(
      `已恢复默认示例规则组「${example.name}」${connectionStatus === 'connected' ? '，重新连接后生效' : ''}。`,
      'success',
    );
  };

  const handleExportYaml = () => {
    const yamlText = exportRulesetYaml(ruleset);
    const blob = new Blob([yamlText], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ruleset.yaml';
    a.click();
    URL.revokeObjectURL(url);
    appendRuntimeLog('已导出规范 v1 YAML 规则组文件（ruleset.yaml）。', 'success');
  };

  const handleSaveEndpoint = (newIp: string): string | null => {
    try {
      validateRuleset(
        {
          version: ruleset.version,
          name: ruleset.name,
          description: ruleset.description,
          default_outbound: ruleset.default_outbound,
          groups: ruleset.groups,
        },
        newIp,
      );
      setGcpIp(newIp);
      setRotation((prev) => ({ ...prev, previousIp: newIp }));
      appendRuntimeLog(`GCP 端点地址已更新为 ${newIp}，防直连校验已同步刷新。`, 'success');
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '新地址与当前规则组存在直连冲突';
      appendRuntimeLog(msg, 'warn');
      return msg;
    }
  };

  const handlePrecheckRotation = () => {
    if (!loggedIn || !selectedNode) {
      setLoginModalOpen(true);
      appendRuntimeLog('执行 RotateGcpIp 预检前需登录 Tyty 并选择上游节点。', 'warn');
      return;
    }
    setRotation((prev) => ({
      ...prev,
      phase: 'checking',
      message: '正在通过独立 Tyty 控制面检查 e2-micro / nic0 / STANDARD 与当前 IPPure 出口…',
    }));
    schedule(() => {
      setRotation((prev) => ({
        ...prev,
        phase: 'ready',
        previousIp: gcpIp,
        newIp: null,
        verifiedAt: nowTimeStr(),
        message: `预检通过：${prev.instance}（${prev.zone}）为单一 Standard Tier 临时地址 ${gcpIp}，未绑定预留地址，独立 Tyty 路径已通过 IPPure 验证。`,
      }));
      appendRuntimeLog(`RotateGcpIp 只读预检通过（当前地址 ${gcpIp}，可安全执行更换）。`, 'success');
    }, 520);
  };

  const handleApplyRotation = () => {
    const oldIp = gcpIp;
    setRotation((prev) => ({
      ...prev,
      phase: 'rotating',
      message: '正在移除旧 Access Config 并重新分配 Standard Tier 临时 IPv4…',
    }));
    schedule(() => {
      const nextIp = ROTATION_CANDIDATE_IPS[rotationCursorRef.current % ROTATION_CANDIDATE_IPS.length];
      rotationCursorRef.current += 1;
      setGcpIp(nextIp);
      setRotation((prev) => ({
        ...prev,
        phase: 'verified',
        previousIp: oldIp,
        newIp: nextIp,
        verifiedAt: nowTimeStr(),
        message: `已重新分配临时 IPv4 并通过独立链路 IPPure 复验，endpoint.json 已更新为 ${nextIp}。`,
      }));
      appendRuntimeLog(`GCP 临时公网 IPv4 已更换：${oldIp} → ${nextIp}（IPPure 复验通过）。`, 'success');
    }, 680);
  };

  const handleLoginSubmit = (nextEmail: string, _password: string) => {
    setLoginModalOpen(false);
    setLoggedIn(true);
    setEmail(nextEmail);
    setNodes(DEMO_TYTY_NODES);
    setTytyQuota({ ...DEMO_TYTY_QUOTA, updated: Math.floor(Date.now() / 1000) });
    if (!settings.selected_node) {
      setSettings((prev) => ({ ...prev, selected_node: DEMO_TYTY_NODES[0].name }));
    }
    appendRuntimeLog(`已登录 Tyty 账号 ${nextEmail}，同步 ${DEMO_TYTY_NODES.length} 个 Trojan 节点。`, 'success');
    if (resumeAfterLogin) {
      setResumeAfterLogin(false);
      schedule(() => startConnection(), 120);
    }
  };

  const handleLogout = () => {
    if (connectionStatus === 'connected') {
      setConnectionStatus('disconnected');
    }
    setLoggedIn(false);
    setEmail('');
    setNodes([]);
    setTytyQuota(null);
    appendRuntimeLog('已退出 Tyty 账号并清除本地加密会话。', 'info');
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#F6F8FB] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        connectionStatus={connectionStatus}
        loggedIn={loggedIn}
        email={email}
        onOpenLogin={() => {
          setResumeAfterLogin(false);
          setLoginModalOpen(true);
        }}
        onLogout={handleLogout}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        ruleCount={summary.total_rules}
        appCount={settings.app_processes.length}
        trafficCount={trafficLogs.length}
        gcpGuardValid={gcpGuardValid}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Right Main Workspace */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* Contextual Top Bar (Strict 3_saas_dashboard Contract) */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.07] bg-white/90 dark:bg-[#0E1420]/90 backdrop-blur-xs px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="打开导航菜单"
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500 whitespace-nowrap">
                Proxy Desktop
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-600">
                /
              </span>
              <span className="font-display font-semibold text-slate-900 dark:text-white truncate whitespace-nowrap">
                {SECTION_TITLES[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeSection !== 'overview' && (
              <>
                {connectionStatus === 'connected' && (
                  <button
                    type="button"
                    onClick={() => executeExitProbe()}
                    disabled={probingExits}
                    className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] whitespace-nowrap shrink-0"
                  >
                    <Radar className={`h-3.5 w-3.5 text-sky-500 ${probingExits ? 'animate-spin' : ''}`} />
                    <span>检测出口</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleConnect}
                  disabled={connectionStatus === 'connecting' || connectionStatus === 'disconnecting'}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    connectionStatus === 'connected'
                      ? 'bg-red-500/12 text-red-700 border border-red-500/30 hover:bg-red-500/20 dark:bg-red-500/15 dark:text-red-300 dark:border-red-400/30'
                      : 'bg-emerald-600 text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13] dark:hover:bg-emerald-400'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{connectionStatus === 'connected' ? '断开连接' : '建立连接'}</span>
                </button>
              </>
            )}
            {activeSection === 'overview' && (
              <span className="hidden md:inline-block max-w-[360px] truncate text-xs text-slate-500 dark:text-slate-400">
                {notice.text}
              </span>
            )}
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1160px]">
            {activeSection === 'overview' && (
              <OverviewView
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                nodes={nodes}
                selectedNode={selectedNode}
                connectionStatus={connectionStatus}
                onToggleConnect={handleToggleConnect}
                onManualSync={handleManualSync}
                onProbeExits={() => executeExitProbe()}
                onRefreshQuotas={handleRefreshQuotas}
                syncingFirewall={firewall.status === 'syncing'}
                probingExits={probingExits}
                refreshingQuotas={refreshingQuotas}
                tytyQuota={tytyQuota}
                gcpQuota={gcpQuota}
                loggedIn={loggedIn}
                gcpIp={gcpIp}
                usesGcp={usesGcp}
                localPort={localPort}
                domainExits={domainExits}
                lastProbeTime={lastProbeTime}
                onNavigateExits={() => setActiveSection('exits')}
              />
            )}

            {activeSection === 'exits' && (
              <ExitsView
                connectionStatus={connectionStatus}
                outboundExits={outboundExits}
                domainExits={domainExits}
                probeDomains={settings.probe_domains}
                onSaveProbeDomains={handleSaveProbeDomains}
                onProbeExits={() => executeExitProbe()}
                onConnect={startConnection}
                probingExits={probingExits}
                lastProbeTime={lastProbeTime}
              />
            )}

            {activeSection === 'rulesets' && (
              <RulesetsView
                ruleset={ruleset}
                summary={summary}
                settings={settings}
                gcpIp={gcpIp}
                connected={connectionStatus === 'connected'}
                onUpdateRuleset={handleUpdateRuleset}
                onOpenImport={() => setImportModalOpen(true)}
                onExportYaml={handleExportYaml}
                onResetExample={handleResetExampleRuleset}
                onOpenSpec={() => setSpecModalOpen(true)}
              />
            )}

            {activeSection === 'apps' && (
              <AppsView
                accessMode={settings.access_mode}
                processes={settings.app_processes}
                connected={connectionStatus === 'connected'}
                onSaveProcesses={handleSaveProcesses}
                onOpenProcessPicker={() => setProcessPickerOpen(true)}
                onSwitchToPerApp={() => {
                  handleUpdateSettings({ access_mode: 'per_app' });
                  appendRuntimeLog('接入模式已切换为「分应用（TUN 白名单）」。', 'info');
                }}
              />
            )}

            {activeSection === 'gcp' && (
              <GcpSecurityView
                gcpIp={gcpIp}
                connected={connectionStatus === 'connected'}
                firewall={firewall}
                rotation={rotation}
                securityLayers={securityLayers}
                runtimeLogs={runtimeLogs}
                onSaveEndpoint={handleSaveEndpoint}
                onManualSync={handleManualSync}
                onPrecheckRotation={handlePrecheckRotation}
                onApplyRotation={handleApplyRotation}
                onClearRuntimeLogs={() => setRuntimeLogs([])}
              />
            )}

            {activeSection === 'traffic' && (
              <TrafficView
                entries={trafficLogs}
                connected={connectionStatus === 'connected'}
                paused={trafficPaused}
                onTogglePause={() => setTrafficPaused((p) => !p)}
                onClear={() => setTrafficLogs([])}
              />
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      {loginModalOpen && (
        <TytyLoginModal
          initialEmail={email}
          onClose={() => {
            setLoginModalOpen(false);
            setResumeAfterLogin(false);
          }}
          onSubmit={handleLoginSubmit}
        />
      )}

      {importModalOpen && (
        <ImportRulesetModal
          gcpIp={gcpIp}
          onClose={() => setImportModalOpen(false)}
          onImport={(imported) => {
            setRuleset(imported);
            setImportModalOpen(false);
            appendRuntimeLog(
              `已导入规则组「${imported.name}」（${imported.groups.length} 组）${connectionStatus === 'connected' ? '，重新连接后生效' : ''}。`,
              'success',
            );
          }}
        />
      )}

      {processPickerOpen && (
        <ProcessPickerModal
          existingProcesses={settings.app_processes}
          onClose={() => setProcessPickerOpen(false)}
          onConfirm={(picked) => {
            const merged = Array.from(new Set([...settings.app_processes, ...picked]));
            handleSaveProcesses(merged);
            setProcessPickerOpen(false);
          }}
        />
      )}

      {specModalOpen && <RulesetSpecModal onClose={() => setSpecModalOpen(false)} />}
    </div>
  );
}

export default App;
