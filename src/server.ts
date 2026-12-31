import { resolveRequestLang } from './i18n.ts';
import type { StatusPoller } from './poller.ts';
import { FAVICON_SVG, renderLandingHtml, renderStatusHtml } from './render.ts';
import type { AppConfig } from './types.ts';

const SSE_HEARTBEAT_MS = 25_000;
const textEncoder = new TextEncoder();
const HEARTBEAT_FRAME = textEncoder.encode(': ping\n\n');

const BASE_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

const HTML_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'";

function htmlResponse(html: string, status = 200, headOnly = false): Response {
  return new Response(headOnly ? null : html, {
    status,
    headers: {
      ...BASE_SECURITY_HEADERS,
      'Content-Security-Policy': HTML_CSP,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      Vary: 'Accept-Language',
    },
  });
}

function encodeSseEvent(payloadJson: string): Uint8Array {
  return textEncoder.encode(`event: status\ndata: ${payloadJson}\n\n`);
}

export interface ServerHandle {
  server: Bun.Server<undefined>;
  activeSseClients: () => number;
  closeAllSse: () => void;
  stop: () => void;
}

export interface HandlerOptions {
  config: AppConfig;
  poller: StatusPoller;
  heartbeatMs?: number;
}

export interface AppHandler {
  fetch: (req: Request) => Response;
  activeSseClients: () => number;
  closeAllSse: () => void;
}

export function createAppHandler(options: HandlerOptions): AppHandler {
  const { config, poller } = options;
  const heartbeatMs = options.heartbeatMs ?? SSE_HEARTBEAT_MS;
  const activeCleanups = new Set<() => void>();

  const closeAllSse = (): void => {
    for (const cleanup of Array.from(activeCleanups)) {
      cleanup();
    }
  };

  const handleSse = (req: Request): Response => {
    if (activeCleanups.size >= config.maxSseClients) {
      return new Response('Too many active event streams', {
        status: 503,
        headers: {
          ...BASE_SECURITY_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'Retry-After': '10',
        },
      });
    }

    let cleanup: () => void = () => {};

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;
        let unsubscribe: (() => void) | null = null;
        let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

        const onAbort = (): void => {
          cleanup();
        };

        cleanup = (): void => {
          if (closed) return;
          closed = true;
          activeCleanups.delete(cleanup);
          req.signal.removeEventListener('abort', onAbort);
          if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
          }
          if (unsubscribe) {
            unsubscribe();
            unsubscribe = null;
          }
          try {
            controller.close();
          } catch {
            // Stream already closed.
          }
        };

        if (req.signal.aborted) {
          cleanup();
          return;
        }

        activeCleanups.add(cleanup);
        req.signal.addEventListener('abort', onAbort, { once: true });

        const enqueue = (chunk: Uint8Array): void => {
          if (closed) return;
          if (controller.desiredSize !== null && controller.desiredSize <= -16) {
            cleanup();
            return;
          }
          try {
            controller.enqueue(chunk);
          } catch {
            cleanup();
          }
        };

        enqueue(encodeSseEvent(poller.getLatestJson()));
        if (closed) return;

        unsubscribe = poller.subscribe((_status, payloadJson) => {
          enqueue(encodeSseEvent(payloadJson));
        });

        heartbeatTimer = setInterval(() => {
          enqueue(HEARTBEAT_FRAME);
        }, heartbeatMs);
      },
      cancel() {
        cleanup();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        ...BASE_SECURITY_HEADERS,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
      },
    });
  };

  const fetch = (req: Request): Response => {
    const method = req.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: {
          ...BASE_SECURITY_HEADERS,
          Allow: 'GET, HEAD',
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    const headOnly = method === 'HEAD';
    let url: URL;
    try {
      url = new URL(req.url);
    } catch {
      return new Response(headOnly ? null : 'Bad Request\n', {
        status: 400,
        headers: {
          ...BASE_SECURITY_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }
    const path = url.pathname;

    if (path === '/') {
      const lang = resolveRequestLang(url, req.headers.get('accept-language'));
      const html = renderLandingHtml(poller.getLatest(), config, lang);
      return htmlResponse(html, 200, headOnly);
    }

    if (path === '/status') {
      const lang = resolveRequestLang(url, req.headers.get('accept-language'));
      const html = renderStatusHtml(poller.getLatest(), config, lang);
      return htmlResponse(html, 200, headOnly);
    }

    if (path === '/status/events') {
      if (headOnly) {
        return new Response(null, {
          status: 200,
          headers: {
            ...BASE_SECURITY_HEADERS,
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Accel-Buffering': 'no',
          },
        });
      }
      return handleSse(req);
    }

    if (path === '/api/status') {
      return new Response(headOnly ? null : poller.getLatestJson(), {
        status: 200,
        headers: {
          ...BASE_SECURITY_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (path === '/healthz') {
      return new Response(headOnly ? null : 'ok\n', {
        status: 200,
        headers: {
          ...BASE_SECURITY_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (path === '/favicon.svg') {
      return new Response(headOnly ? null : FAVICON_SVG, {
        status: 200,
        headers: {
          ...BASE_SECURITY_HEADERS,
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    }

    return new Response(headOnly ? null : 'Not Found\n', {
      status: 404,
      headers: {
        ...BASE_SECURITY_HEADERS,
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  };

  return {
    fetch,
    activeSseClients: () => activeCleanups.size,
    closeAllSse,
  };
}

export function startServer(options: HandlerOptions): ServerHandle {
  const handler = createAppHandler(options);
  const server = Bun.serve({
    hostname: options.config.listenHost,
    port: options.config.listenPort,
    idleTimeout: 60,
    fetch: handler.fetch,
    error() {
      return new Response('Internal Server Error\n', {
        status: 500,
        headers: {
          ...BASE_SECURITY_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    },
  });

  return {
    server,
    activeSseClients: handler.activeSseClients,
    closeAllSse: handler.closeAllSse,
    stop: () => {
      handler.closeAllSse();
      void server.stop(true);
    },
  };
}
