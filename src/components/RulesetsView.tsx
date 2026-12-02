import React, { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Download,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ProxySettings,
  RouteMatch,
  RuleType,
  Ruleset,
  RulesetSummary,
} from '../types/proxy';
import {
  ROUTE_LABELS,
  previewRoute,
  validateRuleset,
} from '../core/rulesetEngine';

interface RulesetsViewProps {
  ruleset: Ruleset;
  summary: RulesetSummary;
  settings: ProxySettings;
  gcpIp: string;
  connected: boolean;
  onUpdateRuleset: (next: Ruleset, message: string) => void;
  onOpenImport: () => void;
  onExportYaml: () => void;
  onResetExample: () => void;
  onOpenSpec: () => void;
  onRoutePreview?: (match: RouteMatch) => void;
}

const RULE_TYPE_LABELS: Record<RuleType, string> = {
  domain_suffix: 'DOMAIN-SUFFIX',
  domain: 'DOMAIN',
  domain_keyword: 'DOMAIN-KEYWORD',
  ip_cidr: 'IP-CIDR',
};

export const RulesetsView: React.FC<RulesetsViewProps> = ({
  ruleset,
  summary,
  settings,
  gcpIp,
  connected,
  onUpdateRuleset,
  onOpenImport,
  onExportYaml,
  onResetExample,
  onOpenSpec,
  onRoutePreview,
}) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const [previewDomain, setPreviewDomain] = useState('');
  const [previewProcess, setPreviewProcess] = useState('');
  const [previewOutput, setPreviewOutput] = useState<RouteMatch | null>(null);
  const [previewError, setPreviewError] = useState('');

  // Inline add-rule form inside an expanded group
  const [newRuleType, setNewRuleType] = useState<RuleType>('domain_suffix');
  const [newRuleValue, setNewRuleValue] = useState('');
  const [ruleEditError, setRuleEditError] = useState('');

  const runPreview = (domainOverride?: string) => {
    const target = domainOverride !== undefined ? domainOverride : previewDomain;
    if (domainOverride !== undefined) setPreviewDomain(domainOverride);
    try {
      const match = previewRoute({
        domain: target,
        process: settings.access_mode === 'per_app' ? previewProcess : '',
        settings,
        ruleset,
        gcpIp,
      });
      setPreviewOutput(match);
      setPreviewError('');
      onRoutePreview?.(match);
    } catch (err) {
      setPreviewOutput(null);
      setPreviewError(err instanceof Error ? err.message : '预览失败');
    }
  };

  const handleToggleGroup = (index: number) => {
    setRuleEditError('');
    const nextGroups = ruleset.groups.map((g, idx) =>
      idx === index ? { ...g, enabled: !g.enabled } : g,
    );
    try {
      const validated = validateRuleset(
        {
          version: ruleset.version,
          name: ruleset.name,
          description: ruleset.description,
          default_outbound: ruleset.default_outbound,
          groups: nextGroups,
        },
        gcpIp,
        { source: ruleset.source, imported_at: Date.now() },
      );
      const targetGroup = nextGroups[index];
      onUpdateRuleset(
        validated,
        `已${targetGroup.enabled ? '启用' : '停用'}分组「${targetGroup.name}」${connected ? '，重新连接后生效' : ''}。`,
      );
    } catch (err) {
      setRuleEditError(err instanceof Error ? err.message : '切换分组状态失败');
    }
  };

  const handleAddRule = (groupIndex: number, e: React.FormEvent) => {
    e.preventDefault();
    setRuleEditError('');
    const nextGroups = ruleset.groups.map((g, idx) =>
      idx === groupIndex
        ? { ...g, rules: [...g.rules, { type: newRuleType, value: newRuleValue.trim() }] }
        : g,
    );
    try {
      const validated = validateRuleset(
        {
          version: ruleset.version,
          name: ruleset.name,
          description: ruleset.description,
          default_outbound: ruleset.default_outbound,
          groups: nextGroups,
        },
        gcpIp,
        { source: ruleset.source, imported_at: Date.now() },
      );
      setNewRuleValue('');
      onUpdateRuleset(
        validated,
        `已向「${ruleset.groups[groupIndex].name}」添加规则${connected ? '，重新连接后生效' : ''}。`,
      );
    } catch (err) {
      setRuleEditError(err instanceof Error ? err.message : '规则校验未通过');
    }
  };

  const handleRemoveRule = (groupIndex: number, ruleIndex: number) => {
    setRuleEditError('');
    const nextGroups = ruleset.groups.map((g, idx) =>
      idx === groupIndex ? { ...g, rules: g.rules.filter((_, rIdx) => rIdx !== ruleIndex) } : g,
    );
    const validated = validateRuleset(
      {
        version: ruleset.version,
        name: ruleset.name,
        description: ruleset.description,
        default_outbound: ruleset.default_outbound,
        groups: nextGroups,
      },
      gcpIp,
      { source: ruleset.source, imported_at: Date.now() },
    );
    onUpdateRuleset(validated, `已从「${ruleset.groups[groupIndex].name}」移除规则。`);
  };

  const outboundTextColor = (outbound: string) => {
    if (outbound === 'chain') return 'text-emerald-600 dark:text-emerald-400';
    if (outbound === 'tyty') return 'text-sky-600 dark:text-sky-400';
    if (outbound === 'reject') return 'text-red-600 dark:text-red-400';
    return 'text-slate-600 dark:text-slate-400';
  };

  return (
    <div className="space-y-6">
      {/* Ruleset Header & Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-950 dark:text-white">
            {summary.name}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">{summary.source || '内联规则组'}</span>
            <span aria-hidden="true">·</span>
            <span>默认出站 {ROUTE_LABELS[summary.default_outbound]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              链式 {summary.counts.chain} · 仅 Tyty {summary.counts.tyty} · 直连 {summary.counts.direct} · 拦截 {summary.counts.reject}
            </span>
          </div>
          {summary.description && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{summary.description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-[#041C13] dark:hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>导入规则组</span>
          </button>
          <button
            type="button"
            onClick={onExportYaml}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出 YAML</span>
          </button>
          <button
            type="button"
            onClick={onResetExample}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>恢复示例</span>
          </button>
          <button
            type="button"
            onClick={onOpenSpec}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#172030] px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1E2A3E] transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>规则规范</span>
          </button>
        </div>
      </div>

      {/* Live Route Preview Simulator */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            实时路由命中预览
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>快速试测：</span>
            {['api.chatgpt.com', 'baidu.com', 'play.googleapis.com', gcpIp].map((sample, idx) => (
              <React.Fragment key={sample}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <button
                  type="button"
                  onClick={() => runPreview(sample)}
                  className="font-mono text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 hover:underline transition-colors"
                >
                  {sample}
                </button>
              </React.Fragment>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runPreview();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={previewDomain}
              onChange={(e) => setPreviewDomain(e.target.value)}
              placeholder="输入域名、IP 或完整 URL（如 https://claude.ai）"
              aria-label="预览目标域名或 IP"
              className="h-10 w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] pl-9 pr-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
            />
          </div>
          <input
            type="text"
            value={previewProcess}
            onChange={(e) => setPreviewProcess(e.target.value)}
            disabled={settings.access_mode !== 'per_app'}
            placeholder={
              settings.access_mode === 'per_app' ? '进程名（如 chrome.exe）' : '分应用模式下可填进程名'
            }
            aria-label="预览进程名"
            className="h-10 sm:w-52 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] px-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 disabled:opacity-45"
          />
          <button
            type="submit"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-slate-900 dark:bg-white/[0.12] px-5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-white/[0.18] transition-colors whitespace-nowrap shrink-0"
          >
            预览走向
          </button>
        </form>

        {previewError && (
          <p role="alert" className="text-xs font-medium text-amber-600 dark:text-amber-400">
            {previewError}
          </p>
        )}

        {previewOutput && (
          <div
            data-testid="route-preview-result"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0B0F17] px-4 py-3 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                {previewOutput.domain}
              </span>
              <span className="text-slate-400">→</span>
              <span className={`font-semibold ${outboundTextColor(previewOutput.outbound)}`}>
                {previewOutput.route}
              </span>
              {settings.access_mode === 'per_app' && !previewProcess.trim() && (
                <span className="text-slate-400">（白名单内应用）</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400 font-mono">
              <span>命中 {previewOutput.group}</span>
              <span aria-hidden="true">/</span>
              <span>{previewOutput.rule}</span>
              <span aria-hidden="true">·</span>
              <span>DNS {previewOutput.dns}</span>
            </div>
          </div>
        )}
      </section>

      {/* Rule Edit Validation Error Banner */}
      {ruleEditError && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
        >
          {ruleEditError}
        </div>
      )}

      {/* Rule Groups Accordion Table */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111722] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#0D131E] text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>规则分组（按自上而下优先顺序匹配，共 {ruleset.groups.length} 组）</span>
          <span className="font-mono tabular-nums">已启用 {summary.enabled_group_count} / {summary.group_count}</span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/[0.07]">
          {ruleset.groups.map((group, gIdx) => {
            const expanded = expandedIndex === gIdx;
            return (
              <div key={`${group.name}-${gIdx}`}>
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                  <button
                    type="button"
                    onClick={() => {
                      setRuleEditError('');
                      setExpandedIndex(expanded ? null : gIdx);
                    }}
                    aria-expanded={expanded}
                    className="flex flex-1 min-w-0 items-center gap-2.5 text-left focus-visible:outline-none focus-visible:underline"
                  >
                    {expanded ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <span className="font-mono text-xs tabular-nums text-slate-400 shrink-0">
                      {String(gIdx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`text-sm font-medium truncate ${
                        group.enabled
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-400 dark:text-slate-500 line-through'
                      }`}
                    >
                      {group.name}
                    </span>
                  </button>

                  <div className="flex items-center gap-5 shrink-0 text-xs">
                    <span className={`font-medium whitespace-nowrap ${outboundTextColor(group.outbound)}`}>
                      {ROUTE_LABELS[group.outbound]}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 w-14 text-right">
                      {group.rules.length} 条
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleGroup(gIdx)}
                      aria-label={`${group.enabled ? '停用' : '启用'}分组 ${group.name}`}
                      className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        group.enabled
                          ? 'border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
                          : 'border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {group.enabled ? '已启用' : '已停用'}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-slate-100 dark:border-white/[0.05] bg-slate-50/50 dark:bg-[#0C111B] px-5 py-4 space-y-4">
                    {/* Add Rule Form */}
                    <form onSubmit={(e) => handleAddRule(gIdx, e)} className="flex flex-col sm:flex-row gap-2">
                      <div className="relative sm:w-44">
                        <select
                          value={newRuleType}
                          onChange={(e) => setNewRuleType(e.target.value as RuleType)}
                          aria-label="选择新规则类型"
                          className="appearance-none h-9 w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111722] pl-3 pr-8 text-xs font-mono text-slate-800 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                        >
                          <option value="domain_suffix">DOMAIN-SUFFIX</option>
                          <option value="domain">DOMAIN</option>
                          <option value="domain_keyword">DOMAIN-KEYWORD</option>
                          <option value="ip_cidr">IP-CIDR / IP-CIDR6</option>
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      </div>
                      <input
                        type="text"
                        value={newRuleValue}
                        onChange={(e) => setNewRuleValue(e.target.value)}
                        placeholder={
                          newRuleType === 'ip_cidr' ? '例如 198.51.100.0/24' : '例如 cursor.sh'
                        }
                        aria-label="输入规则值"
                        className="h-9 flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111722] px-3 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                      />
                      <button
                        type="submit"
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-white/[0.1] px-3.5 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-white/[0.16] whitespace-nowrap shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>添加规则</span>
                      </button>
                    </form>

                    {/* Rules Grid */}
                    {group.rules.length === 0 ? (
                      <p className="text-xs text-slate-400 py-2">该分组当前暂无规则条目。</p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 divide-y md:divide-y-0 divide-slate-100 dark:divide-white/[0.05]">
                        {group.rules.map((rule, rIdx) => (
                          <div
                            key={`${rule.type}:${rule.value}`}
                            className="flex items-center justify-between gap-2 py-2 border-b border-slate-200/60 dark:border-white/[0.05] text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 font-mono">
                              <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                                {RULE_TYPE_LABELS[rule.type]}
                              </span>
                              <span className="text-slate-800 dark:text-slate-200 truncate">
                                {rule.value}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveRule(gIdx, rIdx)}
                              aria-label={`删除规则 ${rule.value}`}
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
