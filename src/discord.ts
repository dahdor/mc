import type { DiscordWebhookConfig, PublicStatus } from './types.ts';

export const DEFAULT_STATUS_URL = 'https://mc.dahdor.gg/status';
export const DEFAULT_REQUEST_TIMEOUT_MS = 8_000;
export const DISCORD_COLOR_ONLINE = 0x10b981;
export const DISCORD_COLOR_DEGRADED = 0xf59e0b;
export const DISCORD_COLOR_OFFLINE = 0xc8102e;

const MIN_RETRY_AFTER_MS = 1_000;
const MAX_RETRY_AFTER_MS = 120_000;
const ERROR_BACKOFF_MS = [5_000, 15_000, 30_000, 60_000] as const;
const CLIENT_ERROR_BACKOFF_MS = [60_000, 300_000, 900_000] as const;
const DISCORD_WEBHOOK_URL_RE =
  /https?:\/\/[^\s"'`]*discord(?:app)?\.com\/api\/webhooks\/\d+\/[^\s"'`/?#]+/gi;

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline: boolean;
}

export interface DiscordEmbed {
  title: string;
  url: string;
  color: number;
  fields: DiscordEmbedField[];
  footer: { text: string };
}

export interface DiscordWebhookPayload {
  content: string;
  embeds: [DiscordEmbed];
  allowed_mentions: { parse: [] };
}

export type DiscordFetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface DiscordUpdaterDeps {
  fetch?: DiscordFetch;
  now?: () => number;
  log?: (message: string) => void;
  requestTimeoutMs?: number;
  statusUrl?: string;
  setTimer?: (fn: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

export function discordStateKey(status: PublicStatus): string {
  return `${status.state}|${status.probes.java.ok ? 1 : 0}|${status.probes.bedrock.ok ? 1 : 0}|${status.players.online}|${status.players.max}`;
}

export function redactWebhookSecrets(input: string, webhookUrl?: string): string {
  let out = input;
  if (webhookUrl) {
    out = out.replaceAll(webhookUrl, '[REDACTED_DISCORD_WEBHOOK]');
    const token = webhookUrl.split('/').pop();
    if (token && token.length >= 6) {
      out = out.replaceAll(token, '[REDACTED]');
    }
  }
  return out.replace(DISCORD_WEBHOOK_URL_RE, 'https://discord.com/api/webhooks/[REDACTED]');
}

function formatProbeValue(probe: { ok: boolean; latencyMs: number | null }): string {
  if (!probe.ok) return 'Fuera de línea';
  if (probe.latencyMs !== null) return `En línea · ${probe.latencyMs} ms`;
  return 'En línea';
}

export function buildDiscordPayload(
  status: PublicStatus,
  statusUrl: string = DEFAULT_STATUS_URL,
): DiscordWebhookPayload {
  let color: number;
  let stateLabel: string;
  switch (status.state) {
    case 'online':
      color = DISCORD_COLOR_ONLINE;
      stateLabel = '🟢 En línea';
      break;
    case 'degraded':
      color = DISCORD_COLOR_DEGRADED;
      stateLabel = '🟡 Degradado';
      break;
    case 'offline':
      color = DISCORD_COLOR_OFFLINE;
      stateLabel = '🔴 Fuera de línea';
      break;
  }

  const playersValue = !status.online
    ? '—'
    : status.players.max > 0
      ? `${status.players.online} / ${status.players.max}`
      : String(status.players.online);

  const uptimeValue = status.uptime24h.pct !== null ? `${status.uptime24h.pct.toFixed(1)}%` : '—';

  const checkedUnix = Math.floor(status.updatedAt / 1000);
  let updatedValue = `<t:${checkedUnix}:R>`;
  if (!status.online && status.lastSeenAt !== null) {
    const lastSeenUnix = Math.floor(status.lastSeenAt / 1000);
    updatedValue += `\nÚltima vez: <t:${lastSeenUnix}:R>`;
  }

  return {
    content: '',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: `${status.serverName} · Estado en vivo`,
        url: statusUrl,
        color,
        fields: [
          { name: 'Estado', value: stateLabel, inline: true },
          { name: 'Jugadores', value: playersValue, inline: true },
          { name: 'Uptime (24h)', value: uptimeValue, inline: true },
          { name: 'Java', value: formatProbeValue(status.probes.java), inline: true },
          { name: 'Bedrock', value: formatProbeValue(status.probes.bedrock), inline: true },
          { name: 'Actualización', value: updatedValue, inline: true },
        ],
        footer: { text: 'mc.dahdor.gg/status · Relay ↔ Servidor' },
      },
    ],
  };
}

