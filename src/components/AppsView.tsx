import React, { useState } from 'react';
import { AppWindow, ListPlus, Plus, Save, Trash2 } from 'lucide-react';
import { isValidProcessName, parseProcessList } from '../core/rulesetEngine';
import type { AccessMode } from '../types/proxy';

interface AppsViewProps {
  accessMode: AccessMode;
  processes: string[];
  connected: boolean;
  onSaveProcesses: (next: string[]) => void;
  onOpenProcessPicker: () => void;
  onSwitchToPerApp: () => void;
}

export const AppsView: React.FC<AppsViewProps> = ({
  accessMode,
  processes,
  connected,
  onSaveProcesses,
  onOpenProcessPicker,
  onSwitchToPerApp,
}) => {
  const [newProc, setNewProc] = useState('');
  const [batchMode, setBatchMode] = useState(false);
  const [batchText, setBatchText] = useState(processes.join('\n'));
  const [error, setError] = useState('');

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProc.trim();
    if (!isValidProcessName(trimmed)) {
      setError('进程文件名必须以 .exe 结尾，且不能包含路径分隔符或非法字符。');
      return;
    }
    if (processes.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setError('该进程已在白名单中。');
      return;
    }
    setError('');
    setNewProc('');
    const next = [...processes, trimmed];
    setBatchText(next.join('\n'));
    onSaveProcesses(next);
  };

  const handleRemove = (name: string) => {
    const next = processes.filter((p) => p !== name);
    setBatchText(next.join('\n'));
    onSaveProcesses(next);
  };

  const handleSaveBatch = () => {
    try {
      const parsed = parseProcessList(batchText.split(/\r?\n/));
      setError('');
      setBatchText(parsed.join('\n'));
      onSaveProcesses(parsed);
      setBatchMode(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '进程列表格式无效');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-950 dark:text-white">
            分应用白名单（TUN 进程过滤）
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            在「分应用」接入模式下，仅列表中的 Windows 可执行文件进入所选代理策略，其余 TUN 流量自动走受保护的本机直连。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenProcessPicker}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13] dark:hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
          >
            <ListPlus className="h-3.5 w-3.5" />
            <span>选择运行中的程序</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setBatchText(processes.join('\n'));
              setError('');
              setBatchMode((prev) => !prev);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] transition-colors whitespace-nowrap shrink-0"
          >
            <span>{batchMode ? '返回列表视图' : '批量粘贴编辑'}</span>
          </button>
        </div>
      </div>

      {/* Mode Notice */}
      {accessMode !== 'per_app' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] px-5 py-3.5 text-xs">
          <span className="text-slate-600 dark:text-slate-300">
            当前接入模式为「{accessMode === 'global' ? '全局系统代理' : 'TUN 全局虚拟网卡'}」，进程白名单仅在「分应用」模式下生效。
          </span>
          {!connected && (
            <button
              type="button"
              onClick={onSwitchToPerApp}
              className="font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              切换为分应用模式
            </button>
          )}
        </div>
      )}

      {/* Main Editor Surface */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] p-5 space-y-4">
        {batchMode ? (
          <div className="space-y-3">
            <label
              htmlFor="batch-process-textarea"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              批量粘贴 .exe 文件名（每行一个，或用逗号、分号分隔）
            </label>
            <textarea
              id="batch-process-textarea"
              rows={8}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] p-3 font-mono text-xs text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
            />
            {error && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setBatchMode(false);
                  setError('');
                }}
                className="h-9 rounded-lg border border-slate-200 dark:border-white/[0.1] px-4 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveBatch}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13]"
              >
                <Save className="h-3.5 w-3.5" />
                <span>保存白名单</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <form onSubmit={handleAddSingle} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={newProc}
                onChange={(e) => {
                  setNewProc(e.target.value);
                  if (error) setError('');
                }}
                placeholder="输入可执行文件名，例如 cursor.exe"
                aria-label="添加可执行文件名"
                className="h-10 flex-1 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] px-3.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
              />
              <button
                type="submit"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-white/[0.12] px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-white/[0.18] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>添加进程</span>
              </button>
            </form>

            {error && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <div className="pt-2">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-white/[0.07] text-xs text-slate-500 dark:text-slate-400">
                <span>白名单进程（大小写不敏感匹配）</span>
                <span className="font-mono tabular-nums">共 {processes.length} 项</span>
              </div>

              {processes.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    白名单为空
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    添加需要代理的 .exe 进程，或点击右上角从运行中的程序批量导入。
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {processes.map((proc) => (
                    <li
                      key={proc}
                      className="flex items-center justify-between py-3 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] px-2 -mx-2 rounded-md transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AppWindow className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
                        <span className="font-mono text-sm text-slate-900 dark:text-slate-100 truncate">
                          {proc}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove(proc)}
                        aria-label={`移除进程 ${proc}`}
                        className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>移除</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
