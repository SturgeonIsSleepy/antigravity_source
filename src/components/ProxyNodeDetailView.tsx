import React, { useState } from 'react';
import { Check, Copy, Power, Server } from 'lucide-react';
import type { ConnectionStatus, GeoPoint, RememberedGeoState, TytyNode } from '../types/proxy';
import { buildTytyExitInfo } from '../core/demoData';

interface ProxyNodeDetailViewProps {
  node: TytyNode;
  siblingNodes: TytyNode[];
  geo: GeoPoint;
  connectionStatus: ConnectionStatus;
  rememberedGeo: RememberedGeoState;
  onSelectNode: (node: TytyNode) => void;
  onToggleConnect: () => void;
}

function formatCoord(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${ns}, ${Math.abs(lon).toFixed(2)}°${ew}`;
}

export const ProxyNodeDetailView: React.FC<ProxyNodeDetailViewProps> = ({
  node,
  siblingNodes,
  geo,
  connectionStatus,
  rememberedGeo,
  onSelectNode,
  onToggleConnect,
}) => {
  const [copiedIp, setCopiedIp] = useState(false);

  const info = buildTytyExitInfo(node);
  const isConnected = connectionStatus === 'connected';
  const isBusy = connectionStatus === 'connecting' || connectionStatus === 'disconnecting';
  const isRemembered = rememberedGeo.hasConnectedOnce && rememberedGeo.firstNodeId === node.id;

  const handleCopyIp = () => {
    void navigator.clipboard?.writeText(node.exitIp);
    setCopiedIp(true);
    window.setTimeout(() => setCopiedIp(false), 1400);
  };

  const detailRows: Array<{ label: string; value: string; mono?: boolean; copyable?: boolean }> = [
    { label: '归属商', value: node.provider },
    { label: '节点类型', value: '中转服务器' },
    { label: '出口 IP', value: node.exitIp, mono: true, copyable: true },
    { label: '接入地址', value: `${node.server}:${node.port}`, mono: true },
    { label: '传输协议', value: `${node.protocol.toUpperCase()} · TLS 1.3`, mono: true },
    { label: '节点延迟', value: `${node.latencyMs} ms`, mono: true },
    { label: '地区位置', value: `${node.exitCountry} · ${geo.city} (${geo.code})` },
    { label: '地理坐标', value: formatCoord(geo.lat, geo.lon), mono: true },
    { label: '自治系统', value: node.exitAsn, mono: true },
    { label: '机房组织', value: node.exitOrg },
    {
      label: 'IP 属性',
      value: info.ip_type,
    },
    {
      label: '纯净度',
      value: `${info.purity_level} · 风险分 ${node.fraudScore} / 100`,
      mono: true,
    },
    {
      label: '首次连接记忆',
      value: isRemembered ? `已记忆 (${rememberedGeo.connectedAt ?? '已锁定'})` : '未锁定',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Node Summary Header */}
      <section className="rounded-xl border border-slate-700/60 bg-[#121e31]/75 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-blue-300 font-medium">
              {node.provider} · {geo.city}
            </div>
            <div className="mt-0.5 text-sm font-semibold text-slate-100 truncate">
              {node.name}
            </div>
            <div className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
              {node.exitIp} · {node.latencyMs}ms
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onToggleConnect}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isConnected
                ? 'border border-blue-400/40 bg-blue-500/20 text-blue-200 hover:bg-blue-500/30'
                : 'bg-blue-600 text-white hover:bg-blue-500'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            <span>{isConnected ? '已连接使用' : isBusy ? '处理中' : '连接此节点'}</span>
          </button>
        </div>
      </section>

      {/* Complete Node Specification Table */}
      <section
        aria-label="代理节点详细信息"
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
                  aria-label="复制节点出口 IP"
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

      {/* Quick Switch Among Same Provider's Nodes */}
      {siblingNodes.length > 1 && (
        <section className="space-y-2">
          <h3 className="px-1 text-xs font-semibold text-slate-300">{node.provider} 节点</h3>
          <div className="rounded-xl border border-slate-700/60 bg-[#121e31]/70 divide-y divide-slate-700/50">
            {siblingNodes.map((n) => {
              const active = n.id === node.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectNode(n)}
                  className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition-colors ${
                    active
                      ? 'bg-blue-600/20 text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Server className="h-3.5 w-3.5 shrink-0 text-blue-300/80" />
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