function clampRetryAfterMs(ms: number): number {
  return Math.min(MAX_RETRY_AFTER_MS, Math.max(MIN_RETRY_AFTER_MS, Math.ceil(ms)));
}

function discardBody(res: Response): void {
  void res.body?.cancel().catch(() => {});
}

async function parseRetryAfterMs(res: Response, nowMs: number): Promise<number | null> {
  const header = res.headers.get('retry-after');
  if (header !== null) {
    const trimmed = header.trim();
    if (trimmed !== '') {
      const seconds = Number(trimmed);
      if (Number.isFinite(seconds) && seconds >= 0) {
        discardBody(res);
        return clampRetryAfterMs(seconds * 1000);
      }
      const parsedDate = Date.parse(trimmed);
      if (Number.isFinite(parsedDate)) {
        discardBody(res);
        return clampRetryAfterMs(parsedDate - nowMs);
      }
    }
  }

  try {
    const body = (await res.json()) as { retry_after?: unknown } | null;
    if (
      body !== null &&
      typeof body === 'object' &&
      typeof body.retry_after === 'number' &&
      Number.isFinite(body.retry_after) &&
      body.retry_after >= 0
    ) {
      return clampRetryAfterMs(body.retry_after * 1000);
    }
  } catch {
    // Ignore non-JSON or empty 429 bodies.
  }

  return null;
}

