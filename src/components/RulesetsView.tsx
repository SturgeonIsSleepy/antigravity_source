import React, { useState } from 'react';
import {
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
  domain_suffix: 'SUFFIX',
  domain: 'DOMAIN',
  domain_keyword: 'KEYWORD',
  ip_cidr: 'CIDR',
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
  onRoutePreview,
}) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const [previewDomain, setPreviewDomain] = useState('');
  const [previewOutput, setPreviewOutput] = useState<RouteMatch | null>(null);
  const [previewError, setPreviewError] = useState('');

  const [newRuleType, setNewRuleType] = useState<RuleType>('domain_suffix');
  const [newRuleValue, setNewRuleValue] = useState('');
  const [ruleEditError, setRuleEditError] = useState('');

  const runPreview = (domainOverride?: string) => {
    const target = domainOverride !== undefined ? domainOverride : previewDomain;
    if (domainOverride !== undefined) setPreviewDomain(domainOverride);
    try {
      const match = previewRoute({
        domain: target,
        process: '',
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
        `${targetGroup.enabled ? '启用' : '停用'}分组 ${targetGroup.name}${connected ? '（重连生效）' : ''}`,
      );
    } catch (err) {
      setRuleEditError(err instanceof Error ? err.message : '切换分组失败');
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
      onUpdateRuleset(validated, `向 ${ruleset.groups[groupIndex].name} 添加规则`);
    } catch (err) {
      setRuleEditError(err instanceof Error ? err.message : '规则无效');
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
    onUpdateRuleset(validated, `移除 ${ruleset.groups[groupIndex].name} 规则`);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
          <span className="font-sans font-medium text-slate-200">{summary.name}</span>
          <span>·</span>
          <span>{summary.total_rules} 条</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>导入</span>
          </button>
          <button
            type="button"
            onClick={onExportYaml}
            aria-label="导出 YAML"
            title="导出 YAML"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-600/40 bg-slate-800/70 text-slate-300 hover:bg-slate-700/80 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onResetExample}
            aria-label="恢复默认规则"
            title="恢复默认规则"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-600/40 bg-slate-800/70 text-slate-300 hover:bg-slate-700/80 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Route Test Input */}
      <div className="space-y-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runPreview();
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={previewDomain}
              onChange={(e) => setPreviewDomain(e.target.value)}
              placeholder="测试域名或 IP"
              aria-label="测试目标域名或 IP"
              className="h-9 w-full rounded-lg border border-slate-600/40 bg-[#09101c] pl-8 pr-3 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400"
            />
          </div>
          <button
            type="submit"
            className="h-9 rounded-lg border border-slate-600/40 bg-slate-800 px-3.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
          >
            检测
          </button>
        </form>

        {previewError && (
          <p role="alert" className="text-xs text-slate-300">
            {previewError}
          </p>
        )}

        {previewOutput && (
          <div
            data-testid="route-preview-result"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-600/40 bg-[#09101c] px-3 py-2 text-xs font-mono"
          >
            <span className="text-slate-200">{previewOutput.domain}</span>
            <span className="text-blue-300">{previewOutput.route}</span>
            <span className="text-slate-400">{previewOutput.group}</span>
          </div>
        )}
      </div>

      {ruleEditError && (
        <div
          role="alert"
          className="rounded-lg border border-slate-500/40 bg-slate-800/80 px-3 py-2 text-xs text-slate-200"
        >
          {ruleEditError}
        </div>
      )}

      {/* Rule Groups */}
      <div className="rounded-xl border border-slate-700/60 bg-[#121e31]/70 overflow-hidden divide-y divide-slate-700/50">
        {ruleset.groups.map((group, gIdx) => {
          const expanded = expandedIndex === gIdx;
          return (
            <div key={`${group.name}-${gIdx}`}>
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-slate-800/40 transition-colors">
                <button
                  type="button"
                  onClick={() => {
                    setRuleEditError('');
                    setExpandedIndex(expanded ? null : gIdx);
                  }}
                  aria-expanded={expanded}
                  className="flex flex-1 min-w-0 items-center gap-2 text-left"
                >
                  {expanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                  <span
                    className={`text-xs font-medium truncate ${
                      group.enabled ? 'text-slate-100' : 'text-slate-500 line-through'
                    }`}
                  >
                    {group.name}
                  </span>
                </button>

                <div className="flex items-center gap-3 shrink-0 text-[11px]">
                  <span className="text-blue-300/90 font-medium whitespace-nowrap">
                    {ROUTE_LABELS[group.outbound]}
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">{group.rules.length}</span>
                  <button
                    type="button"
                    onClick={() => handleToggleGroup(gIdx)}
                    aria-label={`${group.enabled ? '停用' : '启用'}分组 ${group.name}`}
                    className={`h-6 rounded-md border px-2 text-[11px] transition-colors ${
                      group.enabled
                        ? 'border-blue-400/40 bg-blue-500/15 text-blue-200'
                        : 'border-slate-600/50 text-slate-500'
                    }`}
                  >
                    {group.enabled ? '开' : '关'}
                  </button>
                </div>
              </div>

              {expanded && (
                <div className="border-t border-slate-700/50 bg-[#0a1220] px-3.5 py-3 space-y-2.5">
                  <form onSubmit={(e) => handleAddRule(gIdx, e)} className="flex gap-1.5">
                    <select
                      value={newRuleType}
                      onChange={(e) => setNewRuleType(e.target.value as RuleType)}
                      aria-label="规则类型"
                      className="h-8 w-24 rounded-lg border border-slate-600/40 bg-[#121e31] px-2 text-[11px] font-mono text-slate-200 focus-visible:outline-none"
                    >
                      <option value="domain_suffix">SUFFIX</option>
                      <option value="domain">DOMAIN</option>
                      <option value="domain_keyword">KEYWORD</option>
                      <option value="ip_cidr">CIDR</option>
                    </select>
                    <input
                      type="text"
                      value={newRuleValue}
                      onChange={(e) => setNewRuleValue(e.target.value)}
                      placeholder={newRuleType === 'ip_cidr' ? '198.51.100.0/24' : 'example.com'}
                      aria-label="规则值"
                      className="h-8 flex-1 min-w-0 rounded-lg border border-slate-600/40 bg-[#121e31] px-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus-visible:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="添加规则"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-700 text-slate-100 hover:bg-slate-600"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>

                  <div className="divide-y divide-slate-800/80 max-h-48 overflow-y-auto">
                    {group.rules.map((rule, rIdx) => (
                      <div
                        key={`${rule.type}:${rule.value}`}
                        className="flex items-center justify-between gap-2 py-1.5 text-[11px] font-mono"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-slate-500 shrink-0">{RULE_TYPE_LABELS[rule.type]}</span>
                          <span className="text-slate-200 truncate">{rule.value}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveRule(gIdx, rIdx)}
                          aria-label={`删除 ${rule.value}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-500 hover:text-slate-200"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
