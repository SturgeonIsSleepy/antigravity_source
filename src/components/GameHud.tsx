import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Maximize2,
  Minimize2,
  Power,
  Server,
  Shield,
  SlidersHorizontal,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  ConnectionStatus,
  NavSection,
  RememberedGeoState,
  RoutePolicy,
  RuntimeLogEntry,
  TrafficLogEntry,
  TytyNode,
} from '../types/proxy';
import { NODE_GEO_MAP, groupProxyNodesByProvider } from '../core/geoRoutes';

interface GameHudProps {
  activeSection: NavSection | null;
  drawerOpen: boolean;
  drawerTitle: string;
  proxyMenuOpen: boolean;
  connectionStatus: ConnectionStatus;
  routePolicy: RoutePolicy;
  localPort: number;
  nodes: TytyNode[];
  landingNodes: TytyNode[];
  selectedNode: TytyNode | null;
  selectedLandingNode: TytyNode | null;
  rememberedGeo: RememberedGeoState;
  loggedIn: boolean;
  email: string;
  runtimeLogs: RuntimeLogEntry[];
  trafficLogs: TrafficLogEntry[];
  onToggleConnect: () => void;
  onChangeRoutePolicy: (policy: RoutePolicy) => void;
  onOpenEntryDetail: () => void;
  onToggleProxyMenu: () => void;
  onCloseProxyMenu: () => void;
  onSelectProxyNode: (node: TytyNode) => void;
  onOpenSection: (section: 'rulesets' | 'apps' | 'proxy' | 'gcp') => void;
  onCloseDrawer: () => void;
  onOpenLogin: () => void;
  onClearLogs: () => void;
  children: React.ReactNode;
}

const POLICIES: Array<{ id: RoutePolicy; label: string }> = [
  { id: 'split', label: '分流' },
  { id: 'chain', label: '链式' },
  { id: 'tyty', label: '仅代理' },
  { id: 'direct', label: '直连' },
];

interface UnifiedLogItem {
  id: string;
  kind: 'traffic' | 'op';
  time: string;
  tag: string;
  text: string;
  tone: 'normal' | 'accent' | 'warn';
}

