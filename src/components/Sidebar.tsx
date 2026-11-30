import React from 'react';
import {
  Activity,
  AppWindow,
  Globe,
  LogOut,
  Moon,
  Route,
  ScrollText,
  ShieldCheck,
  Sun,
  User,
  X,
} from 'lucide-react';
import type { ConnectionStatus, NavSection } from '../types/proxy';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  connectionStatus: ConnectionStatus;
  loggedIn: boolean;
  email: string;
  onOpenLogin: () => void;
  onLogout: () => void;
  darkMode: boolean;
  onToggleTheme: () => void;
  ruleCount: number;
  appCount: number;
  trafficCount: number;
  gcpGuardValid: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: '总览与连接', icon: Activity },
  { id: 'exits', label: '出口探测', icon: Globe },
  { id: 'rulesets', label: '分流规则组', icon: Route },
  { id: 'apps', label: '分应用白名单', icon: AppWindow },
  { id: 'gcp', label: 'GCP 与安全', icon: ShieldCheck },
  { id: 'traffic', label: '流量日志', icon: ScrollText },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  connectionStatus,
  loggedIn,
  email,
  onOpenLogin,
  onLogout,
  darkMode,
  onToggleTheme,
  ruleCount,
  appCount,
  trafficCount,
  gcpGuardValid,
  mobileOpen,
  onCloseMobile,
}) => {
  const statusMeta: Record<ConnectionStatus, { text: string; color: string }> = {
    connected: { text: '已连接', color: 'text-emerald-600 dark:text-emerald-400' },
    connecting: { text: '正在连接', color: 'text-amber-600 dark:text-amber-400' },
    disconnecting: { text: '正在断开', color: 'text-amber-600 dark:text-amber-400' },
    disconnected: { text: '未连接', color: 'text-slate-500 dark:text-slate-400' },
    error: { text: '连接失败', color: 'text-red-600 dark:text-red-400' },
  };

  const countFor = (id: NavSection): string | null => {
    if (id === 'rulesets') return String(ruleCount);
    if (id === 'apps') return String(appCount);
    if (id === 'traffic') return String(trafficCount);
    return null;
  };

  const content = (
    <div className="flex h-full flex-col bg-white dark:bg-[#0E1420] border-r border-slate-200 dark:border-white/[0.07]">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-white/[0.07]">
        <div className="flex items-center gap-3 min-w-0">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0 text-emerald-600 dark:text-emerald-400"
          >
            <rect
              x="2.25"
              y="2.25"
              width="19.5"
              height="19.5"
              rx="5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeOpacity="0.35"
            />
            <path
              d="M6.5 15.5L10.5 8.5H17.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M14.5 6L17.5 8.5L14.5 11"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="6.5" cy="15.5" r="1.75" fill="currentColor" />
            <circle cx="11.5" cy="15.5" r="1.5" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <span className="font-display text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Proxy Desktop
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="关闭导航菜单"
          className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/[0.06]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="主导航" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          const badge = countFor(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`group flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                active
                  ? 'bg-slate-900/[0.06] text-slate-950 dark:bg-white/[0.08] dark:text-white'
                  : 'text-slate-600 hover:bg-slate-900/[0.03] hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    active
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                  }`}
                />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </span>
              {badge !== null && (
                <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Summary & Account */}
      <div className="border-t border-slate-200 dark:border-white/[0.07] p-4 space-y-3">
        {/* Compact state summary — unboxed typography */}
        <div className="space-y-1.5 px-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">代理状态</span>
            <span className={`font-medium ${statusMeta[connectionStatus].color}`}>
              {statusMeta[connectionStatus].text}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">防直连 GCP</span>
            <span
              className={`font-medium ${
                gcpGuardValid
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {gcpGuardValid ? '5 层已就绪' : '地址待修正'}
            </span>
          </div>
        </div>

        <div className="h-px bg-slate-200 dark:bg-white/[0.07]" />

        {/* Tyty Account */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenLogin}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
              <User className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                {loggedIn ? email : 'Tyty 未登录'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {loggedIn ? '点击切换账号' : '点击登录订阅'}
              </div>
            </div>
          </button>
          {loggedIn && (
            <button
              type="button"
              onClick={onLogout}
              aria-label="退出 Tyty 账号"
              title="退出 Tyty 账号"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Theme Switch */}
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-white/[0.08] px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
        >
          <span>{darkMode ? '切换浅色界面' : '切换深色界面'}</span>
          {darkMode ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-slate-500" />}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-[252px] lg:shrink-0">{content}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="关闭侧边栏遮罩"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
          />
          <aside className="relative z-10 w-[272px] max-w-[82vw] h-full shadow-2xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
};
