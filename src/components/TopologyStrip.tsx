import React from 'react';
import { ChevronRight, Lock, Monitor, Network, Server, Shield } from 'lucide-react';
import type { AccessMode, ConnectionStatus, RoutePolicy, TytyNode } from '../types/proxy';

interface TopologyStripProps {
  accessMode: AccessMode;
  routePolicy: RoutePolicy;
  connectionStatus: ConnectionStatus;
  selectedNode: TytyNode | null;
  gcpIp: string;
  usesGcp: boolean;
  appCount: number;
  localPort: number;
}

const ACCESS_LABELS: Record<AccessMode, { title: string; sub: string }> = {
  global: { title: '系统代理入口', sub: '127.0.0.1:10808 · Mixed' },
  per_app: { title: 'TUN 分应用白名单', sub: 'GcpTytyTunnel' },
  tun: { title: 'TUN 全局虚拟网卡', sub: 'GcpTytyTunnel · 172.25.241.1' },
};

const POLICY_LABELS: Record<RoutePolicy, { title: string; sub: string }> = {
  split: { title: 'sing-box 智能分流', sub: '按规则组分发 · DNS 分离' },
  chain: { title: 'sing-box 全链式', sub: '全流量经 Tyty → GCP' },
  tyty: { title: 'sing-box 仅 Tyty', sub: '全流量经回环 SOCKS5' },
  direct: { title: 'sing-box 本机直连', sub: '保留防直连 GCP 护盾' },
};

export const TopologyStrip: React.FC<TopologyStripProps> = ({
  accessMode,
  routePolicy,
  connectionStatus,
  selectedNode,
  gcpIp,
  usesGcp,
  appCount,
  localPort,
}) => {
  const connected = connectionStatus === 'connected';
  const usesTyty = routePolicy !== 'direct';

  const hops = [
    {
      id: 'entry',
      icon: Monitor,
      title: ACCESS_LABELS[accessMode].title,
      sub:
        accessMode === 'global'
          ? `127.0.0.1:${localPort} · Mixed`
          : accessMode === 'per_app'
            ? `GcpTytyTunnel · ${appCount} 个进程`
            : ACCESS_LABELS[accessMode].sub,
      active: true,
      accent: 'emerald' as const,
    },
    {
      id: 'core',
      icon: Network,
      title: POLICY_LABELS[routePolicy].title,
      sub: POLICY_LABELS[routePolicy].sub,
      active: true,
      accent: 'emerald' as const,
    },
    {
      id: 'tyty',
      icon: Server,
      title: usesTyty ? 'Mihomo 独立上游' : 'Mihomo 上游（跳过）',
      sub: usesTyty
        ? selectedNode
          ? `${selectedNode.name} · ${selectedNode.latencyMs} ms`
          : '待选择 Tyty 节点'
        : '本机直连策略不启用上游',
      active: usesTyty,
      accent: 'sky' as const,
    },
    {
      id: 'gcp',
      icon: Shield,
      title: usesGcp ? 'GCP SSH 出口' : 'GCP SSH（旁路）',
      sub: usesGcp ? `${gcpIp}:443 · detour: tyty` : '当前策略无需经过 GCP',
      active: usesGcp,
      accent: 'emerald' as const,
    },
  ];

  return (
    <div
      data-testid="topology-strip"
      className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] overflow-hidden"
    >
      {/* Top quiet header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-slate-100 dark:border-white/[0.06] bg-slate-50/60 dark:bg-[#0D131E]">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>实时流量链路拓扑</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span className={connected ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
            {connected ? '链路已接通' : '待机预览'}
          </span>
          <span aria-hidden="true">·</span>
          <span>127.0.0.1:{localPort}</span>
          {usesGcp && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-600 dark:text-emerald-400">强制经由 Tyty</span>
            </>
          )}
        </div>
      </div>

      {/* Single-elevation segmented horizontal flow — zero nested cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-white/[0.06]">
        {hops.map((hop, index) => {
          const Icon = hop.icon;
          const isLit = connected && hop.active;
          const surfaceTint = !hop.active
            ? 'opacity-50'
            : isLit
              ? hop.accent === 'sky'
                ? 'bg-sky-500/[0.04] dark:bg-sky-400/[0.045]'
                : 'bg-emerald-500/[0.04] dark:bg-emerald-400/[0.045]'
              : '';

          return (
            <div
              key={hop.id}
              className={`relative px-5 py-3.5 transition-colors duration-200 ${surfaceTint}`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isLit
                        ? hop.accent === 'sky'
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {hop.title}
                  </span>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                  0{index + 1}
                </span>
              </div>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {hop.sub}
              </p>

              {index < hops.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`hidden md:flex items-center justify-center absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 h-5 w-5 rounded-full border bg-white dark:bg-[#111722] ${
                    isLit && hops[index + 1].active
                      ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-white/[0.09] text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <ChevronRight className="h-3 w-3" />
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
