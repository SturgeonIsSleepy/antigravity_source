import React, { useState } from 'react';
import {
  Activity,
  AppWindow,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Eye,
  EyeOff,
  GitBranch,
  Globe,
  LayoutDashboard,
  Moon,
  Orbit,
  PanelRightClose,
  PanelRightOpen,
  Power,
  Radar,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sun,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ConnectionStatus,
  GcpQuota,
  NavSection,
  RoutePolicy,
  TytyNode,
  TytyQuota,
} from '../types/proxy';
import { CAMERA_SHOTS, type CameraMode } from '../core/cameraRig';
import { GIB } from '../core/rulesetEngine';

function formatGiB(bytes: number): string {
  return `${(bytes / GIB).toFixed(1)} GiB`;
}

interface GameHudProps {
  activeSection: NavSection;
  cameraMode: CameraMode;
  drawerOpen: boolean;
  zenMode: boolean;
  darkMode: boolean;
  soundEnabled: boolean;
  connectionStatus: ConnectionStatus;
  routePolicy: RoutePolicy;
  localPort: number;
  selectedNode: TytyNode | null;
  loggedIn: boolean;
  email: string;
  tytyQuota: TytyQuota | null;
  gcpQuota: GcpQuota | null;
  gcpGuardValid: boolean;
  probingExits: boolean;
  ruleCount: number;
  appCount: number;
  trafficCount: number;
  notice: { text: string; tone: 'neutral' | 'success' | 'warn' };
  onSelectStation: (section: NavSection, toggleDrawerIfActive?: boolean) => void;
  onSetCameraMode: (mode: CameraMode) => void;
  onResetOverviewCamera: () => void;
  onToggleDrawer: () => void;
  onCloseDrawer: () => void;
  onToggleZen: () => void;
  onToggleTheme: () => void;
  onToggleSound: () => void;
  onToggleConnect: () => void;
  onProbeExits: () => void;
  onChangeRoutePolicy: (policy: RoutePolicy) => void;
  onOpenLogin: () => void;
  children: React.ReactNode;
}

const STATION_TABS: Array<{
  id: NavSection;
  code: string;
  shortLabel: string;
  fullLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', code: '01', shortLabel: '总览', fullLabel: '总览与连接', icon: LayoutDashboard },
  { id: 'exits', code: '02', shortLabel: '出口', fullLabel: '出口探测', icon: Globe },
  { id: 'rulesets', code: '03', shortLabel: '规则', fullLabel: '分流规则组', icon: GitBranch },
  { id: 'apps', code: '04', shortLabel: '应用', fullLabel: '分应用白名单', icon: AppWindow },
  { id: 'gcp', code: '05', shortLabel: '护盾', fullLabel: 'GCP 与安全', icon: ShieldCheck },
  { id: 'traffic', code: '06', shortLabel: '流量', fullLabel: '流量日志', icon: Activity },
];

const QUICK_POLICIES: Array<{ id: RoutePolicy; label: string }> = [
  { id: 'split', label: '规则分流' },
  { id: 'chain', label: '全局链式' },
  { id: 'tyty', label: '仅 Tyty' },
  { id: 'direct', label: '全局直连' },
];