export const GameHud: React.FC<GameHudProps> = ({
  activeSection,
  drawerOpen,
  drawerTitle,
  proxyMenuOpen,
  connectionStatus,
  routePolicy,
  localPort,
  nodes,
  landingNodes,
  selectedNode,
  selectedLandingNode,
  rememberedGeo,
  loggedIn,
  email,
  runtimeLogs,
  trafficLogs,
  onToggleConnect,
  onChangeRoutePolicy,
  onOpenEntryDetail,
  onToggleProxyMenu,
  onCloseProxyMenu,
  onSelectProxyNode,
  onOpenSection,
  onCloseDrawer,
  onOpenLogin,
  onClearLogs,
  children,
}) => {
  const [copiedIp, setCopiedIp] = useState(false);
  const [logFilter, setLogFilter] = useState<'all' | 'traffic' | 'op'>('all');
  const [logSize, setLogSize] = useState<'collapsed' | 'compact' | 'expanded'>('compact');

  const providerGroups = useMemo(
    () => groupProxyNodesByProvider(nodes, landingNodes),
    [nodes, landingNodes],
  );

  const [activeProvider, setActiveProvider] = useState<string>(
    selectedNode?.provider ?? providerGroups[0]?.provider ?? 'Tyty',
  );

  // Sync default highlighted provider when opening menu
  useEffect(() => {
    if (!proxyMenuOpen) return;
    if (providerGroups.some((g) => g.provider === activeProvider)) return;
    setActiveProvider(selectedNode?.provider ?? providerGroups[0]?.provider ?? 'Tyty');
  }, [proxyMenuOpen, providerGroups, activeProvider, selectedNode]);

  const activeGroup = useMemo(
    () => providerGroups.find((g) => g.provider === activeProvider) ?? providerGroups[0] ?? null,
    [providerGroups, activeProvider],
  );

  const isConnected = connectionStatus === 'connected';
  const isBusy = connectionStatus === 'connecting' || connectionStatus === 'disconnecting';
  const isEntryActive = drawerOpen && activeSection === 'apps';
  const isProxyDetailActive = drawerOpen && (activeSection === 'proxy' || activeSection === 'gcp');

  const handleCopyEntryIp = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(`127.0.0.1:${localPort}`);
    setCopiedIp(true);
    window.setTimeout(() => setCopiedIp(false), 1400);
  };

  const unifiedLogs = useMemo<UnifiedLogItem[]>(() => {
    const ops: UnifiedLogItem[] = runtimeLogs.map((r) => ({
      id: r.id,
      kind: 'op',
      time: r.timestamp,
      tag: '操作',
      text: r.message,
      tone: r.level === 'warn' || r.level === 'error' ? 'warn' : r.level === 'success' ? 'accent' : 'normal',
    }));
    const traffic: UnifiedLogItem[] = trafficLogs.map((t) => ({
      id: t.id,
      kind: 'traffic',
      time: t.timestamp.length >= 19 ? t.timestamp.slice(11, 19) : t.timestamp,
      tag: t.outboundTag ? t.outboundTag.toUpperCase() : t.category.toUpperCase(),
      text: `${t.target}${t.process ? ` · ${t.process}` : ''}`,
      tone: t.category === 'reject' ? 'warn' : t.category === 'outbound' ? 'accent' : 'normal',
    }));

    const combined =
      logFilter === 'op'
        ? ops
        : logFilter === 'traffic'
          ? traffic
          : [...ops.slice(0, 40), ...traffic.slice(0, 60)].sort((a, b) =>
              b.time.localeCompare(a.time),
            );
    return combined.slice(0, 80);
  }, [runtimeLogs, trafficLogs, logFilter]);

  return (
    <div className="pointer-events-none fixed inset-0 z-10">
      {/* ================================================================
          TOP-LEFT: Minimal Brand + Connection Power
         ================================================================ */}
      <div className="pointer-events-auto fixed top-4 left-4 z-20 flex items-center gap-2 rounded-xl border border-slate-500/25 bg-[#0e1726]/92 px-3 py-2 shadow-xl">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-700/80 text-blue-300">
          <Shield className="h-3.5 w-3.5" strokeWidth={2.2} />
        </div>
        <span className="font-display text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap pr-1">
          Proxy Desktop
        </span>

        <button
          type="button"
          onClick={onToggleConnect}
          disabled={isBusy}
          className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
            isConnected
              ? 'bg-blue-500/20 text-blue-200 border border-blue-400/40 hover:bg-blue-500/30'
              : 'bg-blue-600 text-white hover:bg-blue-500'
          }`}
        >
          <Power className="h-3.5 w-3.5" />
          <span>{isConnected ? '断开' : isBusy ? '处理中' : '连接'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenLogin}
          aria-label={loggedIn ? `账号 ${email}` : '登录账号'}
          title={loggedIn ? email : '登录账号'}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-700/50 hover:text-slate-100 transition-colors"
        >
          <User className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* ================================================================
          TOP-RIGHT: 分流 (Route Policy Switcher + Rules Button)
         ================================================================ */}
      <div className="pointer-events-auto fixed top-4 right-4 z-20 flex items-center gap-1.5 rounded-xl border border-slate-500/25 bg-[#0e1726]/92 p-1.5 shadow-xl">
        <div role="radiogroup" aria-label="分流策略" className="flex items-center gap-1">
          {POLICIES.map((pol) => {
            const active = routePolicy === pol.id;
            return (
              <button
                key={pol.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChangeRoutePolicy(pol.id)}
                className={`h-7 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-700/50 hover:text-white'
                }`}
              >
                {pol.label}
              </button>
            );
          })}
        </div>

        <div className="h-4 w-px bg-slate-600/40 mx-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={() => {
            if (drawerOpen && activeSection === 'rulesets') {
              onCloseDrawer();
            } else {
              onOpenSection('rulesets');
            }
          }}
          className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
            drawerOpen && activeSection === 'rulesets'
              ? 'bg-slate-700 text-blue-200 border border-blue-400/40'
              : 'text-slate-300 hover:bg-slate-700/50 hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>规则</span>
        </button>
      </div>

      {/* ================================================================
          BOTTOM-LEFT: Minimal Dock — ONLY 入口 IP (focus House + details)
                       & 代理 (Providers -> Specific Nodes -> Focus + Details)
         ================================================================ */}
      <div className="pointer-events-auto fixed bottom-4 left-4 z-20 flex items-end gap-2">
        {/* 1. 入口 IP -> Click directly focuses House & opens Entry IP Detail Drawer */}
        <div
          className={`flex items-center rounded-xl border shadow-xl overflow-hidden transition-colors ${
            isEntryActive
              ? 'border-blue-400/65 bg-[#132036]/96'
              : 'border-slate-500/25 bg-[#0e1726]/92 hover:border-slate-400/40'
          }`}
        >
          <button
            type="button"
            onClick={onOpenEntryDetail}
            aria-expanded={isEntryActive}
            className="flex h-10 items-center gap-2.5 px-3.5 text-xs hover:bg-slate-800/50 transition-colors whitespace-nowrap"
          >
            <span className={isEntryActive ? 'text-blue-300 font-medium' : 'text-slate-400 font-medium'}>
              入口 IP
            </span>
            <span className="font-mono text-slate-100 tabular-nums">127.0.0.1:{localPort}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyEntryIp}
            aria-label="复制入口 IP"
            className="flex h-10 w-8 items-center justify-center border-l border-slate-600/30 text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 transition-colors"
          >
            {copiedIp ? <Check className="h-3.5 w-3.5 text-blue-300" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* 2. 代理 (Expand upward: Provider List -> Concrete Nodes -> Focus & Node Detail) */}
        <div className="relative">
          {proxyMenuOpen && (
            <div
              role="dialog"
              aria-label="选择代理归属商与节点"
              className="absolute bottom-full left-0 mb-2 w-[min(452px,calc(100vw-32px))] overflow-hidden rounded-xl border border-slate-500/30 bg-[#0e1726]/96 shadow-2xl"
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-700/50 bg-[#121e31]">
                <span className="text-xs font-medium text-slate-200">归属商与节点</span>
                <button
                  type="button"
                  onClick={onCloseProxyMenu}
                  aria-label="关闭代理菜单"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-700/60 hover:text-slate-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {providerGroups.length === 0 ? (
                <div className="p-3">
                  <button
                    type="button"
                    onClick={() => {
                      onCloseProxyMenu();
                      onOpenLogin();
                    }}
                    className="w-full rounded-lg px-3 py-2.5 text-left text-xs text-blue-300 hover:bg-slate-800/80"
                  >
                    登录获取代理节点
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-[136px_1fr] divide-x divide-slate-700/50">
                  {/* Left Column: 归属商 (Providers) */}
                  <div
                    role="tablist"
                    aria-label="代理归属商"
                    className="p-1.5 space-y-1 bg-[#0b1320]/70"
                  >
                    {providerGroups.map((group) => {
                      const active = activeGroup?.provider === group.provider;
                      return (
                        <button
                          key={group.provider}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveProvider(group.provider)}
                          className={`flex w-full items-center justify-between gap-1.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                            active
                              ? 'bg-blue-600/25 text-white border border-blue-400/40'
                              : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold">{group.provider}</div>
                            <div className="text-[10px] text-slate-400 tabular-nums">
                              {group.role === 'landing' ? '落地' : '中转'} · {group.nodes.length}
                            </div>
                          </div>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                        </button>
                      );
                    })}
                  </div>

                  {/* Right Column: 具体节点 (Concrete Nodes of Selected Provider) */}
                  <div
                    role="tabpanel"
                    aria-label={`${activeGroup?.provider ?? ''} 节点列表`}
                    className="max-h-64 overflow-y-auto p-1.5 space-y-0.5"
                  >
                    {activeGroup?.nodes.map((node) => {
                      const active =
                        node.role === 'landing'
                          ? selectedLandingNode?.id === node.id
                          : selectedNode?.id === node.id;
                      const isFirst =
                        node.role === 'relay' &&
                        rememberedGeo.hasConnectedOnce &&
                        rememberedGeo.firstNodeId === node.id;
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => onSelectProxyNode(node)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                            active
                              ? 'bg-blue-600/25 text-white border border-blue-400/40'
                              : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {node.role === 'landing' ? (
                              <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-300/80" />
                            ) : (
                              <Server className="h-3.5 w-3.5 shrink-0 text-blue-300/80" />
                            )}
                            <div className="min-w-0">
                              <div className="truncate font-medium">{node.name}</div>
                              <div className="truncate font-mono text-[10px] text-slate-400 tabular-nums">
                                {node.exitIp}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px] tabular-nums">
                            {isFirst && <span className="text-blue-300 text-[10px]">记忆</span>}
                            <span className="text-slate-400">{node.latencyMs}ms</span>
                            {active && <Check className="h-3.5 w-3.5 text-blue-300" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onToggleProxyMenu}
            aria-expanded={proxyMenuOpen}
            className={`flex h-10 items-center gap-2.5 rounded-xl border px-3.5 text-xs shadow-xl transition-colors whitespace-nowrap ${
              proxyMenuOpen || isProxyDetailActive
                ? 'border-blue-400/65 bg-[#132036]/96 text-white'
                : 'border-slate-500/25 bg-[#0e1726]/92 text-slate-200 hover:border-slate-400/40'
            }`}
          >
            <span className={isProxyDetailActive ? 'text-blue-300 font-medium' : 'text-slate-400 font-medium'}>
              代理
            </span>
            <span className="max-w-[175px] truncate font-medium text-slate-100">
              {selectedNode
                ? `${selectedNode.provider} · ${NODE_GEO_MAP[selectedNode.id]?.city ?? selectedNode.exitCity}`
                : '选择节点'}
            </span>
            {selectedNode && (
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {selectedNode.latencyMs}ms
              </span>
            )}
            {proxyMenuOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>
        </div>
      </div>

      {/* ================================================================
          BOTTOM-RIGHT: Unified Logs (Traffic + Operations)
         ================================================================ */}
      {!drawerOpen && (
        <section
          aria-label="运行与流量日志"
          className={`pointer-events-auto fixed bottom-4 right-4 z-20 flex flex-col overflow-hidden rounded-xl border border-slate-500/25 bg-[#0e1726]/92 shadow-xl transition-all duration-150 ${
            logSize === 'expanded'
              ? 'w-[min(520px,calc(100vw-32px))] h-[360px]'
              : logSize === 'compact'
                ? 'w-[min(370px,calc(100vw-32px))] h-[176px]'
                : 'w-[240px] h-10'
          }`}
        >
          <div className="flex h-10 shrink-0 items-center justify-between gap-2 px-3 border-b border-slate-700/50">
            <div className="flex items-center gap-1">
              <span className="text-xs font-medium text-slate-200 mr-1 whitespace-nowrap">日志</span>
              {logSize !== 'collapsed' &&
                (
                  [
                    ['all', '全部'],
                    ['traffic', '流量'],
                    ['op', '操作'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setLogFilter(id)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      logFilter === id
                        ? 'bg-slate-700 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
            </div>

            <div className="flex items-center gap-1">
              {logSize !== 'collapsed' && (
                <button
                  type="button"
                  onClick={onClearLogs}
                  aria-label="清空日志"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-700/60 hover:text-slate-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setLogSize((s) => (s === 'expanded' ? 'compact' : s === 'compact' ? 'expanded' : 'compact'))
                }
                aria-label={logSize === 'expanded' ? '恢复默认日志高度' : '放大日志面板'}
                className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-700/60 hover:text-slate-200"
              >
                {logSize === 'expanded' ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setLogSize((s) => (s === 'collapsed' ? 'compact' : 'collapsed'))}
                aria-label={logSize === 'collapsed' ? '展开日志' : '折叠日志'}
                className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-700/60 hover:text-slate-200"
              >
                {logSize === 'collapsed' ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {logSize !== 'collapsed' && (
            <div className="flex-1 overflow-y-auto px-3 py-2 font-mono text-[11px] space-y-1.5">
              {unifiedLogs.length === 0 ? (
                <div className="py-8 text-center font-sans text-xs text-slate-500">暂无记录</div>
              ) : (
                unifiedLogs.map((item) => (
                  <div key={item.id} className="flex items-start gap-2 leading-snug">
                    <span className="shrink-0 text-slate-500 tabular-nums">{item.time}</span>
                    <span
                      className={`shrink-0 font-semibold ${
                        item.tone === 'warn'
                          ? 'text-slate-300'
                          : item.tone === 'accent'
                            ? 'text-blue-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {item.tag}
                    </span>
                    <span className="min-w-0 truncate text-slate-300">{item.text}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      )}

      {/* ================================================================
          RIGHT SLIDE-IN DETAIL DRAWER (Auto-Overview on Close)
         ================================================================ */}
      {drawerOpen && activeSection && (
        <aside
          aria-label={drawerTitle}
          className="pointer-events-auto fixed top-[68px] right-4 bottom-4 z-30 flex w-[min(450px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-slate-500/25 bg-[#0e1726]/96 shadow-2xl"
        >
          <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-700/50 bg-[#121e31] px-4">
            <h2 className="font-display text-sm font-semibold text-slate-100 truncate">
              {drawerTitle}
            </h2>
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="关闭面板并返回全览"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-700/60 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">{children}</div>
        </aside>
      )}
    </div>
  );
};
