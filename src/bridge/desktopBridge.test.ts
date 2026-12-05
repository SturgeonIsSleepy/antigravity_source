import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDesktopBridge, detectDesktopHostMode } from './desktopBridge';

describe('desktopBridge host detection & dispatch', () => {
  it('defaults to standalone mode when no desktop host is injected', async () => {
    assert.equal(detectDesktopHostMode({}), 'standalone');
    const bridge = createDesktopBridge({});
    assert.equal(bridge.mode, 'standalone');
    const res = await bridge.invoke({ type: 'disconnect' });
    assert.equal(res.handled, false);
    assert.equal(res.mode, 'standalone');
  });

  it('detects Windows WebView2 host and posts structured messages', async () => {
    const posted: unknown[] = [];
    const env = {
      chrome: {
        webview: {
          postMessage: (msg: unknown) => {
            posted.push(msg);
          },
        },
      },
    };
    assert.equal(detectDesktopHostMode(env), 'webview2');
    const bridge = createDesktopBridge(env);
    const res = await bridge.invoke({
      type: 'setRoutePolicy',
      payload: { routePolicy: 'split' },
    });
    assert.equal(res.handled, true);
    assert.equal(res.mode, 'webview2');
    assert.equal(posted.length, 1);
    assert.equal((posted[0] as { type: string }).type, 'setRoutePolicy');
  });

  it('detects Electron/Tauri preload IPC bridge and returns host result', async () => {
    const env = {
      __PROXY_DESKTOP_BRIDGE__: {
        invoke: async (type: string, payload?: unknown) => ({ ok: true, type, payload }),
      },
    };
    assert.equal(detectDesktopHostMode(env), 'preload');
    const bridge = createDesktopBridge(env);
    const res = await bridge.invoke<{ ok: boolean; type: string }>({ type: 'getState' });
    assert.equal(res.handled, true);
    assert.equal(res.mode, 'preload');
    assert.equal(res.data?.ok, true);
    assert.equal(res.data?.type, 'getState');
  });

  it('restricts query-string HTTP API base to localhost/127.0.0.1 only', () => {
    assert.equal(
      detectDesktopHostMode({ location: { search: '?api=http://127.0.0.1:18080' } }),
      'http',
    );
    assert.equal(
      detectDesktopHostMode({ location: { search: '?api=https://evil.example.com' } }),
      'standalone',
    );
  });
});
