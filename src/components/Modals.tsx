import React, { useEffect, useState } from 'react';
import { Check, Upload, X } from 'lucide-react';
import { EXAMPLE_RULESET_YAML, parseRulesetText } from '../core/rulesetEngine';
import type { Ruleset } from '../types/proxy';
import { RUNNING_WINDOWS_PROCESSES } from '../core/demoData';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]"
    >
      <div
        className={`w-full ${maxWidthClass} rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111722] shadow-2xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`关闭 ${title}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
};

/* 1. Tyty Login Modal */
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
      setError('请输入有效的 Tyty 账号邮箱');
      return;
    }
    if (!password) {
      setError('请输入账号密码');
      return;
    }
    onSubmit(email.trim(), password);
  };

  return (
    <ModalShell
      title="登录 Tyty 账号"
      subtitle="登录凭证使用 Windows DPAPI 按当前用户加密保存，仅用于同步订阅节点与流量额度。"
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="tyty-email" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            邮箱
          </label>
          <input
            id="tyty-email"
            type="email"
            autoFocus
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError('');
            }}
            placeholder="name@example.com"
            className="h-10 w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] px-3 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tyty-password" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            密码
          </label>
          <input
            id="tyty-password"
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError('');
            }}
            placeholder="输入登录密码"
            className="h-10 w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] px-3 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-slate-200 dark:border-white/[0.1] px-4 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            取消
          </button>
          <button
            type="submit"
            className="h-9 rounded-lg bg-emerald-600 px-5 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13] dark:hover:bg-emerald-400"
          >
            登录并同步订阅
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* 2. Import Ruleset Modal */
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
      setError('请选择 .yaml、.yml 或 .json 规则组文件');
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
      setError(err instanceof Error ? err.message : '无法解析规则组');
    }
  };

  return (
    <ModalShell
      title="导入分流规则组（v1 YAML / JSON）"
      subtitle="支持上传 .yaml / .yml / .json 文件或直接粘贴内容，自动执行防直连 GCP 校验。"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleApply} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2A3E]">
            <Upload className="h-3.5 w-3.5" />
            <span>从本地选择文件</span>
            <input
              type="file"
              accept=".yaml,.yml,.json"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
          <span className="font-mono text-xs text-slate-400">{sourceName}</span>
        </div>

        <textarea
          rows={12}
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            if (error) setError('');
          }}
          aria-label="规则组 YAML 或 JSON 内容"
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
            onClick={onClose}
            className="h-9 rounded-lg border border-slate-200 dark:border-white/[0.1] px-4 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            取消
          </button>
          <button
            type="submit"
            className="h-9 rounded-lg bg-emerald-600 px-5 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13]"
          >
            校验并导入
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* 3. Running Process Picker Modal */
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
    <ModalShell
      title="从运行中进程添加"
      subtitle="勾选需要加入 TUN 分应用白名单的 Windows 可执行文件。"
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17] divide-y divide-slate-200/60 dark:divide-white/[0.05]">
          {RUNNING_WINDOWS_PROCESSES.map((proc) => {
            const already = existingSet.has(proc.toLowerCase());
            const checked = already || selected.includes(proc);
            return (
              <button
                key={proc}
                type="button"
                disabled={already}
                onClick={() => toggle(proc)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-white dark:hover:bg-white/[0.04] disabled:opacity-50"
              >
                <span className="font-mono text-slate-800 dark:text-slate-200">{proc}</span>
                <span className="flex items-center gap-1.5 text-[11px]">
                  {already ? (
                    <span className="text-slate-400">已在白名单</span>
                  ) : checked ? (
                    <Check className="h-4 w-4 text-emerald-500" />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            已新选 {selected.length} 个程序
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg border border-slate-200 dark:border-white/[0.1] px-4 text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              取消
            </button>
            <button
              type="button"
              disabled={selected.length === 0}
              onClick={() => onConfirm(selected)}
              className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13] disabled:opacity-45"
            >
              添加到白名单
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* 4. Ruleset v1 Specification Modal */
interface RulesetSpecModalProps {
  onClose: () => void;
}

export const RulesetSpecModal: React.FC<RulesetSpecModalProps> = ({ onClose }) => {
  return (
    <ModalShell
      title="分流规则组 v1 规范（RULESET-SPEC）"
      subtitle="最大 2 MiB · 最多 64 组 · 共 5,000 条规则 · UTF-8 YAML / JSON"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <div className="max-h-[65vh] overflow-y-auto space-y-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        <div>
          <h3 className="font-semibold text-slate-900 dark:text-white mb-1.5">出站路径与 DNS 绑定</h3>
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#0B0F17]">
                  <th className="py-2 px-3">outbound</th>
                  <th className="py-2 px-3">流量路径</th>
                  <th className="py-2 px-3">DNS 解析器</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05] font-mono">
                <tr>
                  <td className="py-2 px-3 text-emerald-600 dark:text-emerald-400">chain</td>
                  <td className="py-2 px-3 font-sans">Tyty → GCP SSH（丢弃该路径 UDP）</td>
                  <td className="py-2 px-3">dns-gcp (经 GCP DoH)</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-sky-600 dark:text-sky-400">tyty</td>
                  <td className="py-2 px-3 font-sans">仅 Tyty 独立 Mihomo 上游</td>
                  <td className="py-2 px-3">dns-remote (经 Tyty DoH)</td>
                </tr>
                <tr>
                  <td className="py-2 px-3">direct</td>
                  <td className="py-2 px-3 font-sans">本机直连（先解析再防直连校对）</td>
                  <td className="py-2 px-3">dns-direct (223.5.5.5)</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 text-red-600 dark:text-red-400">reject</td>
                  <td className="py-2 px-3 font-sans">直接拦截并拒绝 DNS 查询</td>
                  <td className="py-2 px-3">reject</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h3 className="font-semibold text-slate-900 dark:text-white mb-1.5">匹配优先级</h3>
          <ol className="list-decimal pl-5 space-y-1">
            <li>系统优先拦截 <code className="font-mono">play.googleapis.com</code> 及其子域名，以及 GCP 端点 IPv4（含 IPv4 映射 IPv6）。</li>
            <li>分应用模式下，白名单外的 TUN 流量走受保护的本机直连路径。</li>
            <li>分流策略按自上而下顺序检查已启用分组，组内任一规则命中即采用该组出站。</li>
            <li>未命中任何分组时采用 <code className="font-mono">default_outbound</code>（默认 <code className="font-mono">tyty</code>）。</li>
          </ol>
        </div>

        <div>
          <h3 className="font-semibold text-slate-900 dark:text-white mb-1.5">防直连约束</h3>
          <p>
            导入或编辑规则时，若启用的 <code className="font-mono">direct</code> 分组包含 GCP 端点 IP、覆盖 GCP 端点的 CIDR 网段，或使用 <code className="font-mono">0.0.0.0/0</code> / <code className="font-mono">::/0</code> 全网直连规则，将被立即拒绝。
          </p>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg bg-slate-900 dark:bg-white/[0.12] px-4 text-xs font-semibold text-white"
          >
            关闭
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
