import { describe, expect, test } from 'bun:test';

import { loadConfig } from '../src/config.ts';
import { runSelfCheck } from '../src/index.ts';
import { StatusPoller } from '../src/poller.ts';
import { createAppHandler, startServer } from '../src/server.ts';
import { StatusStore } from '../src/store.ts';
import type { BedrockProbeResult, JavaProbeResult } from '../src/types.ts';

function assertNoPrivacyLeaks(body: string, headers: Headers): void {
  const forbidden = [
    /10\.66\.0\.2/i,
    /\b25565\b/,
    /\b19132\b/,
    /\buiui\b/i,
    /\byorozu\b/i,
    /\bcasa\b/i,
    /\bmahoraga\b/i,
    /SecretPlayer/i,
    /\bSSE\b/i,
  ];

  for (const pattern of forbidden) {
    expect(body).not.toMatch(pattern);
  }

  for (const [key, value] of headers.entries()) {
    const combined = `${key}: ${value}`;
    for (const pattern of forbidden) {
      expect(combined).not.toMatch(pattern);
    }
  }
}

async function readChunkWithTimeout(
  reader: { read(): Promise<{ done: boolean; value?: Uint8Array }> },
  timeoutMs: number,
): Promise<string | null> {
  const timer = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
  const read = reader
    .read()
    .then((res) => (res.done || !res.value ? null : new TextDecoder().decode(res.value)));
  return Promise.race([read, timer]);
}

