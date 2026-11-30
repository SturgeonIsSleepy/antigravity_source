import React, { useMemo, useState } from 'react';
import { Download, Pause, Play, Search, Trash2 } from 'lucide-react';
import type { TrafficLogEntry } from '../types/proxy';

interface TrafficViewProps {
  entries: TrafficLogEntry[];
  connected: boolean;
  paused: boolean;
  onTogglePause: () => void;
  onClear: () => void;
}

export const TrafficView: React.FC<TrafficViewProps> = ({
  entries,
  connected,
  paused,
  onTogglePause,
  onClear,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | TrafficLogEntry['category']>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.target.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        (item.process?.toLowerCase().includes(q) ?? false) ||
        (item.outboundTag?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [entries, query, category]);

  const handleExport = () => {
    const text = filtered.map((e) => e.raw).join('\n') + '\n';
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `proxy-traffic-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const categoryColor = (cat: TrafficLogEntry['category']) => {
    if (cat === 'reject') return 'text-red-600 dark:text-red-400';
    if (cat === 'outbound') return 'text-emerald-600 dark:text-emerald-400';
    if (cat === 'dns') return 'text-sky-600 dark:text-sky-400';
    if (cat === 'router') return 'text-amber-600 dark:text-amber-400';
    return 'text-slate-500 dark:text-slate-400';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-950 dark:text-white">
            实时流量与路由日志
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            最近 5 分钟 · 显示末尾 500 条 sing-box 路由与 DNS 交换事件 · {connected ? '实时采集中' : '当前为离线历史记录'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePause}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] whitespace-nowrap shrink-0"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{paused ? '继续采集' : '暂停刷新'}</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出日志</span>
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={entries.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>清空</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar + Log Stream */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.07]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="按域名、出站标签、进程名过滤…"
              aria-label="过滤流量日志"
              className="h-9 w-full rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17] pl-9 pr-3 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] p-1 border border-slate-200/80 dark:border-white/[0.06]">
            {(
              [
                ['all', '全部'],
                ['outbound', 'Outbound'],
                ['router', 'Router'],
                ['dns', 'DNS'],
                ['reject', 'Reject'],
                ['inbound', 'Inbound'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCategory(val)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  category === val
                    ? 'bg-white text-slate-950 shadow-xs dark:bg-[#1A2434] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">暂无匹配的流量日志</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {entries.length === 0 ? '建立代理连接后将自动记录 sing-box 路由与 DNS 事件。' : '尝试调整搜索词或事件分类筛选。'}
            </p>
          </div>
        ) : (
          <div className="max-h-[520px] overflow-auto bg-slate-50/60 dark:bg-[#0B0F17]">
            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead>
                <tr className="sticky top-0 z-10 border-b border-slate-200 dark:border-white/[0.07] bg-slate-100/95 dark:bg-[#0D131E]/95 text-[11px] font-sans font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2 pl-5 pr-3 whitespace-nowrap">UTC 时间</th>
                  <th className="py-2 px-3 whitespace-nowrap">事件</th>
                  <th className="py-2 px-3 whitespace-nowrap">目标</th>
                  <th className="py-2 px-3 whitespace-nowrap">进程</th>
                  <th className="py-2 pl-3 pr-5">明细</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-white/[0.04]">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-white dark:hover:bg-white/[0.025]">
                    <td className="py-2 pl-5 pr-3 text-slate-400 dark:text-slate-500 whitespace-nowrap tabular-nums">
                      {item.timestamp.slice(11, 19)}
                    </td>
                    <td className={`py-2 px-3 font-semibold whitespace-nowrap ${categoryColor(item.category)}`}>
                      {item.category}
                    </td>
                    <td className="py-2 px-3 text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {item.target}
                    </td>
                    <td className="py-2 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {item.process || '—'}
                    </td>
                    <td className="py-2 pl-3 pr-5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {item.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
