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
      setError('需以 .exe 结尾');
      return;
    }
    if (processes.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setError('已在列表中');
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
      setError(err instanceof Error ? err.message : '格式无效');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        {accessMode !== 'per_app' && !connected ? (
          <button
            type="button"
            onClick={onSwitchToPerApp}
            className="text-xs font-medium text-blue-300 hover:underline"
          >
            切换为分应用模式
          </button>
        ) : (
          <span className="font-mono text-xs text-slate-400 tabular-nums">{processes.length} 项</span>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenProcessPicker}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-500 whitespace-nowrap"
          >
            <ListPlus className="h-3.5 w-3.5" />
            <span>从进程添加</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setBatchText(processes.join('\n'));
              setError('');
              setBatchMode((prev) => !prev);
            }}
            className="h-8 rounded-lg border border-slate-600/40 bg-slate-800/70 px-3 text-xs text-slate-200 hover:bg-slate-700/80 whitespace-nowrap"
          >
            {batchMode ? '列表' : '批量'}
          </button>
        </div>
      </div>

      {batchMode ? (
        <div className="space-y-3">
          <textarea
            rows={8}
            value={batchText}
            onChange={(e) => setBatchText(e.target.value)}
            aria-label="批量编辑进程名"
            className="w-full rounded-lg border border-slate-600/40 bg-[#09101c] p-3 font-mono text-xs text-slate-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400"
          />
          {error && (
            <p role="alert" className="text-xs text-slate-300">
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
              className="h-8 rounded-lg border border-slate-600/40 px-3 text-xs text-slate-300"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSaveBatch}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-500"
            >
              <Save className="h-3.5 w-3.5" />
              <span>保存</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <form onSubmit={handleAddSingle} className="flex gap-2">
            <input
              type="text"
              value={newProc}
              onChange={(e) => {
                setNewProc(e.target.value);
                if (error) setError('');
              }}
              placeholder="cursor.exe"
              aria-label="添加进程"
              className="h-9 flex-1 rounded-lg border border-slate-600/40 bg-[#09101c] px-3 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400"
            />
            <button
              type="submit"
              aria-label="添加进程"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-700 text-slate-100 hover:bg-slate-600"
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>

          {error && (
            <p role="alert" className="text-xs text-slate-300">
              {error}
            </p>
          )}

          <ul className="rounded-xl border border-slate-700/60 bg-[#121e31]/70 divide-y divide-slate-700/50">
            {processes.length === 0 ? (
              <li className="py-8 text-center text-xs text-slate-500">空</li>
            ) : (
              processes.map((proc) => (
                <li key={proc} className="flex items-center justify-between px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AppWindow className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="font-mono text-xs text-slate-100 truncate">{proc}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(proc)}
                    aria-label={`移除 ${proc}`}
                    className="flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:text-slate-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
};