describe('HTTP routes, privacy, i18n, and SSE', () => {
  test('serves /, /status, /api/status, /healthz, /favicon.svg with strict privacy & copy', async () => {
    const config = loadConfig({
      LISTEN_HOST: '127.0.0.1',
      LISTEN_PORT: '0',
      MC_HOST: '10.66.0.2',
      MC_JAVA_PORT: '25565',
      MC_BEDROCK_PORT: '19132',
    });

    let now = Date.UTC(2026, 4, 15, 16, 0, 0);
    let javaState: JavaProbeResult = {
      ok: true,
      latencyMs: 51,
      playersOnline: 5,
      playersMax: 40,
      version: 'Java 26.4.1',
    };
    let bedrockState: BedrockProbeResult = {
      ok: true,
      latencyMs: 53,
    };

    const store = new StatusStore(':memory:');
    const poller = new StatusPoller(config, store, {
      probeJava: () => Promise.resolve(javaState),
      probeBedrock: () => Promise.resolve(bedrockState),
      now: () => now,
    });
    await poller.probeOnce();

    const handle = startServer({ config, poller });
    const base = `http://127.0.0.1:${handle.server.port}`;

    try {
      // 1. English landing
      const enHomeRes = await fetch(`${base}/`, {
        headers: { 'Accept-Language': 'en-US,en;q=0.9' },
      });
      const enHome = await enHomeRes.text();
      expect(enHomeRes.status).toBe(200);
      expect(enHomeRes.headers.get('cache-control')).toBe('no-store');
      expect(enHomeRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(enHomeRes.headers.get('referrer-policy')).toBe('no-referrer');
      expect(enHomeRes.headers.get('content-security-policy')).toContain("default-src 'none'");
      expect(enHome).toContain('<html lang="en">');
      expect(enHome).toContain('dahdor SMP');
      expect(enHome).toContain('Java 26.4.1');
      expect(enHome).toContain('Bedrock Crossplay');
      expect(enHome).toContain('Whitelist Only');
      expect(enHome).toContain('https://dahdor.gg/discord');
      expect(enHome).toContain('Join Discord');
      expect(enHome).toContain('Server Status');
      expect(enHome).toContain('5 / 40 players');
      expect(enHome).toContain('<noscript><meta http-equiv="refresh" content="30"></noscript>');
      assertNoPrivacyLeaks(enHome, enHomeRes.headers);

      // 2. Spanish landing via Accept-Language
      const esHomeRes = await fetch(`${base}/`, {
        headers: { 'Accept-Language': 'es-VE,es;q=0.9,en;q=0.8' },
      });
      const esHome = await esHomeRes.text();
      expect(esHome).toContain('<html lang="es">');
      expect(esHome).toContain('Solo Whitelist');
      expect(esHome).toContain('Entrar al Discord');
      expect(esHome).toContain('Estado del server');
      expect(esHome).toContain('5 / 40 jugadores');
      assertNoPrivacyLeaks(esHome, esHomeRes.headers);

      // 3. Query ?lang= overrides Accept-Language
      const overrideRes = await fetch(`${base}/status?lang=es`, {
        headers: { 'Accept-Language': 'en-US,en;q=0.9' },
      });
      const esStatus = await overrideRes.text();
      expect(esStatus).toContain('<html lang="es">');
      expect(esStatus).toContain('En vivo');
      expect(esStatus).toContain('Relay ↔ Servidor');
      expect(esStatus).toContain('Todo operativo');
      assertNoPrivacyLeaks(esStatus, overrideRes.headers);

      // 4. English /status online
      const enStatusRes = await fetch(`${base}/status`, {
        headers: { 'Accept-Language': 'en-US' },
      });
      const enStatus = await enStatusRes.text();
      expect(enStatus).toContain('<html lang="en">');
      expect(enStatus).toContain('Live');
      expect(enStatus).toContain('Relay ↔ Server');
      expect(enStatus).toContain('All Systems Operational');
      expect(enStatus.match(/role="listitem"/g)?.length).toBe(48);
      assertNoPrivacyLeaks(enStatus, enStatusRes.headers);

      // 5. Outage state copy check (EN + ES)
      now += 6 * 60 * 1000;
      javaState = {
        ok: false,
        latencyMs: null,
        playersOnline: null,
        playersMax: null,
        version: null,
      };
      bedrockState = { ok: false, latencyMs: null };
      await poller.probeOnce();

      const outEnRes = await fetch(`${base}/status?lang=en`);
      const outEn = await outEnRes.text();
      expect(outEn).toContain('Server Unreachable');
      expect(outEn).toContain('Relay online');
      assertNoPrivacyLeaks(outEn, outEnRes.headers);

      const outEsRes = await fetch(`${base}/status?lang=es`);
      const outEs = await outEsRes.text();
      expect(outEs).toContain('Server sin conexión');
      expect(outEs).toContain('Relay en línea');
      assertNoPrivacyLeaks(outEs, outEsRes.headers);

      // 6. /api/status JSON
      const apiRes = await fetch(`${base}/api/status`);
      const apiText = await apiRes.text();
      expect(apiRes.status).toBe(200);
      expect(apiRes.headers.get('content-type')).toContain('application/json');
      expect(apiRes.headers.get('cache-control')).toBe('no-store');
      assertNoPrivacyLeaks(apiText, apiRes.headers);
      const apiJson = JSON.parse(apiText) as { online: boolean; uptime24h: { buckets: unknown[] } };
      expect(apiJson.online).toBe(false);
      expect(apiJson.uptime24h.buckets.length).toBe(48);

      // 7. /healthz, /favicon.svg, 404, 405
      const healthRes = await fetch(`${base}/healthz`);
      expect(healthRes.status).toBe(200);
      expect((await healthRes.text()).trim()).toBe('ok');

      const favRes = await fetch(`${base}/favicon.svg`);
      expect(favRes.status).toBe(200);
      expect(favRes.headers.get('content-type')).toContain('image/svg+xml');
      expect(favRes.headers.get('cache-control')).toBe('public, max-age=86400');
      expect(await favRes.text()).toContain('<svg');

      const notFoundRes = await fetch(`${base}/does-not-exist`);
      expect(notFoundRes.status).toBe(404);

      const methodRes = await fetch(`${base}/`, { method: 'POST' });
      expect(methodRes.status).toBe(405);
    } finally {
      poller.stop();
      handle.stop();
      store.close();
    }
  });

  test('streams SSE changes only, sends heartbeats, enforces cap, and cleans up disconnects', async () => {
    const config = loadConfig({
      LISTEN_HOST: '127.0.0.1',
      LISTEN_PORT: '0',
      MAX_SSE_CLIENTS: '1',
    });

    let now = Date.UTC(2026, 4, 15, 18, 0, 0);
    let playersOnline = 5;

    const store = new StatusStore(':memory:');
    const poller = new StatusPoller(config, store, {
      probeJava: () =>
        Promise.resolve({
          ok: true,
          latencyMs: 42,
          playersOnline,
          playersMax: 40,
          version: 'Java 26.4.1',
        }),
      probeBedrock: () => Promise.resolve({ ok: true, latencyMs: 45 }),
      now: () => now,
    });
    await poller.probeOnce();

    const handle = startServer({ config, poller, heartbeatMs: 120 });
    const base = `http://127.0.0.1:${handle.server.port}`;

    try {
      const abort1 = new AbortController();
      const sseRes = await fetch(`${base}/status/events`, { signal: abort1.signal });
      expect(sseRes.status).toBe(200);
      expect(sseRes.headers.get('content-type')).toContain('text/event-stream');
      expect(sseRes.headers.get('cache-control')).toBe('no-store');
      expect(handle.activeSseClients()).toBe(1);
      expect(poller.subscriberCount()).toBe(1);

      // Second client hits MAX_SSE_CLIENTS=1 cap
      const cappedRes = await fetch(`${base}/status/events`);
      expect(cappedRes.status).toBe(503);
      expect(cappedRes.headers.get('retry-after')).toBe('10');

      const reader = sseRes.body!.getReader();
      const first = await readChunkWithTimeout(reader, 500);
      expect(first).not.toBeNull();
      expect(first!).toContain('event: status');
      expect(first!).toContain('"online":5');

      // Same state -> poller should NOT push a new status event (only heartbeat arrives)
      now += 10_000;
      await poller.probeOnce();
      const hb = await readChunkWithTimeout(reader, 350);
      expect(hb).not.toBeNull();
      expect(hb!).toContain(': ping');
      expect(hb!).not.toContain('event: status');

      // Change player count -> poller MUST push status update
      now += 10_000;
      playersOnline = 7;
      await poller.probeOnce();

      let sawUpdate = false;
      for (let i = 0; i < 4; i++) {
        const chunk = await readChunkWithTimeout(reader, 300);
        if (chunk && chunk.includes('"online":7')) {
          sawUpdate = true;
          assertNoPrivacyLeaks(chunk, sseRes.headers);
          break;
        }
      }
      expect(sawUpdate).toBe(true);

      // Disconnect and verify immediate cleanup
      await reader.cancel();
      abort1.abort();
      await Bun.sleep(50);
      expect(handle.activeSseClients()).toBe(0);
      expect(poller.subscriberCount()).toBe(0);
    } finally {
      poller.stop();
      handle.stop();
      store.close();
    }
  });

  test('cleans up aborted-signal SSE requests and evicts stalled slow readers', async () => {
    const config = loadConfig({
      LISTEN_HOST: '127.0.0.1',
      LISTEN_PORT: '0',
      MAX_SSE_CLIENTS: '4',
    });

    const store = new StatusStore(':memory:');
    const poller = new StatusPoller(config, store, {
      probeJava: () =>
        Promise.resolve({
          ok: true,
          latencyMs: 25,
          playersOnline: 1,
          playersMax: 20,
          version: 'Java 26.4.1',
        }),
      probeBedrock: () => Promise.resolve({ ok: true, latencyMs: 30 }),
    });
    await poller.probeOnce();

    const handler = createAppHandler({ config, poller, heartbeatMs: 5 });

    try {
      // 1. Pre-aborted signal must clean up immediately without leaking subscribers or timers
      const preAborted = new AbortController();
      preAborted.abort();
      const abortedRes = handler.fetch(
        new Request('http://127.0.0.1/status/events', { signal: preAborted.signal }),
      );
      expect(abortedRes.status).toBe(200);
      expect(handler.activeSseClients()).toBe(0);
      expect(poller.subscriberCount()).toBe(0);
      const abortedRead = await abortedRes.body!.getReader().read();
      expect(abortedRead.done).toBe(true);

      // 2. Slow reader that never consumes chunks gets evicted once backlog exceeds limit
      const stalledRes = handler.fetch(new Request('http://127.0.0.1/status/events'));
      expect(stalledRes.status).toBe(200);
      expect(handler.activeSseClients()).toBe(1);
      expect(poller.subscriberCount()).toBe(1);

      const deadline = Date.now() + 1500;
      while (handler.activeSseClients() > 0 && Date.now() < deadline) {
        await Bun.sleep(15);
      }

      expect(handler.activeSseClients()).toBe(0);
      expect(poller.subscriberCount()).toBe(0);
    } finally {
      handler.closeAllSse();
      poller.stop();
      store.close();
    }
  });

  test('returns sanitized 400 for malformed URL/Host and sanitized 500 on unexpected error', async () => {
    const config = loadConfig({
      LISTEN_HOST: '127.0.0.1',
      LISTEN_PORT: '0',
    });

    const store = new StatusStore(':memory:');
    const poller = new StatusPoller(config, store, {
      probeJava: () =>
        Promise.resolve({
          ok: true,
          latencyMs: 25,
          playersOnline: 1,
          playersMax: 20,
          version: 'Java 26.4.1',
        }),
      probeBedrock: () => Promise.resolve({ ok: true, latencyMs: 30 }),
    });
    await poller.probeOnce();

    const handler = createAppHandler({ config, poller });
    const malformedReq = {
      method: 'GET',
      url: 'http://[::1',
      headers: new Headers(),
      signal: new AbortController().signal,
    } as unknown as Request;
    const badUrlRes = handler.fetch(malformedReq);
    expect(badUrlRes.status).toBe(400);
    expect(badUrlRes.headers.get('cache-control')).toBe('no-store');
    expect(badUrlRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(badUrlRes.headers.get('referrer-policy')).toBe('no-referrer');
    expect(badUrlRes.headers.get('x-frame-options')).toBe('DENY');
    expect(await badUrlRes.text()).toBe('Bad Request\n');

    // End-to-end malformed Host header over raw TCP + sanitized 500 error() handler
    const throwingPoller = Object.create(poller) as StatusPoller;
    throwingPoller.getLatest = () => {
      throw new Error('secret-internal-boom-marker');
    };

    const handle = startServer({ config, poller: throwingPoller });
    const port = handle.server.port!;
    try {
      const rawResponse = await new Promise<string>((resolve, reject) => {
        let received = '';
        void Bun.connect({
          hostname: '127.0.0.1',
          port,
          socket: {
            open(socket) {
              socket.write(
                'GET /healthz HTTP/1.1\r\nHost: bad host:invalid\r\nConnection: close\r\n\r\n',
              );
            },
            data(_socket, chunk) {
              received += new TextDecoder().decode(chunk);
            },
            close() {
              resolve(received);
            },
            error(_socket, err) {
              reject(err);
            },
          },
        }).catch(reject);
      });
      expect(rawResponse).toContain('400');

      const errRes = await fetch(`http://127.0.0.1:${port}/`);
      const errBody = await errRes.text();
      expect(errRes.status).toBe(500);
      expect(errRes.headers.get('cache-control')).toBe('no-store');
      expect(errRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(errRes.headers.get('referrer-policy')).toBe('no-referrer');
      expect(errRes.headers.get('x-frame-options')).toBe('DENY');
      expect(errBody).toBe('Internal Server Error\n');
      expect(errBody).not.toContain('secret-internal-boom-marker');
    } finally {
      poller.stop();
      handle.stop();
      store.close();
    }
  });

  test('--check self-check runs cleanly without binding ports', () => {
    expect(() => runSelfCheck({})).not.toThrow();
  });
});
