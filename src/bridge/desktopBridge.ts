/**
 * Lightweight, zero-dependency PC desktop host bridge.
 *
 * Allows this frontend bundle (`dist/`) to be embedded directly inside:
 * 1. Windows WebView2 (C# `Launcher.cs` / PowerShell host via `window.chrome.webview`)
 * 2. Electron / Tauri preload (`window.__PROXY_DESKTOP_BRIDGE__.invoke`)
 * 3. Local `ProxyCore.py` HTTP control API (`window.__PROXY_API_BASE__` or `?api=http://127.0.0.1:PORT`)
 * 4. Standalone browser preview (graceful no-op fallback)
 */

export type DesktopHostMode = 'webview2' | 'preload' | 'http' | 'standalone';

export type ProxyBridgeCommand =
  | { type: 'getState' }
  | {
      type: 'connect';
      payload: {
        routePolicy: string;
        accessMode: string;
        selectedNode: string | null;
        gcpIp: string;
        localPort: number;
      };
    }
  | { type: 'disconnect' }
  | { type: 'setRoutePolicy'; payload: { routePolicy: string } }
  | { type: 'syncFirewall'; payload: { sourceCidr: string; nodeId?: string } }
  | { type: 'rotateGcpIp'; payload: { currentIp: string; zone: string } }
  | { type: 'saveRuleset'; payload: { name: string; yaml: string } }
  | { type: 'listProcesses' }
  | { type: 'copyText'; payload: { text: string } };

export interface BridgeInvokeResult<T = unknown> {
  handled: boolean;
  mode: DesktopHostMode;
  data?: T;
  error?: string;
}

export interface PreloadBridgeApi {
  invoke: (type: string, payload?: unknown) => Promise<unknown>;
  onEvent?: (listener: (event: { type: string; payload?: unknown }) => void) => () => void;
}

export interface WebView2Host {
  postMessage: (message: unknown) => void;
  addEventListener?: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
  removeEventListener?: (type: 'message', listener: (ev: { data: unknown }) => void) => void;
}

export interface BridgeHostEnv {
  chrome?: { webview?: WebView2Host };
  __PROXY_DESKTOP_BRIDGE__?: PreloadBridgeApi;
  __PROXY_API_BASE__?: string;
  location?: { search?: string };
  fetch?: typeof fetch;
}

export interface DesktopBridge {
  readonly mode: DesktopHostMode;
  readonly apiBase: string | null;
  invoke: <T = unknown>(command: ProxyBridgeCommand) => Promise<BridgeInvokeResult<T>>;
  subscribe: (listener: (event: { type: string; payload?: unknown }) => void) => () => void;
}

function resolveApiBase(env: BridgeHostEnv): string | null {
  if (typeof env.__PROXY_API_BASE__ === 'string' && env.__PROXY_API_BASE__.trim()) {
    return env.__PROXY_API_BASE__.trim().replace(/\/+$/, '');
  }
  const search = env.location?.search;
  if (typeof search === 'string' && search.includes('api=')) {
    try {
      const params = new URLSearchParams(search);
      const raw = params.get('api')?.trim();
      if (raw && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(raw)) {
        return raw.replace(/\/+$/, '');
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function detectDesktopHostMode(env?: BridgeHostEnv): DesktopHostMode {
  const host: BridgeHostEnv = env ?? (typeof window !== 'undefined' ? (window as unknown as BridgeHostEnv) : {});
  if (host.__PROXY_DESKTOP_BRIDGE__ && typeof host.__PROXY_DESKTOP_BRIDGE__.invoke === 'function') {
    return 'preload';
  }
  if (host.chrome?.webview && typeof host.chrome.webview.postMessage === 'function') {
    return 'webview2';
  }
  if (resolveApiBase(host)) {
    return 'http';
  }
  return 'standalone';
}

export function createDesktopBridge(env?: BridgeHostEnv): DesktopBridge {
  const host: BridgeHostEnv = env ?? (typeof window !== 'undefined' ? (window as unknown as BridgeHostEnv) : {});
  const mode = detectDesktopHostMode(host);
  const apiBase = mode === 'http' ? resolveApiBase(host) : null;

  const invoke = async <T = unknown>(command: ProxyBridgeCommand): Promise<BridgeInvokeResult<T>> => {
    const payload = 'payload' in command ? command.payload : undefined;

    if (mode === 'preload' && host.__PROXY_DESKTOP_BRIDGE__) {
      try {
        const data = (await host.__PROXY_DESKTOP_BRIDGE__.invoke(command.type, payload)) as T;
        return { handled: true, mode, data };
      } catch (err) {
        return {
          handled: true,
          mode,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    if (mode === 'webview2' && host.chrome?.webview) {
      try {
        host.chrome.webview.postMessage({
          source: 'proxy-desktop-ui',
          type: command.type,
          payload,
          ts: Date.now(),
        });
        return { handled: true, mode };
      } catch (err) {
        return {
          handled: true,
          mode,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    if (mode === 'http' && apiBase) {
      const fetchFn = host.fetch ?? (typeof fetch !== 'undefined' ? fetch : undefined);
      if (!fetchFn) {
        return { handled: false, mode, error: 'fetch unavailable' };
      }
      try {
        const res = await fetchFn(`${apiBase}/api/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: command.type, payload }),
        });
        if (!res.ok) {
          return { handled: true, mode, error: `HTTP ${res.status}` };
        }
        const data = (await res.json().catch(() => undefined)) as T;
        return { handled: true, mode, data };
      } catch (err) {
        return {
          handled: false,
          mode,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    return { handled: false, mode: 'standalone' };
  };

  const subscribe = (listener: (event: { type: string; payload?: unknown }) => void): (() => void) => {
    if (mode === 'preload' && host.__PROXY_DESKTOP_BRIDGE__?.onEvent) {
      return host.__PROXY_DESKTOP_BRIDGE__.onEvent(listener);
    }
    const wv = host.chrome?.webview;
    if (mode === 'webview2' && wv && typeof wv.addEventListener === 'function') {
      const handler = (ev: { data: unknown }) => {
        if (ev.data && typeof ev.data === 'object' && 'type' in ev.data) {
          const msg = ev.data as { type: string; payload?: unknown };
          listener({ type: msg.type, payload: msg.payload });
        }
      };
      wv.addEventListener('message', handler);
      return () => wv.removeEventListener?.('message', handler);
    }
    return () => {};
  };

  return { mode, apiBase, invoke, subscribe };
}
