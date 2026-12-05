import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Power,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  ConnectionStatus,
  FirewallSyncState,
  GcpRotationState,
  GeoPoint,
  SecurityLayerStatus,
  TytyNode,
} from '../types/proxy';
import { buildGcpExitInfo } from '../core/demoData';
import { isValidIpv4 } from '../core/rulesetEngine';

interface GcpSecurityViewProps {
  landingNode: TytyNode;
  landingNodes: TytyNode[];
  geo: GeoPoint;
  gcpIp: string;
  connectionStatus: ConnectionStatus;
  firewall: FirewallSyncState;
  rotation: GcpRotationState;
  securityLayers: SecurityLayerStatus[];
  onSelectLandingNode: (node: TytyNode) => void;
  onToggleConnect: () => void;
  onSaveEndpoint: (ip: string) => string | null;
  onManualSync: () => void;
  onPrecheckRotation: () => void;
  onApplyRotation: () => void;
}

function formatCoord(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${ns}, ${Math.abs(lon).toFixed(2)}°${ew}`;
}

export const GcpSecurityView: React.FC<GcpSecurityViewProps> = ({
  landingNode,
  landingNodes,
  geo,
  gcpIp,
  connectionStatus,
  firewall,
  rotation,
  securityLayers,
  onSelectLandingNode,
  onToggleConnect,
  onSaveEndpoint,
  onManualSync,
  onPrecheckRotation,
  onApplyRotation,
}) => {
  const [endpointInput, setEndpointInput] = useState(gcpIp);
  const [endpointError, setEndpointError] = useState('');
  const [copiedIp, setCopiedIp] = useState(false);

  const connected = connectionStatus === 'connected';
  const isBusy = connectionStatus === 'connecting' || connectionStatus === 'disconnecting';
  const exitInfo = buildGcpExitInfo(gcpIp);

  useEffect(() => {
    setEndpointInput(gcpIp);
  }, [gcpIp]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = endpointInput.trim();
    if (!isValidIpv4(trimmed)) {
      setEndpointError('IPv4 格式无效');
      return;
    }
    const err = onSaveEndpoint(trimmed);
    setEndpointError(err ?? '');
  };

  const handleCopyIp = () => {
    void navigator.clipboard?.writeText(gcpIp);
    setCopiedIp(true);
    window.setTimeout(() => setCopiedIp(false), 1400);
  };

  const detailRows: Array<{ label: string; value: string; mono?: boolean; copyable?: boolean }> = [
    { label: '归属商', value: landingNode.provider },
    { label: '节点类型', value: '落地服务器' },
    { label: '出口 IP', value: gcpIp, mono: true, copyable: true },
    { label: '接入地址', value: `${landingNode.server}:${landingNode.port}`, mono: true },
    { label: '传输协议', value: 'SSH Tunnel · 经中转转发', mono: true },
    { label: '节点延迟', value: `${landingNode.latencyMs} ms`, mono: true },
    { label: '地区位置', value: `${landingNode.exitCountry} · ${geo.city} (${geo.code})` },
    { label: '地理坐标', value: formatCoord(geo.lat, geo.lon), mono: true },
    { label: '自治系统', value: landingNode.exitAsn, mono: true },
    { label: '机房组织', value: landingNode.exitOrg },
    {
      label: '实例规格',
      value: `${landingNode.machineType ?? rotation.machineType} · ${landingNode.networkTier ?? rotation.networkTier}`,
      mono: true,
    },
    {
      label: '纯净度',
      value: `${exitInfo.purity_level} · 风险分 ${landingNode.fraudScore} / 100`,
      mono: true,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Node Summary Header */}
      <section className="rounded-xl border border-slate-700/60 bg-[#121e31]/75 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-blue-300 font-medium">
              {landingNode.provider} · {geo.city}
            </div>
            <div className="mt-0.5 text-sm font-semibold text-slate-100 truncate">
              {landingNode.name}
            </div>
            <div className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
              {gcpIp} · {landingNode.latencyMs}ms
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onToggleConnect}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              connected
                ? 'border border-blue-400/40 bg-blue-500/20 text-blue-200 hover:bg-blue-500/30'
                : 'bg-blue-600 text-white hover:bg-blue-500'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            <span>{connected ? '已连接使用' : isBusy ? '处理中' : '连接此节点'}</span>
          </button>
        </div>
      </section>

      {/* Complete Landing Node Details */}
      <section
        aria-label="落地节点详细信息"
        className="rounded-xl border border-slate-700/60 bg-[#121e31]/70 divide-y divide-slate-700/50"
      >
        {detailRows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
            <span className="shrink-0 text-slate-400">{row.label}</span>
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`truncate text-right text-slate-100 ${
                  row.mono ? 'font-mono tabular-nums' : ''
                }`}
              >
                {row.value}
              </span>
              {row.copyable && (
                <button
                  type="button"
                  onClick={handleCopyIp}
                  aria-label="复制落地出口 IP"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-700/60 hover:text-slate-100"
                >
                  {copiedIp ? (
                    <Check className="h-3.5 w-3.5 text-blue-300" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* Endpoint & Firewall */}
      <section className="rounded-xl border border-slate-700/60 bg-[#121e31]/70 p-4 space-y-3.5">
        <form onSubmit={handleSave} className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={endpointInput}
              disabled={connected}
              onChange={(e) => {
                setEndpointInput(e.target.value);
                if (endpointError) setEndpointError('');
              }}
              placeholder="GCP IPv4"
              aria-label="GCP IPv4"
              className="h-9 flex-1 rounded-lg border border-slate-600/40 bg-[#09101c] px-3 font-mono text-xs tabular-nums text-slate-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={connected}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-45 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              <span>保存</span>
            </button>
          </div>
          {endpointError && (
            <p role="alert" className="text-xs text-slate-300">
              {endpointError}
            </p>
          )}
        </form>

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-700/50 text-xs">
          <div className="font-mono text-slate-300 tabular-nums">{firewall.sourceCidr}</div>
          <button
            type="button"
            onClick={onManualSync}
            disabled={connected || firewall.status === 'syncing'}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-600/40 bg-slate-800/80 px-3 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-45 whitespace-nowrap"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-blue-300" />
            <span>{firewall.status === 'syncing' ? '同步中' : '同步白名单'}</span>
          </button>
        </div>
      </section>

      {/* Rotate IP */}
      <section className="rounded-xl border border-slate-700/60 bg-[#121e31]/70 p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-mono text-slate-400">
          <span className="text-slate-200">{rotation.instance}</span>
          <span>{landingNode.zone ?? rotation.zone}</span>
        </div>

        <div
          data-testid="rotation-status"
          className="rounded-lg bg-[#09101c] px-3 py-2 font-mono text-xs text-slate-300"
        >
          {rotation.newIp ? `${rotation.previousIp} → ${rotation.newIp}` : rotation.message}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onPrecheckRotation}
            disabled={connected || rotation.phase === 'checking' || rotation.phase === 'rotating'}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-600/40 bg-slate-800/80 px-3 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${rotation.phase === 'checking' ? 'animate-spin' : ''}`} />
            <span>预检</span>
          </button>
          <button
            type="button"
            onClick={onApplyRotation}
            disabled={connected || rotation.phase !== 'ready'}
            className="h-8 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
          >
            更换 IP
          </button>
        </div>
      </section>

      {/* 5-Layer Shield */}
      <section className="rounded-xl border border-slate-700/60 bg-[#121e31]/70 divide-y divide-slate-700/50">
        {securityLayers.map((layer) => (
          <div key={layer.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
            <span className="text-slate-200 truncate">{layer.title}</span>
            <span className="inline-flex items-center gap-1 shrink-0 font-mono text-[11px] text-blue-300">
              {layer.status === 'active' ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : layer.status === 'warning' ? (
                <ShieldAlert className="h-3.5 w-3.5 text-slate-300" />
              ) : (
                <Clock className="h-3.5 w-3.5 text-slate-500" />
              )}
              <span className={layer.status === 'active' ? 'text-blue-300' : 'text-slate-400'}>
                {layer.status === 'active' ? '生效' : layer.status === 'warning' ? '待修' : '待命'}
              </span>
            </span>
          </div>
        ))}
      </section>

      {/* Google Cloud Region Nodes */}
      {landingNodes.length > 1 && (
        <section className="space-y-2">
          <h3 className="px-1 text-xs font-semibold text-slate-300">{landingNode.provider} 节点</h3>
          <div className="rounded-xl border border-slate-700/60 bg-[#121e31]/70 divide-y divide-slate-700/50">
            {landingNodes.map((n) => {
              const active = n.id === landingNode.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectLandingNode(n)}
                  className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition-colors ${
                    active
                      ? 'bg-blue-600/20 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-300/80" />
                    <span className="truncate font-medium">{n.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                    <span>{n.latencyMs}ms</span>
                    {active && <Check className="h-3.5 w-3.5 text-blue-300" />}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
