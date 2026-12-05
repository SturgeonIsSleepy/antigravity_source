import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AccessMode,
  ConnectionStatus,
  FirewallSyncState,
  GcpRotationState,
  NavSection,
  ProxySettings,
  RememberedGeoState,
  RouteMatch,
  RoutePolicy,
  Ruleset,
  RuntimeLogEntry,
  TrafficLogEntry,
  TytyNode,
} from './types/proxy';
import {
  EXAMPLE_RULESET_YAML,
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
  DEMO_LANDING_NODES,
  DEMO_TYTY_NODES,
  INITIAL_ROTATION_STATE,
  LOCAL_DIRECT_EXIT,
  ROTATION_CANDIDATE_IPS,
  createInitialRuntimeLogs,
  createInitialTrafficLogs,
} from './core/demoData';
import {
  type CameraMode,
  NODE_GEO_MAP,
  type SceneEvent,
  type SceneEventKind,
  createInitialRememberedGeo,
  resolveActiveGeoAnchors,
  sectionToCameraMode,
} from './core/geoRoutes';
import { ProxyScene3D } from './components/ProxyScene3D';
import { GameHud } from './components/GameHud';
import { RulesetsView } from './components/RulesetsView';
import { EntryIpDetailView } from './components/EntryIpDetailView';
import { ProxyNodeDetailView } from './components/ProxyNodeDetailView';
import { GcpSecurityView } from './components/GcpSecurityView';
import {
  ImportRulesetModal,
  ProcessPickerModal,
  RulesetSpecModal,
  TytyLoginModal,
} from './components/Modals';
import { createDesktopBridge } from './bridge/desktopBridge';

const STORAGE_KEY = 'proxy_desktop_state_v2';
const MAX_RUNTIME_LOGS = 50;
const MAX_TRAFFIC_LOGS = 80;

interface PersistedState {
  settings: ProxySettings;
  gcpIp: string;
  selectedLandingId: string;
  ruleset: Ruleset;
  loggedIn: boolean;
  email: string;
  rememberedGeo: RememberedGeoState;
}

function nowTimeStr(): string {
  return new Date().toTimeString().slice(0, 8);
}

function loadInitialState(): PersistedState {
  const defaultRuleset = parseRulesetText(EXAMPLE_RULESET_YAML, 'example-ruleset.yaml', DEFAULT_GCP_IP);
  const defaultGeo = createInitialRememberedGeo();
  const fallback: PersistedState = {
    settings: DEFAULT_SETTINGS,
    gcpIp: DEFAULT_GCP_IP,
    selectedLandingId: DEMO_LANDING_NODES[0].id,
    ruleset: defaultRuleset,
    loggedIn: true,
    email: 'operator@tyty.cloud',
    rememberedGeo: defaultGeo,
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
    const rememberedGeo: RememberedGeoState = parsed.rememberedGeo
      ? {
          ...defaultGeo,
          ...parsed.rememberedGeo,
          userGeo: parsed.rememberedGeo.userGeo ?? defaultGeo.userGeo,
          gcpGeo: parsed.rememberedGeo.gcpGeo ?? defaultGeo.gcpGeo,
        }
      : defaultGeo;
    const selectedLandingId =
      typeof parsed.selectedLandingId === 'string' &&
      DEMO_LANDING_NODES.some((n) => n.id === parsed.selectedLandingId)
        ? parsed.selectedLandingId
        : fallback.selectedLandingId;
    return {
      settings: parsed.settings ? { ...DEFAULT_SETTINGS, ...parsed.settings } : DEFAULT_SETTINGS,
      gcpIp,
      selectedLandingId,
      ruleset,
      loggedIn: typeof parsed.loggedIn === 'boolean' ? parsed.loggedIn : true,
      email: typeof parsed.email === 'string' ? parsed.email : fallback.email,
      rememberedGeo,
    };
  } catch {
    return fallback;
  }
}

