import React, { useState } from 'react';
import { Check, Copy, Power } from 'lucide-react';
import type { AccessMode, ConnectionStatus, GeoPoint, IpPureInfo } from '../types/proxy';
import { AppsView } from './AppsView';

interface EntryIpDetailViewProps {
  localPort: number;
  localExit: IpPureInfo;
  userGeo: GeoPoint;
  accessMode: AccessMode;
  connectionStatus: ConnectionStatus;
  processes: string[];
  onChangeAccessMode: (mode: AccessMode) => void;
  onToggleConnect: () => void;
  onSaveProcesses: (next: string[]) => void;
  onOpenProcessPicker: () => void;
}

const ACCESS_MODES: Array<{ id: AccessMode; label: string }> = [
  { id: 'global', label: '全局' },
  { id: 'per_app', label: '分应用' },
  { id: 'tun', label: 'TUN' },
];

function formatCoord(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${ns}, ${Math.abs(lon).toFixed(2)}°${ew}`;
}

export const EntryIpDetailView: React.FC<EntryIpDetailViewProps> = ({
  localPort,
  localExit,
  userGeo,
  accessMode,
  connectionStatus,
  processes,
  onChangeAccessMode,
  onToggleConnect,
  onSaveProcesses,
  onOpenProcessPicker,
}) => {
  const [copiedKey, setCopiedKey] = useState<'local' | 'public' | null>(null);

  const isConnected = connectionStatus === 'connected';
  const isBusy = connectionStatus === 'connecting' || connectionStatus === 'disconnecting';

  const handleCopy = (key: 'local' | 'public', value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1400);
  };

  const ipRows: Array<{ label: string; value: string; mono?: boolean; copyValue?: string; copyKey?: 'local' | 'public' }> = [
    {
      label: '本地入口',
      value: `127.0.0.1:${localPort}`,
      mono: true,
      copyValue: `127.0.0.1:${localPort}`,
      copyKey: 'local',
    },
    { label: '监听协议', value: 'SOCKS5 / HTTP Mixed', mono: true },
    {
      label: '当前公网 IP',
      value: localExit.ip,
      mono: true,
      copyValue: localExit.ip,
      copyKey: 'public',
    },
    { label: '归属地区', value: `${localExit.country} · ${userGeo.city} (${userGeo.code})` },
    { label: '地理坐标', value: formatCoord(userGeo.lat, userGeo.lon), mono: true },
    { label: '自治系统', value: localExit.asn, mono: true },
    { label: '运营商', value: localExit.organization },
    {
      label: 'IP 属性',
      value: localExit.ip_type,
    },
    {
      label: '纯净度',
      value: `${localExit.purity_level} · 风险分 ${localExit.fraud_score ?? 0} / 100`,
      mono: true,
    },
    { label: '探测来源', value: localExit.source, mono: true },
  ];

  return (
    <div className="space-y-4">
      {/* Primary Entry Summary */}
      <section className="rounded-xl border border-slate-700/60 bg-[#121e31]/75 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">
              住房 · {userGeo.city}
            </div>
            <div className="mt-0.5 font-mono text-base font-semibold text-slate-100 tabular-nums">
              {localExit.ip}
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
            <span>{isConnected ? '已连接' : isBusy ? '处理中' : '立即连接'}</span>
          </button>
        </div>

        {/* Access Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#09101c] p-1 border border-slate-700/50">
          {ACCESS_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={isConnected || isBusy}
              onClick={() => onChangeAccessMode(m.id)}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                accessMode === m.id
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </section>

      {/* Full Current IP Information */}
      <section aria-label="当前 IP 全部信息" className="rounded-xl border border-slate-700/60 bg-[#121e31]/70 divide-y divide-slate-700/50">
        {ipRows.map((row) => (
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
              {row.copyValue && row.copyKey && (
                <button
                  type="button"
                  onClick={() => handleCopy(row.copyKey!, row.copyValue!)}
                  aria-label={`复制${row.label}`}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-700/60 hover:text-slate-100"
                >
                  {copiedKey === row.copyKey ? (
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

      {/* Process Whitelist */}
      <section className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-semibold text-slate-300">应用白名单</h3>
        </div>
        <AppsView
          accessMode={accessMode}
          processes={processes}
          connected={isConnected}
          onSaveProcesses={onSaveProcesses}
          onOpenProcessPicker={onOpenProcessPicker}
          onSwitchToPerApp={() => onChangeAccessMode('per_app')}
        />
      </section>
    </div>
  );
};