export class DiscordStatusUpdater {
  private readonly config: DiscordWebhookConfig;
  private readonly endpointUrl: string;
  private readonly fetchFn: DiscordFetch;
  private readonly now: () => number;
  private readonly log: (message: string) => void;
  private readonly requestTimeoutMs: number;
  private readonly statusUrl: string;
  private readonly setTimer: (fn: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  private readonly clearTimer: (handle: ReturnType<typeof setTimeout>) => void;
  private readonly shutdownController = new AbortController();

  private stopped = false;
  private inFlight = false;
  private inFlightPromise: Promise<void> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private latestStatus: PublicStatus | null = null;
  private lastSentKey: string | null = null;
  private lastSentAt: number | null = null;
  private nextAllowedAt = 0;
  private consecutiveFailures = 0;

  constructor(config: DiscordWebhookConfig, deps: DiscordUpdaterDeps = {}) {
    this.config = config;
    this.endpointUrl = `${config.webhookUrl}/messages/${config.messageId}`;
    this.fetchFn = deps.fetch ?? ((url, init) => fetch(url, init));
    this.now = deps.now ?? (() => Date.now());
    this.log = deps.log ?? ((message) => console.warn(message));
    this.requestTimeoutMs = deps.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    this.statusUrl = deps.statusUrl ?? DEFAULT_STATUS_URL;
    this.setTimer = deps.setTimer ?? ((fn, delayMs) => setTimeout(fn, delayMs));
    this.clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle));
  }

  notify(status: PublicStatus): void {
    if (this.stopped) return;
    this.latestStatus = status;
    if (!this.shouldSend(status, this.now())) return;
    this.scheduleFlush();
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.flushTimer !== null) {
      this.clearTimer(this.flushTimer);
      this.flushTimer = null;
    }
    this.shutdownController.abort();
  }

  async whenIdle(): Promise<void> {
    if (this.inFlightPromise) {
      await this.inFlightPromise;
    }
  }

  private shouldSend(status: PublicStatus, nowMs: number): boolean {
    if (this.lastSentKey === null) return true;
    if (discordStateKey(status) !== this.lastSentKey) return true;
    if (this.lastSentAt !== null && nowMs - this.lastSentAt >= this.config.heartbeatMs) return true;
    return false;
  }

  private nextErrorBackoffMs(schedule: readonly number[] = ERROR_BACKOFF_MS): number {
    const idx = Math.min(this.consecutiveFailures, schedule.length - 1);
    const delayMs = schedule[idx]!;
    this.consecutiveFailures += 1;
    return delayMs;
  }

  private scheduleFlush(): void {
    if (this.stopped || this.inFlight || this.flushTimer !== null) return;
    const delayMs = Math.max(0, this.nextAllowedAt - this.now());
    if (delayMs === 0) {
      this.startFlush();
      return;
    }
    this.flushTimer = this.setTimer(() => {
      this.flushTimer = null;
      if (this.stopped || this.inFlight || this.latestStatus === null) return;
      if (!this.shouldSend(this.latestStatus, this.now())) return;
      this.startFlush();
    }, delayMs);
  }

  private startFlush(): void {
    if (this.stopped || this.inFlight || this.latestStatus === null) return;
    this.inFlight = true;
    const promise = this.flush();
    this.inFlightPromise = promise;
    void promise.finally(() => {
      if (this.inFlightPromise === promise) {
        this.inFlightPromise = null;
      }
    });
  }

  private async flush(): Promise<void> {
    const status = this.latestStatus;
    if (status === null) {
      this.inFlight = false;
      return;
    }

    const key = discordStateKey(status);
    const payload = buildDiscordPayload(status, this.statusUrl);
    const signal = AbortSignal.any([
      this.shutdownController.signal,
      AbortSignal.timeout(this.requestTimeoutMs),
    ]);

    try {
      const res = await this.fetchFn(this.endpointUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });

      if (this.stopped) {
        discardBody(res);
        return;
      }

      if (res.ok) {
        discardBody(res);
        const completedAt = this.now();
        this.lastSentKey = key;
        this.lastSentAt = completedAt;
        this.consecutiveFailures = 0;
        this.nextAllowedAt = Math.max(this.nextAllowedAt, completedAt + this.config.minIntervalMs);
      } else if (res.status === 429) {
        const failedAt = this.now();
        const retryAfterMs = await parseRetryAfterMs(res, failedAt);
        if (this.stopped) return;
        const delayMs = retryAfterMs ?? this.nextErrorBackoffMs();
        this.nextAllowedAt = Math.max(this.nextAllowedAt, failedAt + delayMs);
        this.log(`mc: discord webhook rate limited (429), backing off ${delayMs}ms`);
      } else {
        discardBody(res);
        const failedAt = this.now();
        const isClientError = res.status >= 400 && res.status < 500;
        const delayMs = this.nextErrorBackoffMs(
          isClientError ? CLIENT_ERROR_BACKOFF_MS : ERROR_BACKOFF_MS,
        );
        this.nextAllowedAt = Math.max(this.nextAllowedAt, failedAt + delayMs);
        this.log(`mc: discord webhook PATCH failed (HTTP ${res.status}), backing off ${delayMs}ms`);
      }
    } catch (err) {
      if (this.stopped) return;
      const failedAt = this.now();
      const delayMs = this.nextErrorBackoffMs();
      this.nextAllowedAt = Math.max(this.nextAllowedAt, failedAt + delayMs);
      const rawReason = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      const safeReason = redactWebhookSecrets(rawReason, this.config.webhookUrl);
      this.log(`mc: discord webhook PATCH error (${safeReason}), backing off ${delayMs}ms`);
    } finally {
      this.inFlight = false;
      if (
        !this.stopped &&
        this.latestStatus !== null &&
        this.shouldSend(this.latestStatus, this.now())
      ) {
        this.scheduleFlush();
      }
    }
  }
}
