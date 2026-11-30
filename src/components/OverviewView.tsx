import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Power,
  Radar,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type {
  AccessMode,
  ConnectionStatus,
  DomainExitRow,
  GcpQuota,
  ProxySettings,
  RoutePolicy,
  TytyNode,
  TytyQuota,
} from '../types/proxy';
import { GCP_STOP_GIB, GCP_WARN_GIB, GIB } from '../core/rulesetEngine';
import { TopologyStrip } from './TopologyStrip';

interface OverviewViewProps {
  settings: ProxySettings;
  onUpdateSettings: (patch: Partial<ProxySettings>) => void;
  nodes: TytyNode[];
  selectedNode: TytyNode | null;
  connectionStatus: ConnectionStatus;
  onToggleConnect: () => void;
  onManualSync: () => void;
  onProbeExits: () => void;
  onRefreshQuotas: () => void;
  syncingFirewall: boolean;
  probingExits: boolean;
  refreshingQuotas: boolean;
  tytyQuota: TytyQuota | null;
  gcpQuota: GcpQuota | null;
  loggedIn: boolean;
  gcpIp: string;
  usesGcp: boolean;
  localPort: number;
  domainExits: DomainExitRow[];
  lastProbeTime: string | null;
  onNavigateExits: () => void;
}

function formatGib(bytes: number): string {
  return (bytes / GIB).toFixed(2);
}