export function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const desktopBridge = useMemo(() => createDesktopBridge(), []);

  const [activeSection, setActiveSection] = useState<NavSection | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>('overview');
  const [cameraRequestId, setCameraRequestId] = useState<number>(1);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [proxyMenuOpen, setProxyMenuOpen] = useState<boolean>(false);

  const [sceneEvent, setSceneEvent] = useState<SceneEvent | null>(null);
  const eventCounterRef = useRef<number>(1);

  const [settings, setSettings] = useState<ProxySettings>(initial.settings);
  const [gcpIp, setGcpIp] = useState<string>(initial.gcpIp);
  const [selectedLandingId, setSelectedLandingId] = useState<string>(initial.selectedLandingId);
  const [ruleset, setRuleset] = useState<Ruleset>(initial.ruleset);
  const [rememberedGeo, setRememberedGeo] = useState<RememberedGeoState>(initial.rememberedGeo);

  const [loggedIn, setLoggedIn] = useState<boolean>(initial.loggedIn);
  const [email, setEmail] = useState<string>(initial.email);
  const [nodes, setNodes] = useState<TytyNode[]>(initial.loggedIn ? DEMO_TYTY_NODES : []);

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [localPort] = useState<number>(10808);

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

  // Modals
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [resumeAfterLogin, setResumeAfterLogin] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [processPickerOpen, setProcessPickerOpen] = useState(false);
  const [specModalOpen, setSpecModalOpen] = useState(false);

  const timerRefs = useRef<number[]>([]);

  const emitSceneEvent = useCallback((kind: SceneEventKind, extra?: Partial<Omit<SceneEvent, 'id' | 'kind'>>) => {
    eventCounterRef.current += 1;
    setSceneEvent({
      id: eventCounterRef.current,
      kind,
      ...extra,
    });
  }, []);

  const flyCameraTo = useCallback((mode: CameraMode) => {
    setCameraMode(mode);
    setCameraRequestId((n) => n + 1);
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  useEffect(() => {
    try {
      const payload: PersistedState = {
        settings,
        gcpIp,
        selectedLandingId,
        ruleset,
        loggedIn,
        email,
        rememberedGeo,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings, gcpIp, selectedLandingId, ruleset, loggedIn, email, rememberedGeo]);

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
      ...prev.slice(0, MAX_RUNTIME_LOGS - 1),
    ]);
  }, []);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.name === settings.selected_node) ?? nodes[0] ?? null,
    [nodes, settings.selected_node],
  );

  const landingNodes = useMemo<TytyNode[]>(
    () =>
      DEMO_LANDING_NODES.map((n) =>
        n.id === selectedLandingId ? { ...n, exitIp: gcpIp } : n,
      ),
    [selectedLandingId, gcpIp],
  );

  const selectedLandingNode = useMemo(
    () => landingNodes.find((n) => n.id === selectedLandingId) ?? landingNodes[0],
    [landingNodes, selectedLandingId],
  );

  const activeAnchors = useMemo(
    () => resolveActiveGeoAnchors(selectedNode, rememberedGeo, selectedLandingNode),
    [selectedNode, rememberedGeo, selectedLandingNode],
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

  const handleOpenSection = useCallback(
    (section: 'rulesets' | 'apps' | 'proxy' | 'gcp') => {
      setProxyMenuOpen(false);
      setActiveSection(section);
      setDrawerOpen(true);
      flyCameraTo(sectionToCameraMode(section));
    },
    [flyCameraTo],
  );

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false);
    setActiveSection(null);
    flyCameraTo('overview');
  }, [flyCameraTo]);

  // Bottom-left "入口 IP" -> focus House & open full IP detail page (or toggle closed back to overview)
  const handleOpenEntryDetail = useCallback(() => {
    setProxyMenuOpen(false);
    if (drawerOpen && activeSection === 'apps') {
      handleCloseDrawer();
    } else {
      handleOpenSection('apps');
    }
  }, [drawerOpen, activeSection, handleCloseDrawer, handleOpenSection]);

  // Clicking a 3D building or globe pin -> focus building & open its detail page
  const handleSelectBuilding = useCallback(
    (buildingId: 'home' | 'tyty' | 'gcp') => {
      if (buildingId === 'home') {
        handleOpenSection('apps');
      } else if (buildingId === 'gcp') {
        handleOpenSection('gcp');
      } else {
        handleOpenSection('proxy');
      }
    },
    [handleOpenSection],
  );

  const handleCloseProxyMenu = useCallback(() => {
    setProxyMenuOpen(false);
  }, []);

  const handleToggleProxyMenu = useCallback(() => {
    setProxyMenuOpen((open) => !open);
  }, []);

  // Selecting a specific proxy node from provider menu or node detail switcher:
  // updates active node, focuses it on 3D globe, and opens its full detail page!
  const handleSelectProxyNode = useCallback(
    (node: TytyNode) => {
      setProxyMenuOpen(false);
      if (node.role === 'landing') {
        setSelectedLandingId(node.id);
        setGcpIp(node.exitIp);
        setRotation((prev) => ({
          ...prev,
          zone: node.zone ?? prev.zone,
          previousIp: node.exitIp,
        }));
        emitSceneEvent('route_switch');
        appendRuntimeLog(`选择落地节点：${node.provider} · ${node.name}`, 'info');
        setActiveSection('gcp');
        setDrawerOpen(true);
        flyCameraTo('gcp');
      } else {
        setSettings((prev) => ({ ...prev, selected_node: node.name }));
        emitSceneEvent('route_switch');
        appendRuntimeLog(`选择代理节点：${node.provider} · ${node.name}`, 'info');
        setActiveSection('proxy');
        setDrawerOpen(true);
        flyCameraTo('tyty');
      }
    },
    [appendRuntimeLog, emitSceneEvent, flyCameraTo],
  );

  const startConnection = useCallback(() => {
    if (settings.route_policy !== 'direct' && !loggedIn) {
      setResumeAfterLogin(true);
      setLoginModalOpen(true);
      appendRuntimeLog('请先登录代理账号。', 'warn');
      return;
    }
    if (settings.route_policy !== 'direct' && !selectedNode) {
      appendRuntimeLog('无可用代理节点。', 'warn');
      return;
    }
    if (!gcpGuardValid && usesGcp) {
      appendRuntimeLog('防直连 GCP 安全校验未通过。', 'error');
      setConnectionStatus('error');
      return;
    }

    setConnectionStatus('connecting');
    emitSceneEvent('connect_ignition');
    void desktopBridge.invoke({
      type: 'connect',
      payload: {
        routePolicy: settings.route_policy,
        accessMode: settings.access_mode,
        selectedNode: selectedNode?.name ?? null,
        gcpIp,
        localPort,
      },
    });
    appendRuntimeLog(`启动连接 (${settings.route_policy})`, 'info');

    schedule(() => {
      setConnectionStatus('connected');

      if (!rememberedGeo.hasConnectedOnce && selectedNode) {
        const nodeGeo = NODE_GEO_MAP[selectedNode.id] ?? rememberedGeo.firstNodeGeo;
        setRememberedGeo((prev) => ({
          ...prev,
          hasConnectedOnce: true,
          firstNodeId: selectedNode.id,
          firstNodeName: selectedNode.name,
          firstNodeGeo: nodeGeo ?? prev.firstNodeGeo,
          connectedAt: nowTimeStr(),
        }));
      }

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
      appendRuntimeLog(
        `已连接 127.0.0.1:${localPort}${selectedNode && settings.route_policy !== 'direct' ? ` · ${selectedNode.provider} ${selectedNode.exitCity}` : ''}`,
        'success',
      );
    }, 420);
  }, [
    settings.route_policy,
    settings.access_mode,
    settings.auto_sync_gcp,
    loggedIn,
    selectedNode,
    rememberedGeo,
    gcpIp,
    gcpGuardValid,
    usesGcp,
    localPort,
    desktopBridge,
    appendRuntimeLog,
    emitSceneEvent,
  ]);

  const handleToggleConnect = useCallback(() => {
    if (connectionStatus === 'connected') {
      setConnectionStatus('disconnecting');
      emitSceneEvent('disconnect_cool');
      void desktopBridge.invoke({ type: 'disconnect' });
      schedule(() => {
        setConnectionStatus('disconnected');
        appendRuntimeLog('已断开连接', 'info');
      }, 240);
    } else if (connectionStatus === 'connecting') {
      setConnectionStatus('disconnected');
      void desktopBridge.invoke({ type: 'disconnect' });
      appendRuntimeLog('已取消连接', 'warn');
    } else {
      startConnection();
    }
  }, [connectionStatus, appendRuntimeLog, desktopBridge, emitSceneEvent, startConnection]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (loginModalOpen || importModalOpen || processPickerOpen || specModalOpen) return;
      if (e.key === 'Escape') {
        if (drawerOpen) {
          handleCloseDrawer();
        } else if (proxyMenuOpen) {
          handleCloseProxyMenu();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    drawerOpen,
    proxyMenuOpen,
    loginModalOpen,
    importModalOpen,
    processPickerOpen,
    specModalOpen,
    handleCloseDrawer,
    handleCloseProxyMenu,
  ]);

  useEffect(() => {
    if (connectionStatus !== 'connected') return;
    const sampleTargets = [
      { host: 'chatgpt.com', proc: 'chrome.exe' },
      { host: 'api.anthropic.com', proc: 'codex.exe' },
      { host: 'aistudio.google.com', proc: 'Antigravity.exe' },
      { host: 'github.com', proc: 'git.exe' },
      { host: 'www.bilibili.com', proc: 'msedge.exe' },
      { host: 'youtube.com', proc: 'chrome.exe' },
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
        ? `reject ${match.rule}`
        : category === 'dns'
          ? `dns ${sample.host} via ${match.dns}`
          : `${outTag} -> ${sample.host}:443`;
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
      setTrafficLogs((prev) => [entry, ...prev.slice(0, MAX_TRAFFIC_LOGS - 1)]);
    }, 3200);
    return () => window.clearInterval(interval);
  }, [connectionStatus, settings.route_policy, ruleset, gcpIp]);

  const handleManualSync = () => {
    if (!loggedIn || !selectedNode) {
      setLoginModalOpen(true);
      return;
    }
    setFirewall((prev) => ({ ...prev, status: 'syncing' }));
    emitSceneEvent('firewall_sync');
    schedule(() => {
      const cidr = `${selectedNode.exitIp}/32`;
      const changed = firewall.sourceCidr !== cidr;
      void desktopBridge.invoke({
        type: 'syncFirewall',
        payload: { sourceCidr: cidr, nodeId: selectedNode.id },
      });
      setFirewall((prev) => ({
        ...prev,
        status: 'synced',
        sourceCidr: cidr,
        tytyExitIp: selectedNode.exitIp,
        changed,
        lastSyncedAt: nowTimeStr(),
      }));
      appendRuntimeLog(`防火墙白名单同步 ${cidr}`, 'success');
    }, 450);
  };

  const handleChangeRoutePolicy = (policy: RoutePolicy) => {
    setSettings((prev) => ({ ...prev, route_policy: policy }));
    emitSceneEvent('route_switch');
    void desktopBridge.invoke({ type: 'setRoutePolicy', payload: { routePolicy: policy } });
    const labels: Record<RoutePolicy, string> = {
      split: '分流',
      chain: '链式',
      tyty: '仅代理',
      direct: '直连',
    };
    appendRuntimeLog(`切换路由策略：${labels[policy]}`, 'info');
  };

  const handleChangeAccessMode = (mode: AccessMode) => {
    setSettings((prev) => ({ ...prev, access_mode: mode }));
    appendRuntimeLog(`切换接入模式：${mode === 'global' ? '全局' : mode === 'per_app' ? '分应用' : 'TUN'}`, 'info');
  };

  const handleSaveProcesses = (next: string[]) => {
    setSettings((prev) => ({ ...prev, app_processes: next }));
    appendRuntimeLog(`更新应用白名单 (${next.length})`, 'success');
  };

  const handleUpdateRuleset = (next: Ruleset, message: string) => {
    setRuleset(next);
    emitSceneEvent('route_switch');
    void desktopBridge.invoke({
      type: 'saveRuleset',
      payload: { name: next.name, yaml: exportRulesetYaml(next) },
    });
    appendRuntimeLog(message, 'success');
  };

  const handleResetExampleRuleset = () => {
    const example = parseRulesetText(EXAMPLE_RULESET_YAML, 'example-ruleset.yaml', gcpIp);
    setRuleset(example);
    emitSceneEvent('route_switch');
    appendRuntimeLog('已恢复默认规则组', 'success');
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
    appendRuntimeLog('已导出 ruleset.yaml', 'success');
  };

  const handleRoutePreview = (match: RouteMatch) => {
    emitSceneEvent('route_preview', { outbound: match.outbound, label: match.domain });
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
      emitSceneEvent('firewall_sync');
      appendRuntimeLog(`更新 GCP 端点 ${newIp}`, 'success');
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '新地址与直连规则冲突';
      appendRuntimeLog(msg, 'warn');
      return msg;
    }
  };

  const handlePrecheckRotation = () => {
    if (!loggedIn || !selectedNode) {
      setLoginModalOpen(true);
      return;
    }
    setRotation((prev) => ({ ...prev, phase: 'checking', message: '预检中…' }));
    schedule(() => {
      setRotation((prev) => ({
        ...prev,
        phase: 'ready',
        previousIp: gcpIp,
        newIp: null,
        verifiedAt: nowTimeStr(),
        message: `${prev.instance} (${selectedLandingNode.zone ?? prev.zone}) · ${gcpIp} 可更换`,
      }));
      appendRuntimeLog(`GCP IP 预检通过 (${gcpIp})`, 'success');
    }, 450);
  };

  const handleApplyRotation = () => {
    const oldIp = gcpIp;
    emitSceneEvent('ip_rotate');
    void desktopBridge.invoke({
      type: 'rotateGcpIp',
      payload: { currentIp: oldIp, zone: selectedLandingNode.zone ?? rotation.zone },
    });
    setRotation((prev) => ({ ...prev, phase: 'rotating', message: '更换中…' }));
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
        message: `${oldIp} → ${nextIp}`,
      }));
      appendRuntimeLog(`更换 GCP IP：${oldIp} → ${nextIp}`, 'success');
    }, 600);
  };

  const handleLoginSubmit = (nextEmail: string, _password: string) => {
    setLoginModalOpen(false);
    setLoggedIn(true);
    setEmail(nextEmail);
    setNodes(DEMO_TYTY_NODES);
    if (!settings.selected_node) {
      setSettings((prev) => ({ ...prev, selected_node: DEMO_TYTY_NODES[0].name }));
    }
    appendRuntimeLog(`已登录 ${nextEmail}`, 'success');
    if (resumeAfterLogin) {
      setResumeAfterLogin(false);
      schedule(() => startConnection(), 120);
    }
  };

  const drawerTitle = useMemo(() => {
    if (activeSection === 'apps') return '入口 IP';
    if (activeSection === 'proxy') {
      return selectedNode ? `${selectedNode.provider} · ${activeAnchors.tyty.city}` : '节点详情';
    }
    if (activeSection === 'gcp') {
      return `${selectedLandingNode.provider} · ${activeAnchors.gcp.city}`;
    }
    if (activeSection === 'rulesets') return '分流规则';
    return '详情';
  }, [activeSection, selectedNode, selectedLandingNode, activeAnchors]);

  const siblingRelayNodes = useMemo(
    () => (selectedNode ? nodes.filter((n) => n.provider === selectedNode.provider) : []),
    [nodes, selectedNode],
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b1220] text-slate-100">
      {/* Full-Viewport Interactive Slate-Blue 3D Earth Globe */}
      <div className="absolute inset-0 z-0">
        <ProxyScene3D
          cameraMode={cameraMode}
          cameraRequestId={cameraRequestId}
          drawerOpen={drawerOpen}
          connectionStatus={connectionStatus}
          routePolicy={settings.route_policy}
          ruleset={ruleset}
          gcpGuardValid={gcpGuardValid}
          selectedNode={selectedNode}
          selectedLandingNode={selectedLandingNode}
          rememberedGeo={rememberedGeo}
          gcpIp={gcpIp}
          sceneEvent={sceneEvent}
          onSelectBuilding={handleSelectBuilding}
        />
      </div>

      {/* Minimalist Corner HUD */}
      <GameHud
        activeSection={activeSection}
        drawerOpen={drawerOpen}
        drawerTitle={drawerTitle}
        proxyMenuOpen={proxyMenuOpen}
        connectionStatus={connectionStatus}
        routePolicy={settings.route_policy}
        localPort={localPort}
        nodes={nodes}
        landingNodes={landingNodes}
        selectedNode={selectedNode}
        selectedLandingNode={selectedLandingNode}
        rememberedGeo={rememberedGeo}
        loggedIn={loggedIn}
        email={email}
        runtimeLogs={runtimeLogs}
        trafficLogs={trafficLogs}
        onToggleConnect={handleToggleConnect}
        onChangeRoutePolicy={handleChangeRoutePolicy}
        onOpenEntryDetail={handleOpenEntryDetail}
        onToggleProxyMenu={handleToggleProxyMenu}
        onCloseProxyMenu={handleCloseProxyMenu}
        onSelectProxyNode={handleSelectProxyNode}
        onOpenSection={handleOpenSection}
        onCloseDrawer={handleCloseDrawer}
        onOpenLogin={() => {
          setResumeAfterLogin(false);
          setLoginModalOpen(true);
        }}
        onClearLogs={() => {
          setRuntimeLogs([]);
          setTrafficLogs([]);
        }}
      >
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
            onRoutePreview={handleRoutePreview}
          />
        )}

        {activeSection === 'apps' && (
          <EntryIpDetailView
            localPort={localPort}
            localExit={LOCAL_DIRECT_EXIT}
            userGeo={activeAnchors.home}
            accessMode={settings.access_mode}
            connectionStatus={connectionStatus}
            processes={settings.app_processes}
            onChangeAccessMode={handleChangeAccessMode}
            onToggleConnect={handleToggleConnect}
            onSaveProcesses={handleSaveProcesses}
            onOpenProcessPicker={() => setProcessPickerOpen(true)}
          />
        )}

        {activeSection === 'proxy' && selectedNode && (
          <ProxyNodeDetailView
            node={selectedNode}
            siblingNodes={siblingRelayNodes}
            geo={activeAnchors.tyty}
            connectionStatus={connectionStatus}
            rememberedGeo={rememberedGeo}
            onSelectNode={handleSelectProxyNode}
            onToggleConnect={handleToggleConnect}
          />
        )}

        {activeSection === 'gcp' && (
          <GcpSecurityView
            landingNode={selectedLandingNode}
            landingNodes={landingNodes}
            geo={activeAnchors.gcp}
            gcpIp={gcpIp}
            connectionStatus={connectionStatus}
            firewall={firewall}
            rotation={rotation}
            securityLayers={securityLayers}
            onSelectLandingNode={handleSelectProxyNode}
            onToggleConnect={handleToggleConnect}
            onSaveEndpoint={handleSaveEndpoint}
            onManualSync={handleManualSync}
            onPrecheckRotation={handlePrecheckRotation}
            onApplyRotation={handleApplyRotation}
          />
        )}
      </GameHud>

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
            emitSceneEvent('route_switch');
            appendRuntimeLog(`导入规则组：${imported.name}`, 'success');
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
