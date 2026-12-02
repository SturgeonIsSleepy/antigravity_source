import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  FirewallSyncState,
  GcpRotationState,
  RuntimeLogEntry,
  SecurityLayerStatus,
} from '../types/proxy';
import { isValidIpv4 } from '../core/rulesetEngine';

interface GcpSecurityViewProps {
  gcpIp: string;
  connected: boolean;
  firewall: FirewallSyncState;
  rotation: GcpRotationState;
  securityLayers: SecurityLayerStatus[];
  runtimeLogs: RuntimeLogEntry[];
  onSaveEndpoint: (ip: string) => string | null;
  onManualSync: () => void;
  onPrecheckRotation: () => void;
  onApplyRotation: () => void;
  onClearRuntimeLogs: () => void;
}

export const GcpSecurityView: React.FC<GcpSecurityViewProps> = ({
  gcpIp,
  connected,
  firewall,
  rotation,
  securityLayers,
  runtimeLogs,
  onSaveEndpoint,
  onManualSync,
  onPrecheckRotation,
  onApplyRotation,
  onClearRuntimeLogs,
}) => {
  const [endpointInput, setEndpointInput] = useState(gcpIp);
  const [endpointError, setEndpointError] = useState('');
  const [endpointSavedMsg, setEndpointSavedMsg] = useState('');

  useEffect(() => {
    setEndpointInput(gcpIp);
  }, [gcpIp]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = endpointInput.trim();
    if (!isValidIpv4(trimmed)) {
      setEndpointError('请输入有效的 GCP IPv4 地址（例如 34.168.42.19）');
      setEndpointSavedMsg('');
      return;
    }
    const err = onSaveEndpoint(trimmed);
    if (err) {
      setEndpointError(err);
      setEndpointSavedMsg('');
    } else {
      setEndpointError('');
      setEndpointSavedMsg('GCP 地址已保存，并已同步刷新防直连保护校验。');
      window.setTimeout(() => setEndpointSavedMsg(''), 3000);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight text-slate-950 dark:text-white">
          GCP 端点管理与五层防直连护盾
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          配置受限 SSH 端点、核验防火墙单一 /32 白名单、执行 Standard Tier 临时 IPv4 预检与更换，以及审查五层防直连保护状态。
        </p>
      </div>

      {/* Top Operations Stack (clean inside slide-in drawer) */}
      <section className="grid grid-cols-1 gap-5 items-stretch">
        {/* Left: Endpoint + Firewall Sync */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                GCP 端点与入站防火墙白名单
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                保存地址时将立即校对当前规则组，防止任何启用的直连规则覆盖 GCP 端点。
              </p>
            </div>

            <form onSubmit={handleSave} className="space-y-2">
              <label
                htmlFor="gcp-ipv4-input"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                GCP 出口 IPv4（保存至 endpoint.json）
              </label>
              <div className="flex gap-2">
                <input
                  id="gcp-ipv4-input"
                  type="text"
                  value={endpointInput}
                  disabled={connected}
                  onChange={(e) => {
                    setEndpointInput(e.target.value);
                    if (endpointError) setEndpointError('');
                  }}
                  placeholder="34.168.42.19"
                  className="h-10 flex-1 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] px-3.5 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 disabled:opacity-55"
                />
                <button
                  type="submit"
                  disabled={connected}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13] dark:hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>保存地址</span>
                </button>
              </div>
              {connected && (
                <p className="text-[11px] text-slate-400">断开代理连接后方可修改 GCP IPv4 端点。</p>
              )}
              {endpointError && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {endpointError}
                </p>
              )}
              {endpointSavedMsg && (
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {endpointSavedMsg}
                </p>
              )}
            </form>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-white/[0.07] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                入站防火墙规则 · <span className="font-mono">{firewall.firewallName}</span>
              </span>
              <span className="font-mono text-slate-500 dark:text-slate-400">
                {firewall.networkName} · TCP 443 · {firewall.targetTag}
              </span>
            </div>

            <div className="grid grid-cols-2 divide-x divide-slate-200 dark:divide-white/[0.07] py-2 border-y border-slate-100 dark:border-white/[0.06] text-xs font-mono tabular-nums">
              <div className="pr-3">
                <div className="text-[11px] font-sans text-slate-400">当前允许来源</div>
                <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{firewall.sourceCidr}</div>
              </div>
              <div className="pl-4">
                <div className="text-[11px] font-sans text-slate-400">本机直连对照 IP</div>
                <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{firewall.localDirectIp}</div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {firewall.lastSyncedAt
                  ? `最近核验：${firewall.lastSyncedAt}（${firewall.changed ? '已更新' : '已确认一致'}）`
                  : '点击手动核验 Tyty 出口并更新 /32 白名单'}
              </span>
              <button
                type="button"
                onClick={onManualSync}
                disabled={connected || firewall.status === 'syncing'}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{firewall.status === 'syncing' ? '核验同步中…' : '手动同步入口'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: RotateGcpIp Workflow */}
        <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 text-balance">
                  临时公网 IPv4 更换
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  通过独立 Tyty 控制面预检单网卡 Standard Tier 临时地址，确认无预留地址后再执行更换并复验 IPPure。
                </p>
              </div>
              <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0">
                RotateGcpIp · {rotation.networkTier}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-3 py-2.5 border-y border-slate-100 dark:border-white/[0.06] text-xs font-mono">
              <div className="pr-3">
                <div className="text-[11px] font-sans text-slate-400">实例</div>
                <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 truncate">{rotation.instance}</div>
              </div>
              <div className="sm:border-l sm:border-slate-200 sm:dark:border-white/[0.07] sm:px-3">
                <div className="text-[11px] font-sans text-slate-400">可用区</div>
                <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 truncate">{rotation.zone}</div>
              </div>
              <div className="pr-3 sm:border-l sm:border-slate-200 sm:dark:border-white/[0.07] sm:px-3">
                <div className="text-[11px] font-sans text-slate-400">规格</div>
                <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{rotation.machineType}</div>
              </div>
              <div className="sm:border-l sm:border-slate-200 sm:dark:border-white/[0.07] sm:pl-3">
                <div className="text-[11px] font-sans text-slate-400">当前 IP</div>
                <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 tabular-nums">{gcpIp}</div>
              </div>
            </div>

            <div
              data-testid="rotation-status"
              className="rounded-lg border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#0B0F17] px-3.5 py-3 text-xs space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  状态：
                  {rotation.phase === 'idle'
                    ? '待预检'
                    : rotation.phase === 'checking'
                      ? '正在执行只读预检…'
                      : rotation.phase === 'ready'
                        ? '预检通过（可安全更换）'
                        : rotation.phase === 'rotating'
                          ? '正在更换临时公网 IPv4…'
                          : rotation.phase === 'verified'
                            ? '更换完成并已通过 IPPure 复验'
                            : '异常中断'}
                </span>
                {rotation.verifiedAt && (
                  <span className="font-mono text-[11px] text-slate-400">{rotation.verifiedAt}</span>
                )}
              </div>
              <p className="text-slate-500 dark:text-slate-400">{rotation.message}</p>
              {rotation.newIp && (
                <p className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {rotation.previousIp} → {rotation.newIp}（已写入 endpoint.json）
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.07]">
            <button
              type="button"
              onClick={onPrecheckRotation}
              disabled={connected || rotation.phase === 'checking' || rotation.phase === 'rotating'}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rotation.phase === 'checking' ? 'animate-spin' : ''}`} />
              <span>执行只读预检</span>
            </button>
            <button
              type="button"
              onClick={onApplyRotation}
              disabled={connected || rotation.phase !== 'ready'}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-white/[0.12] px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-white/[0.18] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <span>更换临时 IPv4</span>
            </button>
          </div>
        </div>
      </section>

      {/* 5-Layer Anti-Direct-GCP Security Matrix */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            五层防直连 GCP 安全护盾
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            覆盖配置生成、路由拦截、云防火墙白名单、独立上游隔离与运行时出口核验，严防客户端直连 GCP 产生高额流量费用。
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
          {securityLayers.map((layer) => (
            <div
              key={layer.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5"
            >
              <div className="flex items-start gap-3 min-w-0">
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">
                  0{layer.id}.
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {layer.title}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {layer.summary}
                  </p>
                </div>
              </div>

              <div className="sm:text-right shrink-0 pl-7 sm:pl-0">
                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    layer.status === 'active'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : layer.status === 'warning'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {layer.status === 'active' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : layer.status === 'warning' ? (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  ) : (
                    <Clock className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {layer.status === 'active' ? '保护生效' : layer.status === 'warning' ? '待修正' : '就绪待命'}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                  {layer.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Runtime Operation Log */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.07]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">运行事件日志</h2>
          <button
            type="button"
            onClick={onClearRuntimeLogs}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>清空日志</span>
          </button>
        </div>

        <div className="max-h-56 overflow-y-auto bg-slate-50/70 dark:bg-[#0B0F17] p-4 font-mono text-xs space-y-1.5">
          {runtimeLogs.length === 0 ? (
            <p className="text-slate-400">暂无运行事件记录。</p>
          ) : (
            runtimeLogs.map((entry) => (
              <div key={entry.id} className="flex items-start gap-2.5 leading-relaxed">
                <span className="text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                  [{entry.timestamp}]
                </span>
                <span
                  className={
                    entry.level === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : entry.level === 'warn'
                        ? 'text-amber-600 dark:text-amber-400'
                        : entry.level === 'success'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-700 dark:text-slate-300'
                  }
                >
                  {entry.message}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
