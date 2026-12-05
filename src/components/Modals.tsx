import React, { useEffect, useState } from 'react';
import { Check, Upload, X } from 'lucide-react';
import { EXAMPLE_RULESET_YAML, parseRulesetText } from '../core/rulesetEngine';
import type { Ruleset } from '../types/proxy';
import { RUNNING_WINDOWS_PROCESSES } from '../core/demoData';

interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#060b14]/80"
    >
      <div
        className={`w-full ${maxWidthClass} rounded-xl border border-slate-600/35 bg-[#0e1726] shadow-2xl overflow-hidden`}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-700/50">
          <h2 className="font-display text-sm font-semibold text-slate-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`关闭 ${title}`}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-700/60 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
};

interface TytyLoginModalProps {
  initialEmail: string;
  onClose: () => void;
  onSubmit: (email: string, password: string) => void;
}

export const TytyLoginModal: React.FC<TytyLoginModalProps> = ({
  initialEmail,
  onClose,
  onSubmit,
}) => {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setError('邮箱无效');
      return;
    }
    if (!password) {
      setError('请输入密码');
      return;
    }
    onSubmit(email.trim(), password);
  };

  return (
    <ModalShell title="登录 Tyty" onClose={onClose} maxWidthClass="max-w-sm">
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <input
          type="email"
          autoFocus
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError('');
          }}
          placeholder="邮箱"
          aria-label="邮箱"
          className="h-9 w-full rounded-lg border border-slate-600/40 bg-[#09101c] px-3 text-xs text-slate-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (error) setError('');
          }}
          placeholder="密码"
          aria-label="密码"
          className="h-9 w-full rounded-lg border border-slate-600/40 bg-[#09101c] px-3 text-xs text-slate-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400"
        />
        {error && (
          <p role="alert" className="text-xs text-slate-300">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg border border-slate-600/40 px-3.5 text-xs text-slate-300"
          >
            取消
          </button>
          <button
            type="submit"
            className="h-8 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-500"
          >
            登录
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface ImportRulesetModalProps {
  gcpIp: string;
  onClose: () => void;
  onImport: (ruleset: Ruleset) => void;
}

export const ImportRulesetModal: React.FC<ImportRulesetModalProps> = ({
  gcpIp,
  onClose,
  onImport,
}) => {
  const [content, setContent] = useState(EXAMPLE_RULESET_YAML);
  const [sourceName, setSourceName] = useState('custom-ruleset.yaml');
  const [error, setError] = useState('');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(yaml|yml|json)$/i.test(file.name)) {
      setError('仅支持 .yaml / .yml / .json');
      return;
    }
    setSourceName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setContent(String(reader.result ?? ''));
      setError('');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = parseRulesetText(content, sourceName, gcpIp);
      setError('');
      onImport(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : '解析失败');
    }
  };

  return (
    <ModalShell title="导入规则组" onClose={onClose} maxWidthClass="max-w-xl">
      <form onSubmit={handleApply} className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-600/40 bg-slate-800/80 px-3 text-xs text-slate-200 hover:bg-slate-700">
            <Upload className="h-3.5 w-3.5" />
            <span>选择文件</span>
            <input type="file" accept=".yaml,.yml,.json" onChange={handleFileChange} className="sr-only" />
          </label>
          <span className="font-mono text-xs text-slate-400">{sourceName}</span>
        </div>

        <textarea
          rows={11}
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            if (error) setError('');
          }}
          aria-label="规则组内容"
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
            onClick={onClose}
            className="h-8 rounded-lg border border-slate-600/40 px-3.5 text-xs text-slate-300"
          >
            取消
          </button>
          <button
            type="submit"
            className="h-8 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-500"
          >
            导入
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface ProcessPickerModalProps {
  existingProcesses: string[];
  onClose: () => void;
  onConfirm: (selected: string[]) => void;
}

export const ProcessPickerModal: React.FC<ProcessPickerModalProps> = ({
  existingProcesses,
  onClose,
  onConfirm,
}) => {
  const existingSet = new Set(existingProcesses.map((p) => p.toLowerCase()));
  const [selected, setSelected] = useState<string[]>([]);

  const toggle = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name],
    );
  };

  return (
    <ModalShell title="选择进程" onClose={onClose} maxWidthClass="max-w-sm">
      <div className="space-y-3.5">
        <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-700/60 bg-[#09101c] divide-y divide-slate-800/80">
          {RUNNING_WINDOWS_PROCESSES.map((proc) => {
            const already = existingSet.has(proc.toLowerCase());
            const checked = already || selected.includes(proc);
            return (
              <button
                key={proc}
                type="button"
                disabled={already}
                onClick={() => toggle(proc)}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-800/60 disabled:opacity-45"
              >
                <span className="font-mono text-slate-200">{proc}</span>
                {checked && <Check className="h-3.5 w-3.5 text-blue-300" />}
              </button>
            );
          })}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg border border-slate-600/40 px-3.5 text-xs text-slate-300"
          >
            取消
          </button>
          <button
            type="button"
            disabled={selected.length === 0}
            onClick={() => onConfirm(selected)}
            className="h-8 rounded-lg bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-45"
          >
            添加
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

interface RulesetSpecModalProps {
  onClose: () => void;
}

export const RulesetSpecModal: React.FC<RulesetSpecModalProps> = ({ onClose }) => (
  <ModalShell title="规则规范" onClose={onClose} maxWidthClass="max-w-md">
    <div className="space-y-3 text-xs text-slate-300 font-mono">
      <div>chain · Tyty → GCP SSH</div>
      <div>tyty · 仅代理上游</div>
      <div>direct · 本机直连</div>
      <div>reject · 拦截</div>
    </div>
  </ModalShell>
);
