import React, { useMemo, useState } from 'react';
import { Plus, Radar, Search, Trash2 } from 'lucide-react';
import type { ConnectionStatus, DomainExitRow, IpPureInfo } from '../types/proxy';
import { normalizeTarget } from '../core/rulesetEngine';

interface ExitsViewProps {
  connectionStatus: ConnectionStatus;
  outboundExits: Partial<Record<'gcp' | 'tyty' | 'direct', IpPureInfo>>;
  domainExits: DomainExitRow[];
  probeDomains: string[];
  onSaveProbeDomains: (domains: string[]) => void;
  onProbeExits: () => void;
  onConnect: () => void;
  probingExits: boolean;
  lastProbeTime: string | null;
}

export const ExitsView: React.FC<ExitsViewProps> = ({
  connectionStatus,
  outboundExits,
  domainExits,
  probeDomains,
  onSaveProbeDomains,
  onProbeExits,
  onConnect,
  probingExits,
  lastProbeTime,
}) => {
  const [query, setQuery] = useState('');
  const [routeFilter, setRouteFilter] = useState<'all' | 'chain' | 'tyty' | 'direct'>('all');
  const [newDomain, setNewDomain] = useState('');
  const [domainError, setDomainError] = useState('');

  const isConnected = connectionStatus === 'connected';

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return domainExits.filter((row) => {
      if (routeFilter !== 'all' && row.outbound !== routeFilter) return false;
      if (!q) return true;
      return (
        row.domain.toLowerCase().includes(q) ||
        row.ip.toLowerCase().includes(q) ||
        row.organization.toLowerCase().includes(q) ||
        row.country.toLowerCase().includes(q)
      );
    });
  }, [domainExits, query, routeFilter]);

  const handleAddDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeTarget(newDomain);
    if (!normalized) {
      setDomainError('请输入有效的域名、IP 或 URL');
      return;
    }
    if (probeDomains.some((d) => d.toLowerCase() === normalized.toLowerCase())) {
      setDomainError('该探测目标已在列表中');
      return;
    }
    setDomainError('');
    setNewDomain('');
    onSaveProbeDomains([...probeDomains, normalized]);
  };

  const handleRemoveDomain = (domain: string) => {
    onSaveProbeDomains(probeDomains.filter((d) => d !== domain));
  };

  const outboundCards: Array<{ key: 'gcp' | 'tyty' | 'direct'; title: string; accent: string }> = [
    { key: 'gcp', title: 'Tyty → GCP SSH', accent: 'text-emerald-600 dark:text-emerald-400' },
    { key: 'tyty', title: '仅 Tyty 上游', accent: 'text-sky-600 dark:text-sky-400' },
    { key: 'direct', title: '本机直连出口', accent: 'text-slate-600 dark:text-slate-300' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-950 dark:text-white">
            出口 IP 与 IPPure 纯净度探测
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            通过各出站独立 SOCKS5 探测端口并行校验公网 IPv4、ASN 归属、住宅/原生属性与风控评分。
            {lastProbeTime ? ` 最近更新：${lastProbeTime}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={isConnected ? onProbeExits : onConnect}
          disabled={probingExits}
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13] dark:hover:bg-emerald-400 disabled:opacity-55 whitespace-nowrap shrink-0"
        >
          <Radar className={`h-3.5 w-3.5 ${probingExits ? 'animate-spin' : ''}`} />
          <span>{isConnected ? (probingExits ? '正在探测…' : '重新检测出口') : '连接并探测出口'}</span>
        </button>
      </div>

      {/* 3-Column Outbound Intelligence Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        {outboundCards.map(({ key, title, accent }) => {
          const info = outboundExits[key];
          const score = info?.fraud_score ?? null;
          return (
            <div
              key={key}
              className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold ${accent}`}>{title}</span>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                    {info?.source ?? '未探测'}
                  </span>
                </div>
                <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-slate-950 dark:text-white">
                  {info?.ip || '—'}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {info?.ip
                    ? [info.country, info.city, info.asn].filter(Boolean).join(' · ')
                    : isConnected
                      ? '当前策略未启用此出站'
                      : '等待代理连接后探测'}
                </p>
                {info?.organization && (
                  <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500 truncate">
                    {info.organization}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    {info?.ip_type ?? '未知类型'}
                  </span>
                  <span
                    className={`font-mono font-medium tabular-nums ${
                      info?.purity_level === '极佳' || info?.purity_level === '良好'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : info?.purity_level === '一般'
                          ? 'text-amber-600 dark:text-amber-400'
                          : info?.purity_level === '高风险'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-slate-400'
                    }`}
                  >
                    {info?.purity_text ?? '—'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#0B0F17] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      score === null
                        ? 'bg-slate-300 dark:bg-slate-700'
                        : score <= 40
                          ? 'bg-emerald-500'
                          : score <= 70
                            ? 'bg-amber-500'
                            : 'bg-red-500'
                    }`}
                    style={{ width: score !== null ? `${Math.max(6, score)}%` : '0%' }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Domain Exit Matrix + Probe List */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Domain Probe Results Table */}
        <div className="xl:col-span-8 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/[0.07]">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选域名、出口 IP 或 ASN…"
                aria-label="筛选探测结果"
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17] pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] p-1 border border-slate-200/80 dark:border-white/[0.06]">
              {(
                [
                  ['all', '全部'],
                  ['chain', '链式'],
                  ['tyty', '仅 Tyty'],
                  ['direct', '直连'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRouteFilter(val)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    routeFilter === val
                      ? 'bg-white text-slate-950 shadow-xs dark:bg-[#1A2434] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {domainExits.length === 0 ? '代理未连接，暂无探测记录' : '没有符合筛选条件的记录'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {domainExits.length === 0
                  ? '连接代理后自动检测列表中的每个域名并核对出口纯净度。'
                  : '尝试清空搜索词或切换路由筛选条件。'}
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
                    <th className="py-2.5 px-3">类型</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">纯净度</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05] text-[13px]">
                  {filteredRows.map((row) => (
                    <tr key={row.domain} className="hover:bg-slate-50/80 dark:hover:bg-white/[0.025]">
                      <td className="py-3 pl-5 pr-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{row.domain}</div>
                        <div className="text-[11px] text-slate-400 dark:text-slate-500">
                          {row.group} · <span className="font-mono">{row.rule}</span>
                        </div>
                      </td>
                      <td
                        className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${
                          row.outbound === 'chain'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : row.outbound === 'tyty'
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {row.route_label}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        <div>{row.ip || '—'}</div>
                        <div className="text-[11px] text-slate-400 dark:text-slate-500">
                          {[row.country_code, row.asn].filter(Boolean).join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.ip_type}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap">
                        <span
                          className={
                            row.purity_level === '极佳' || row.purity_level === '良好'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : row.purity_level === '一般'
                                ? 'text-amber-600 dark:text-amber-400'
                                : row.purity_level === '高风险'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-slate-400'
                          }
                        >
                          {row.purity_text}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Probe Domains Configuration Panel */}
        <div className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              出口检测域名列表
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              自定义需要探测路由与出口 IP 的域名、IP 或 URL（共 {probeDomains.length} 项）。
            </p>
          </div>

          <form onSubmit={handleAddDomain} className="space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={newDomain}
                onChange={(e) => {
                  setNewDomain(e.target.value);
                  if (domainError) setDomainError('');
                }}
                placeholder="例如 openai.com"
                aria-label="添加出口检测域名"
                className="h-9 flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] px-3 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
              />
              <button
                type="submit"
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-slate-900 dark:bg-white/[0.1] px-3 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-white/[0.16] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>添加</span>
              </button>
            </div>
            {domainError && <p className="text-xs text-red-600 dark:text-red-400">{domainError}</p>}
          </form>

          <ul className="divide-y divide-slate-100 dark:divide-white/[0.06] border-t border-slate-100 dark:border-white/[0.06]">
            {probeDomains.map((domain) => (
              <li key={domain} className="flex items-center justify-between py-2.5 text-xs">
                <span className="font-mono text-slate-700 dark:text-slate-200 truncate">{domain}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveDomain(domain)}
                  aria-label={`删除探测域名 ${domain}`}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
};