export const GameHud: React.FC<GameHudProps> = ({
  activeSection,
  cameraMode,
  drawerOpen,
  zenMode,
  darkMode,
  soundEnabled,
  connectionStatus,
  routePolicy,
  localPort,
  selectedNode,
  loggedIn,
  email,
  tytyQuota,
  gcpQuota,
  gcpGuardValid,
  probingExits,
  ruleCount,
  appCount,
  trafficCount,
  notice,
  onSelectStation,
  onSetCameraMode,
  onResetOverviewCamera,
  onToggleDrawer,
  onCloseDrawer,
  onToggleZen,
  onToggleTheme,
  onToggleSound,
  onToggleConnect,
  onProbeExits,
  onChangeRoutePolicy,
  onOpenLogin,
  children,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);

  const currentShot = CAMERA_SHOTS[cameraMode];
  const activeTabMeta = STATION_TABS.find((t) => t.id === activeSection) ?? STATION_TABS[0];

  const handleCopyEndpoint = () => {
    void navigator.clipboard?.writeText(`127.0.0.1:${localPort}`);
    setCopiedEndpoint(true);
    window.setTimeout(() => setCopiedEndpoint(false), 1400);
  };

  const statusText =
    connectionStatus === 'connected'
      ? '已连接'
      : connectionStatus === 'connecting'
        ? '连接中'
        : connectionStatus === 'disconnecting'
          ? '断开中'
          : connectionStatus === 'error'
            ? '异常'
            : '待机';

  const statusAccentClass =
    connectionStatus === 'connected'
      ? 'text-emerald-600 dark:text-emerald-400'
      : connectionStatus === 'connecting' || connectionStatus === 'disconnecting'
        ? 'text-amber-600 dark:text-amber-400'
        : connectionStatus === 'error'
          ? 'text-red-600 dark:text-red-400'
          : 'text-slate-500 dark:text-slate-400';

  const getTabBadge = (id: NavSection): string | null => {
    if (id === 'rulesets') return String(ruleCount);
    if (id === 'apps') return String(appCount);
    if (id === 'traffic') return String(trafficCount);
    if (id === 'gcp') return gcpGuardValid ? '5/5' : '!';
    return null;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* ================================================================
          1. MINIMAL TOP COMMAND HUD BAR (Unobstructed 3D Center)
         ================================================================ */}
      <header className="flex items-start justify-between gap-3 p-3 sm:p-4">
        {/* Top-Left Brand & Camera Shot Telemetry */}
        {!zenMode ? (
          <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-slate-300/85 dark:border-white/[0.12] bg-white/94 dark:bg-[#0B111C]/92 px-3.5 py-2 shadow-xl">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 dark:bg-emerald-500 text-white dark:text-[#041C13]">
              <Shield className="h-4 w-4" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-bold tracking-tight text-slate-950 dark:text-white whitespace-nowrap">
                  Proxy Desktop
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                  /
                </span>
                <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  {currentShot.code} {currentShot.label}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span className={`font-semibold ${statusAccentClass}`}>{statusText}</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={handleCopyEndpoint}
                  className="inline-flex items-center gap-1 font-mono text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                  title="点击复制本地混合代理端点"
                >
                  <span>127.0.0.1:{localPort}</span>
                  {copiedEndpoint ? (
                    <Check className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <Copy className="h-3 w-3 opacity-70" />
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div />
        )}

        {/* Top-Center Compact Event Notice (Desktop only, non-blocking) */}
        {!zenMode && !drawerOpen && (
          <div className="hidden xl:flex pointer-events-none items-center rounded-lg border border-slate-300/75 dark:border-white/[0.1] bg-white/90 dark:bg-[#0B111C]/88 px-3.5 py-1.5 shadow-md max-w-[420px]">
            <span
              className={`truncate text-xs ${
                notice.tone === 'warn'
                  ? 'text-amber-700 dark:text-amber-300'
                  : notice.tone === 'success'
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {notice.text}
            </span>
          </div>
        )}

        {/* Top-Right Tactical Action Cluster */}
        <div className="pointer-events-auto flex items-center gap-2">
          {!zenMode && (
            <div className="flex items-center gap-1 rounded-xl border border-slate-300/85 dark:border-white/[0.12] bg-white/94 dark:bg-[#0B111C]/92 p-1 shadow-xl">
              {connectionStatus === 'connected' && (
                <button
                  type="button"
                  onClick={onProbeExits}
                  disabled={probingExits}
                  title="扫描全链路 IPPure 出口纯净度"
                  className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
                >
                  <Radar className={`h-3.5 w-3.5 text-sky-500 ${probingExits ? 'animate-spin' : ''}`} />
                  <span>探测出口</span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleSound}
                aria-label={soundEnabled ? '关闭交互音效' : '开启交互音效'}
                title={soundEnabled ? '音效已开启' : '音效已静音'}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors"
              >
                {soundEnabled ? (
                  <Volume2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={darkMode ? '切换浅色建筑风格' : '切换暗夜战术风格'}
                title={darkMode ? '切换浅色主题' : '切换深色主题'}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={onOpenLogin}
                title={loggedIn ? `已登录 ${email}` : '登录 Tyty 账号'}
                className="hidden md:inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
              >
                <User className="h-3.5 w-3.5" />
                <span className="max-w-[110px] truncate">{loggedIn ? email.split('@')[0] : '登录 Tyty'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleZen}
                aria-label="进入纯粹 3D 漫游模式"
                title="隐藏界面，纯粹欣赏 3D 场景 (快捷键 H)"
                className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">漫游</span>
              </button>

              <button
                type="button"
                onClick={onToggleConnect}
                disabled={connectionStatus === 'connecting' || connectionStatus === 'disconnecting'}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  connectionStatus === 'connected'
                    ? 'bg-red-500/15 text-red-700 border border-red-500/35 hover:bg-red-500/25 dark:text-red-300 dark:border-red-400/35'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13] dark:hover:bg-emerald-400'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                <span>
                  {connectionStatus === 'connected'
                    ? '断开连接'
                    : connectionStatus === 'connecting'
                      ? '连接中…'
                      : '建立连接'}
                </span>
              </button>
            </div>
          )}

          {zenMode && (
            <button
              type="button"
              onClick={onToggleZen}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300/85 dark:border-white/[0.16] bg-white/94 dark:bg-[#0B111C]/92 px-3.5 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-xl hover:border-emerald-500 transition-colors"
            >
              <Eye className="h-3.5 w-3.5 text-emerald-500" />
              <span>退出漫游 (H)</span>
            </button>
          )}
        </div>
      </header>

      {/* ================================================================
          2. SLIDE-IN FUNCTIONAL CONSOLE DRAWER (Right Side, Zero Blur)
         ================================================================ */}
      {!zenMode && drawerOpen && (
        <aside
          aria-label={`${activeTabMeta.fullLabel} 控制台`}
          className="pointer-events-auto fixed top-[72px] right-3 sm:right-4 bottom-[126px] z-20 flex w-[min(650px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-slate-300/90 dark:border-white/[0.12] bg-[#F6F8FB]/96 dark:bg-[#0B111C]/95 shadow-2xl"
        >
          {/* Drawer Header */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#101826] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {activeTabMeta.code}
              </span>
              <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white truncate">
                {activeTabMeta.fullLabel}
              </h2>
              <span className="hidden sm:inline text-xs text-slate-400 dark:text-slate-500 truncate">
                · {currentShot.subtitle}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onSetCameraMode(activeSection)}
                title="将 3D 镜头重新聚焦到当前站点"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 dark:border-white/[0.1] px-2 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
              >
                <Compass className="h-3 w-3 text-sky-500" />
                <span className="hidden sm:inline">聚焦镜头</span>
              </button>
              <button
                type="button"
                onClick={onCloseDrawer}
                aria-label="收起控制台面板"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 dark:border-white/[0.1] px-2 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
              >
                <X className="h-3.5 w-3.5" />
                <span>收起</span>
              </button>
            </div>
          </div>

          {/* Drawer Body — Full existing views */}
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">{children}</div>
        </aside>
      )}

      {/* ================================================================
          3. COLLAPSIBLE BOTTOM COMMAND DOCK (3D Camera + Instant Controls)
         ================================================================ */}
      {!zenMode && (
        <footer className="pointer-events-none flex flex-col items-center px-3 pb-3 sm:pb-4">
          {/* Collapse / Expand Handle Tab */}
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            aria-label={dockCollapsed ? '展开底部指挥栏' : '收起底部指挥栏'}
            className="pointer-events-auto mb-1 inline-flex h-6 items-center gap-1 rounded-t-lg border border-b-0 border-slate-300/85 dark:border-white/[0.12] bg-white/94 dark:bg-[#0B111C]/92 px-3 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shadow"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>展开指挥栏</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>收起指挥栏</span>
              </>
            )}
          </button>

          {!dockCollapsed && (
            <div className="pointer-events-auto w-full max-w-[min(980px,96vw)] rounded-2xl border border-slate-300/90 dark:border-white/[0.12] bg-white/94 dark:bg-[#0B111C]/93 px-3 py-2.5 shadow-2xl">
              {/* Row 1: 6 Camera Stations + Orbit/Reset + Drawer Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <nav aria-label="3D 站点与运镜切换" className="flex flex-wrap items-center gap-1">
                  {STATION_TABS.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeSection === tab.id && drawerOpen;
                    const cameraFocused = cameraMode === tab.id;
                    const badge = getTabBadge(tab.id);
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => onSelectStation(tab.id, true)}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-[#041C13] font-semibold'
                            : cameraFocused
                              ? 'border border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="hidden sm:inline font-mono text-[10px] opacity-75">
                          {tab.code}
                        </span>
                        <span>{tab.shortLabel}</span>
                        {badge && (
                          <span
                            className={`hidden md:inline font-mono text-[10px] tabular-nums ${
                              active ? 'opacity-90' : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                {/* Camera Mode & Drawer Toggle Buttons */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onSetCameraMode(cameraMode === 'cinematic' ? 'overview' : 'cinematic')
                    }
                    title="电影轨道自动环绕巡检"
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      cameraMode === 'cinematic'
                        ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <Orbit className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">环绕</span>
                  </button>

                  <button
                    type="button"
                    onClick={onResetOverviewCamera}
                    title="重置全景镜头 (R)"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]"
                    aria-label="重置全景镜头"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={onToggleDrawer}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-100/80 dark:bg-white/[0.06] px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/[0.12] transition-colors whitespace-nowrap"
                  >
                    {drawerOpen ? (
                      <>
                        <PanelRightClose className="h-3.5 w-3.5" />
                        <span>收起面板</span>
                      </>
                    ) : (
                      <>
                        <PanelRightOpen className="h-3.5 w-3.5 text-emerald-500" />
                        <span>展开面板</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Row 2: Compact Instant Proxy Telemetry & Route Switch Strip */}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-white/[0.07] pt-2 text-[11px]">
                {/* Quick Route Policy Switch */}
                <div className="flex items-center gap-1">
                  <span className="hidden sm:inline text-slate-400 dark:text-slate-500 mr-1">
                    出站策略
                  </span>
                  {QUICK_POLICIES.map((pol) => {
                    const active = routePolicy === pol.id;
                    return (
                      <button
                        key={pol.id}
                        type="button"
                        onClick={() => onChangeRoutePolicy(pol.id)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-white/[0.15] dark:text-white'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {pol.label}
                      </button>
                    );
                  })}
                </div>

                {/* Live Node & Dual Quota Micro-Telemetry */}
                <div className="hidden md:flex items-center gap-3 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {selectedNode && (
                    <span>
                      节点{' '}
                      <strong className="font-sans font-medium text-slate-800 dark:text-slate-200">
                        {selectedNode.name}
                      </strong>{' '}
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {selectedNode.latencyMs}ms
                      </span>
                    </span>
                  )}
                  {tytyQuota && (
                    <span>
                      Tyty 余{' '}
                      <span className="text-slate-800 dark:text-slate-200">
                        {formatGiB(tytyQuota.left)}
                      </span>
                    </span>
                  )}
                  {gcpQuota && (
                    <span>
                      GCP{' '}
                      <span className="text-slate-800 dark:text-slate-200">
                        {formatGiB(gcpQuota.used)}
                      </span>{' '}
                      / 170 GiB
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </footer>
      )}
    </div>
  );
};