function formatExpiry(epochSec: number): string {
  if (!epochSec) return '—';
  const d = new Date(epochSec * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatShortTime(epochSec: number): string {
  if (!epochSec) return '—';
  const d = new Date(epochSec * 1000);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  settings,
  onUpdateSettings,
  nodes,
  selectedNode,
  connectionStatus,
  onToggleConnect,
  onManualSync,
  onProbeExits,
  onRefreshQuotas,
  syncingFirewall,
  probingExits,
  refreshingQuotas,
  tytyQuota,
  gcpQuota,
  loggedIn,
  gcpIp,
  usesGcp,
  localPort,
  domainExits,
  lastProbeTime,
  onNavigateExits,
}) => {
  const [copiedPort, setCopiedPort] = useState(false);

  const isConnected = connectionStatus === 'connected';
  const isBusy = connectionStatus === 'connecting' || connectionStatus === 'disconnecting';
  const controlsLocked = isConnected || isBusy;

  const tytyRatio =
    tytyQuota && tytyQuota.total > 0
      ? Math.min(1, Math.max(0, tytyQuota.used / tytyQuota.total))
      : 0;
  const gcpRatio = gcpQuota
    ? Math.min(1, Math.max(0, gcpQuota.used / (GCP_STOP_GIB * GIB)))
    : 0;
  const gcpWarned = gcpQuota ? gcpQuota.used >= GCP_WARN_GIB * GIB || gcpQuota.level >= GCP_WARN_GIB : false;

  const handleCopyPort = () => {
    const addr = `127.0.0.1:${localPort}`;
    navigator.clipboard?.writeText(addr).catch(() => {});
    setCopiedPort(true);
    window.setTimeout(() => setCopiedPort(false), 1600);
  };

  const accessOptions: Array<{ value: AccessMode; label: string; hint: string }> = [
    { value: 'global', label: '全局', hint: 'Windows 系统代理' },
    { value: 'per_app', label: '分应用', hint: 'TUN 进程白名单' },
    { value: 'tun', label: 'TUN', hint: '全局虚拟网卡' },
  ];

  const policyOptions: Array<{ value: RoutePolicy; label: string }> = [
    { value: 'split', label: '规则组分流 (链式 / Tyty / 直连)' },
    { value: 'chain', label: '全走链式 (Tyty → GCP)' },
    { value: 'tyty', label: '仅 Tyty' },
    { value: 'direct', label: '本机直连' },
  ];

  return (
    <div className="space-y-5">
      {/* Primary Connection Command Surface */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-200 dark:border-white/[0.07]">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h1 className="font-display text-xl font-semibold tracking-tight text-slate-950 dark:text-white">
                代理连接控制
              </h1>
              <span
                data-testid="connection-status-text"
                className={`text-xs font-medium ${
                  isConnected
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : isBusy
                      ? 'text-amber-600 dark:text-amber-400'
                      : connectionStatus === 'error'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isConnected
                  ? '已连接'
                  : connectionStatus === 'connecting'
                    ? '正在建立链路…'
                    : connectionStatus === 'disconnecting'
                      ? '正在断开…'
                      : connectionStatus === 'error'
                        ? '连接失败'
                        : '未连接'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>本地监听</span>
              <button
                type="button"
                onClick={handleCopyPort}
                aria-label="复制本地代理地址"
                className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors focus-visible:outline-none focus-visible:underline"
              >
                <span>127.0.0.1:{localPort}</span>
                {copiedPort ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3 opacity-60" />
                )}
              </button>
              <span aria-hidden="true">·</span>
              <span>
                {settings.access_mode === 'global'
                  ? '遵循系统代理的应用自动接入'
                  : settings.access_mode === 'per_app'
                    ? `TUN 白名单模式（${settings.app_processes.length} 个应用，需管理员权限）`
                    : 'TUN 虚拟网卡接管全系统流量（需管理员权限）'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleConnect}
            disabled={isBusy}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#111722] disabled:opacity-60 ${
              isConnected
                ? 'bg-red-500/12 text-red-700 border border-red-500/30 hover:bg-red-500/20 dark:bg-red-500/15 dark:text-red-300 dark:border-red-400/30 dark:hover:bg-red-500/25 focus-visible:ring-red-500'
                : 'bg-emerald-600 text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13] dark:hover:bg-emerald-400 focus-visible:ring-emerald-500'
            }`}
          >
            <Power className="h-4 w-4" />
            <span>
              {isConnected
                ? '断开连接'
                : connectionStatus === 'connecting'
                  ? '取消连接'
                  : '建立连接'}
            </span>
          </button>
        </div>

        {/* 3-Column Configuration Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-5">
          {/* Access Mode Segmented Control */}
          <div className="lg:col-span-4 space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              接入模式
            </label>
            <div
              role="radiogroup"
              aria-label="接入模式"
              className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] p-1 border border-slate-200/80 dark:border-white/[0.06]"
            >
              {accessOptions.map((opt) => {
                const active = settings.access_mode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={controlsLocked}
                    onClick={() => onUpdateSettings({ access_mode: opt.value })}
                    className={`rounded-md py-1.5 px-2 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 disabled:opacity-50 ${
                      active
                        ? 'bg-white text-slate-950 shadow-xs dark:bg-[#1A2434] dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {accessOptions.find((o) => o.value === settings.access_mode)?.hint}
            </p>
          </div>

          {/* Route Policy Select */}
          <div className="lg:col-span-4 space-y-2">
            <label
              htmlFor="route-policy-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              分流策略
            </label>
            <div className="relative">
              <select
                id="route-policy-select"
                value={settings.route_policy}
                disabled={controlsLocked}
                onChange={(e) => onUpdateSettings({ route_policy: e.target.value as RoutePolicy })}
                className="appearance-none h-[38px] w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] pl-3 pr-9 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 disabled:opacity-55"
              >
                {policyOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {settings.route_policy === 'split'
                ? '按 v1 规则组顺序匹配出站与 DoH'
                : settings.route_policy === 'chain'
                  ? '全流量强制经 Tyty 转发至 GCP SSH'
                  : settings.route_policy === 'tyty'
                    ? '仅使用 Mihomo 独立上游节点'
                    : '直接出站并保留防直连 GCP 拦截'}
            </p>
          </div>

          {/* Tyty Node Select */}
          <div className="lg:col-span-4 space-y-2">
            <label
              htmlFor="tyty-node-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Tyty 上游节点
            </label>
            <div className="relative">
              <select
                id="tyty-node-select"
                value={settings.selected_node}
                disabled={controlsLocked || settings.route_policy === 'direct' || !loggedIn || nodes.length === 0}
                onChange={(e) => onUpdateSettings({ selected_node: e.target.value })}
                className="appearance-none h-[38px] w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] pl-3 pr-9 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 disabled:opacity-55"
              >
                {!loggedIn || nodes.length === 0 ? (
                  <option value="">请先登录 Tyty 获取节点</option>
                ) : (
                  nodes.map((n) => (
                    <option key={n.id} value={n.name}>
                      {n.name} ({n.latencyMs} ms)
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {selectedNode && loggedIn
                ? `${selectedNode.protocol.toUpperCase()} · ${selectedNode.exitCity} · ${selectedNode.exitAsn}`
                : 'Trojan TLS 回环上游'}
            </p>
          </div>
        </div>

        {/* Utility Action Bar */}
        <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.auto_sync_gcp}
              disabled={controlsLocked || (settings.route_policy !== 'split' && settings.route_policy !== 'chain')}
              onChange={(e) => onUpdateSettings({ auto_sync_gcp: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 disabled:opacity-50"
            />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              自动同步 GCP 入口白名单
            </span>
            <span className="hidden sm:inline text-xs text-slate-400 dark:text-slate-500">
              （链式出口未通过时后台自动修复一次 /32）
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onManualSync}
              disabled={controlsLocked || syncingFirewall}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-[#1E2A3E] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{syncingFirewall ? '正在同步…' : '手动同步入口'}</span>
            </button>
            <button
              type="button"
              onClick={onProbeExits}
              disabled={!isConnected || probingExits}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-[#1E2A3E] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Radar className={`h-3.5 w-3.5 text-sky-600 dark:text-sky-400 ${probingExits ? 'animate-spin' : ''}`} />
              <span>{probingExits ? '正在探测…' : '检测出口'}</span>
            </button>
            <button
              type="button"
              onClick={onRefreshQuotas}
              disabled={refreshingQuotas}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-[#1E2A3E] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingQuotas ? 'animate-spin' : ''}`} />
              <span>{refreshingQuotas ? '刷新中…' : '刷新额度'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Live Route Chain Topology Strip */}
      <TopologyStrip
        accessMode={settings.access_mode}
        routePolicy={settings.route_policy}
        connectionStatus={connectionStatus}
        selectedNode={selectedNode}
        gcpIp={gcpIp}
        usesGcp={usesGcp}
        appCount={settings.app_processes.length}
        localPort={localPort}
      />

      {/* Dual Quota Precision Meters */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
        {/* Tyty Quota Card */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Tyty 订阅额度
            </h2>
            <span className="font-mono text-xs tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
              {tytyQuota ? `${(tytyRatio * 100).toFixed(1)}%` : '—'}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 mb-3">
            <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-slate-950 dark:text-white">
              {tytyQuota ? `${formatGib(tytyQuota.used)}` : '—'}
              <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                / {tytyQuota ? `${formatGib(tytyQuota.total)} GiB` : '—'}
              </span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              剩余 {tytyQuota ? `${formatGib(tytyQuota.left)} GiB` : '—'}
            </div>
          </div>

          {/* Progress track */}
          <div className="relative h-2 w-full rounded-full bg-slate-100 dark:bg-[#0B0F17] overflow-hidden mb-3">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                tytyRatio >= 0.95
                  ? 'bg-red-500'
                  : tytyRatio >= 0.85
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.round(tytyRatio * 100)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>到期 {tytyQuota ? formatExpiry(tytyQuota.expires) : '—'}</span>
            <span>更新 {tytyQuota ? formatShortTime(tytyQuota.updated) : '—'}</span>
          </div>
        </div>

        {/* GCP Quota Card */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              GCP 账单月出站额度
            </h2>
            <span
              className={`font-mono text-xs tabular-nums font-medium ${
                gcpWarned
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {gcpQuota ? `${formatGib(gcpQuota.used)} / ${GCP_STOP_GIB} GiB` : '—'}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 mb-3">
            <div
              className={`font-mono text-2xl font-semibold tracking-tight tabular-nums ${
                gcpWarned ? 'text-amber-600 dark:text-amber-400' : 'text-slate-950 dark:text-white'
              }`}
            >
              {gcpQuota ? `${formatGib(gcpQuota.used)}` : '—'}
              <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                GiB 本月已用
              </span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              剩余 {gcpQuota ? `${formatGib(gcpQuota.remaining)} GiB` : '—'}
            </div>
          </div>

          {/* Progress track with 150/170 GiB threshold tick */}
          <div className="relative h-2 w-full rounded-full bg-slate-100 dark:bg-[#0B0F17] mb-3">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                gcpWarned ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.round(gcpRatio * 100)}%` }}
            />
            <div
              title="150 GiB 预警刻度"
              style={{ left: `${(GCP_WARN_GIB / GCP_STOP_GIB) * 100}%` }}
              className="absolute top-[-3px] bottom-[-3px] w-[2px] bg-slate-800/70 dark:bg-white/80 rounded-full"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>账单月 {gcpQuota?.month ?? '—'}</span>
            <span>150 GiB 提醒 · 170 GiB 断流</span>
          </div>
        </div>
      </section>

      {/* Exit IP & Purity Quick Summary Table */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/[0.07]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              出口 IP 与 IPPure 纯净度
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lastProbeTime
                ? `最近探测 ${lastProbeTime} · 按目标域名独立核验出口身份`
                : '建立连接后自动通过 IPPure / IPify 探测各路由实际出口'}
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateExits}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
          >
            <span>完整探测面板</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {domainExits.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              尚未执行出口探测
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              点击上方「建立连接」后，客户端将并行探测本机直连、Tyty 与 GCP SSH 出口并核验纯净度分数。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#0D131E] text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-5 pr-3">域名</th>
                  <th className="py-2.5 px-3">路由链路</th>
                  <th className="py-2.5 px-3">出口 IP</th>
                  <th className="py-2.5 px-3">地区 / ASN</th>
                  <th className="py-2.5 px-3">IP 类型</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">纯净度 / 风险分</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05] text-[13px]">
                {domainExits.map((row) => {
                  const routeColor =
                    row.outbound === 'chain'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.outbound === 'tyty'
                        ? 'text-sky-600 dark:text-sky-400'
                        : row.outbound === 'reject'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-600 dark:text-slate-400';

                  const purityColor =
                    row.purity_level === '极佳' || row.purity_level === '良好'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.purity_level === '一般'
                        ? 'text-amber-600 dark:text-amber-400'
                        : row.purity_level === '高风险'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-400';

                  const regionParts = [row.country, row.city, row.asn, row.organization].filter(Boolean);

                  return (
                    <tr
                      key={row.domain}
                      className="hover:bg-slate-50/80 dark:hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-2.5 pl-5 pr-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {row.domain}
                      </td>
                      <td className={`py-2.5 px-3 font-medium whitespace-nowrap ${routeColor}`}>
                        {row.route_label}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {row.ip || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-500 dark:text-slate-400 max-w-[260px] truncate">
                        {regionParts.length > 0 ? regionParts.join(' · ') : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.ip_type}
                      </td>
                      <td className={`py-2.5 pl-3 pr-5 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap ${purityColor}`}>
                        {row.purity_text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
