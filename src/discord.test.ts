import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadConfig } from './config.ts';
import {
  buildDiscordPayload,
  DISCORD_COLOR_DEGRADED,
  DISCORD_COLOR_OFFLINE,
  DISCORD_COLOR_ONLINE,
  DiscordStatusUpdater,
  redactWebhookSecrets,
} from './discord.ts';
import { StatusPoller } from './poller.ts';
import { StatusStore } from './store.ts';
import type { DiscordWebhookConfig, PublicStatus } from './types.ts';

const TEST_WEBHOOK_ID = '1357924680135792468';
const TEST_WEBHOOK_TOKEN = 'super_secret_webhook_token_AbCdEf1234567890';
const TEST_WEBHOOK_URL = `https://discord.com/api/webhooks/${TEST_WEBHOOK_ID}/${TEST_WEBHOOK_TOKEN}`;
const TEST_MESSAGE_ID = '1357924680987654321';

function makeStatus(overrides: Partial<PublicStatus> = {}): PublicStatus {
  const base: PublicStatus = {
    serverName: 'dahdor SMP',
    state: 'online',
    online: true,
    updatedAt: Date.UTC(2026, 4, 15, 16, 0, 0),
    lastSeenAt: Date.UTC(2026, 4, 15, 16, 0, 0),
    edition: 'Java 26.4.1',
    players: { online: 5, max: 40 },
    latencyMs: 42,
    probes: {
      java: { ok: true, latencyMs: 42 },
      bedrock: { ok: true, latencyMs: 48 },
      tunnel: { ok: true, lossPct: 0 },
    },
    uptime24h: {
      pct: 99.8,
      outageCount: 0,
      buckets: [],
    },
  };

  return {
    ...base,
    ...overrides,
    players: overrides.players ?? base.players,
    probes: overrides.probes ?? base.probes,
    uptime24h: overrides.uptime24h ?? base.uptime24h,
  };
}

function makeFakeScheduler() {
  let nextId = 1;
  const timers = new Map<number, { fn: () => void; delayMs: number }>();
  const scheduledDelays: number[] = [];

  const setTimer = (fn: () => void, delayMs: number): ReturnType<typeof setTimeout> => {
    const id = nextId++;
    timers.set(id, { fn, delayMs });
    scheduledDelays.push(delayMs);
    return id as unknown as ReturnType<typeof setTimeout>;
  };

  const clearTimer = (handle: ReturnType<typeof setTimeout>): void => {
    timers.delete(handle as unknown as number);
  };

  const fireNext = (): number | null => {
    const entry = timers.entries().next().value;
    if (!entry) return null;
    const [id, timer] = entry;
    timers.delete(id);
    timer.fn();
    return timer.delayMs;
  };

  return {
    setTimer,
    clearTimer,
    scheduledDelays,
    pendingCount: () => timers.size,
    fireNext,
  };
}

function bodyAsText(body: RequestInit['body']): string {
  return typeof body === 'string' ? body : '';
}

function makeWebhookConfig(overrides: Partial<DiscordWebhookConfig> = {}): DiscordWebhookConfig {
  return {
    webhookUrl: TEST_WEBHOOK_URL,
    messageId: TEST_MESSAGE_ID,
    heartbeatMs: 60_000,
    minIntervalMs: 5_000,
    ...overrides,
  };
}

describe('Discord webhook configuration validation', () => {
  test('is disabled when DISCORD_WEBHOOK_URL or DISCORD_MESSAGE_ID is unset and warns when half-configured', () => {
    const empty = loadConfig({});
    expect(empty.discordWebhook).toBeNull();
    expect(empty.discordWebhookWarning).toBeNull();

    const onlyUrl = loadConfig({ DISCORD_WEBHOOK_URL: TEST_WEBHOOK_URL });
    expect(onlyUrl.discordWebhook).toBeNull();
    expect(onlyUrl.discordWebhookWarning).not.toBeNull();
    expect(onlyUrl.discordWebhookWarning).not.toContain(TEST_WEBHOOK_TOKEN);
    expect(onlyUrl.discordWebhookWarning).not.toContain(TEST_WEBHOOK_URL);

    const onlyMessageId = loadConfig({ DISCORD_MESSAGE_ID: TEST_MESSAGE_ID });
    expect(onlyMessageId.discordWebhook).toBeNull();
    expect(onlyMessageId.discordWebhookWarning).not.toBeNull();
    expect(onlyMessageId.discordWebhookWarning).not.toContain(TEST_MESSAGE_ID);

    const whitespaceOnly = loadConfig({ DISCORD_WEBHOOK_URL: '   ', DISCORD_MESSAGE_ID: '   ' });
    expect(whitespaceOnly.discordWebhook).toBeNull();
    expect(whitespaceOnly.discordWebhookWarning).toBeNull();
  });

  test('accepts valid webhook config with defaults and custom intervals', () => {
    const defaults = loadConfig({
      DISCORD_WEBHOOK_URL: TEST_WEBHOOK_URL,
      DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
    });
    expect(defaults.discordWebhookWarning).toBeNull();
    expect(defaults.discordWebhook).toEqual({
      webhookUrl: TEST_WEBHOOK_URL,
      messageId: TEST_MESSAGE_ID,
      heartbeatMs: 60_000,
      minIntervalMs: 5_000,
    });

    const custom = loadConfig({
      DISCORD_WEBHOOK_URL: `  ${TEST_WEBHOOK_URL}  `,
      DISCORD_MESSAGE_ID: ` ${TEST_MESSAGE_ID} `,
      DISCORD_HEARTBEAT_MS: '120000',
      DISCORD_MIN_INTERVAL_MS: '10000',
    });
    expect(custom.discordWebhook).toEqual({
      webhookUrl: TEST_WEBHOOK_URL,
      messageId: TEST_MESSAGE_ID,
      heartbeatMs: 120_000,
      minIntervalMs: 10_000,
    });
  });

  test('rejects invalid or non-Discord webhook URLs without printing the token', () => {
    const leakedToken = 'TOP_SECRET_NEVER_PRINT_TOKEN_9999';
    const invalidUrls = [
      `http://discord.com/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}`,
      `https://evil.example/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}`,
      `https://discord.com.evil.example/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}`,
      `https://discordapp.com/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}`,
      `https://discord.com/api/v10/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}`,
      `https://discord.com/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}?wait=true`,
      `https://discord.com/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}#frag`,
      `https://discord.com/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}/extra`,
      `https://discord.com/api/webhooks/12345/${leakedToken}`,
      `https://discord.com/api/webhooks/${TEST_WEBHOOK_ID}/..`,
      `https://user:pass@discord.com/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}`,
      `https://discord.com:443/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}`,
      `not-a-url-${leakedToken}`,
    ];

    for (const badUrl of invalidUrls) {
      let caught: Error | null = null;
      try {
        loadConfig({
          DISCORD_WEBHOOK_URL: badUrl,
          DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
        });
      } catch (err) {
        caught = err as Error;
      }
      expect(caught).not.toBeNull();
      expect(caught!.message).not.toContain(leakedToken);
      expect(caught!.message).not.toContain(badUrl);
    }
  });

  test('rejects invalid message IDs and invalid interval bounds', () => {
    for (const badId of [
      '12345',
      '1234567890123456',
      '123456789012345678901',
      'abc12345678901234',
    ]) {
      expect(() =>
        loadConfig({
          DISCORD_WEBHOOK_URL: TEST_WEBHOOK_URL,
          DISCORD_MESSAGE_ID: badId,
        }),
      ).toThrow();
    }

    expect(() =>
      loadConfig({
        DISCORD_WEBHOOK_URL: TEST_WEBHOOK_URL,
        DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
        DISCORD_HEARTBEAT_MS: '10000',
        DISCORD_MIN_INTERVAL_MS: '15000',
      }),
    ).toThrow();

    expect(() =>
      loadConfig({
        DISCORD_MIN_INTERVAL_MS: '500',
      }),
    ).toThrow();
  });

  test('loads webhook URL from DISCORD_WEBHOOK_URL_FILE and CREDENTIALS_DIRECTORY fallback with trimming', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mc-discord-cred-'));
    const explicitFile = join(dir, 'explicit-webhook.txt');
    const credFile = join(dir, 'discord_webhook_url');
    const otherWebhookUrl = `https://discord.com/api/webhooks/${TEST_WEBHOOK_ID}/credential_file_token_XYZ987`;

    try {
      // 1. Missing credential file inside CREDENTIALS_DIRECTORY stays disabled without throwing.
      expect(
        loadConfig({
          CREDENTIALS_DIRECTORY: dir,
          DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
        }).discordWebhook,
      ).toBeNull();

      // 2. CREDENTIALS_DIRECTORY/discord_webhook_url fallback trims trailing newlines.
      writeFileSync(credFile, `${otherWebhookUrl}\r\n`, 'utf8');
      const fromCred = loadConfig({
        CREDENTIALS_DIRECTORY: dir,
        DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
      });
      expect(fromCred.discordWebhook?.webhookUrl).toBe(otherWebhookUrl);

      // 3. DISCORD_WEBHOOK_URL_FILE overrides CREDENTIALS_DIRECTORY and trims whitespace.
      writeFileSync(explicitFile, `  ${TEST_WEBHOOK_URL}\n`, 'utf8');
      const fromFile = loadConfig({
        DISCORD_WEBHOOK_URL_FILE: explicitFile,
        CREDENTIALS_DIRECTORY: dir,
        DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
      });
      expect(fromFile.discordWebhook?.webhookUrl).toBe(TEST_WEBHOOK_URL);

      // 4. Direct DISCORD_WEBHOOK_URL overrides DISCORD_WEBHOOK_URL_FILE.
      const fromDirect = loadConfig({
        DISCORD_WEBHOOK_URL: otherWebhookUrl,
        DISCORD_WEBHOOK_URL_FILE: explicitFile,
        DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
      });
      expect(fromDirect.discordWebhook?.webhookUrl).toBe(otherWebhookUrl);

      // 5. Missing DISCORD_WEBHOOK_URL_FILE throws loudly.
      expect(() =>
        loadConfig({
          DISCORD_WEBHOOK_URL_FILE: join(dir, 'does-not-exist'),
          DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
        }),
      ).toThrow();

      // 6. Invalid URL in credential file throws without leaking the secret token.
      const secretToken = 'SECRET_CREDENTIAL_FILE_TOKEN_42';
      writeFileSync(
        credFile,
        `https://evil.example/api/webhooks/${TEST_WEBHOOK_ID}/${secretToken}\n`,
      );
      let caught: Error | null = null;
      try {
        loadConfig({
          CREDENTIALS_DIRECTORY: dir,
          DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
        });
      } catch (err) {
        caught = err as Error;
      }
      expect(caught).not.toBeNull();
      expect(caught!.message).not.toContain(secretToken);

      // 7. Empty DISCORD_WEBHOOK_URL_FILE throws loudly.
      writeFileSync(explicitFile, '   \n', 'utf8');
      expect(() =>
        loadConfig({
          DISCORD_WEBHOOK_URL_FILE: explicitFile,
          DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
        }),
      ).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('ignores implicit CREDENTIALS_DIRECTORY fallback when DISCORD_MESSAGE_ID is unset, but fails closed on explicit env vars', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mc-discord-implicit-'));
    const credFile = join(dir, 'discord_webhook_url');

    try {
      // Empty or invalid implicit credential file must not crash or warn when feature is disabled.
      writeFileSync(credFile, '   \n', 'utf8');
      const withEmptyCred = loadConfig({ CREDENTIALS_DIRECTORY: dir });
      expect(withEmptyCred.discordWebhook).toBeNull();
      expect(withEmptyCred.discordWebhookWarning).toBeNull();

      writeFileSync(credFile, 'not-a-valid-webhook-url\n', 'utf8');
      const withInvalidCred = loadConfig({ CREDENTIALS_DIRECTORY: dir });
      expect(withInvalidCred.discordWebhook).toBeNull();
      expect(withInvalidCred.discordWebhookWarning).toBeNull();

      // Explicit DISCORD_WEBHOOK_URL and DISCORD_WEBHOOK_URL_FILE still fail closed without DISCORD_MESSAGE_ID.
      expect(() =>
        loadConfig({ DISCORD_WEBHOOK_URL: 'https://evil.example/api/webhooks/1/2' }),
      ).toThrow();
      expect(() => loadConfig({ DISCORD_WEBHOOK_URL_FILE: credFile })).toThrow();
      expect(() =>
        loadConfig({ DISCORD_WEBHOOK_URL_FILE: join(dir, 'missing-explicit-file') }),
      ).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('readWebhookUrlFile errors omit cause and never leak tokens embedded in misconfigured file paths', () => {
    const leakedToken = 'PATH_SECRET_TOKEN_DO_NOT_LEAK_7777';
    const bogusPath = `https://discord.com/api/webhooks/${TEST_WEBHOOK_ID}/${leakedToken}`;

    let caught: Error | null = null;
    try {
      loadConfig({
        DISCORD_WEBHOOK_URL_FILE: bogusPath,
        DISCORD_MESSAGE_ID: TEST_MESSAGE_ID,
      });
    } catch (err) {
      caught = err as Error;
    }

    expect(caught).not.toBeNull();
    expect(caught!.cause).toBeUndefined();
    expect(caught!.message).toContain('Failed to read DISCORD_WEBHOOK_URL_FILE');
    expect(caught!.message).not.toContain(leakedToken);
    expect(caught!.message).not.toContain(bogusPath);
  });
});

describe('buildDiscordPayload', () => {
  test('formats online embed in Spanish with emerald color, count-only players, and zero OPSEC leaks', () => {
    const status = makeStatus();
    const payload = buildDiscordPayload(status);
    const embed = payload.embeds[0];

    expect(payload.content).toBe('');
    expect(payload.allowed_mentions).toEqual({ parse: [] });
    expect(embed.title).toBe('dahdor SMP · Estado en vivo');
    expect(embed.url).toBe('https://mc.dahdor.gg/status');
    expect(embed.color).toBe(DISCORD_COLOR_ONLINE);
    expect(embed.footer).toEqual({ text: 'mc.dahdor.gg/status · Relay ↔ Servidor' });

    const checkedUnix = Math.floor(status.updatedAt / 1000);
    expect(embed.fields).toEqual([
      { name: 'Estado', value: '🟢 En línea', inline: true },
      { name: 'Jugadores', value: '5 / 40', inline: true },
      { name: 'Uptime (24h)', value: '99.8%', inline: true },
      { name: 'Java', value: 'En línea · 42 ms', inline: true },
      { name: 'Bedrock', value: 'En línea · 48 ms', inline: true },
      { name: 'Actualización', value: `<t:${checkedUnix}:R>`, inline: true },
    ]);

    const serialized = JSON.stringify(payload);
    for (const forbidden of [
      /10\.66\.0\.2/i,
      /\b25565\b/,
      /\b19132\b/,
      /\buiui\b/i,
      /\byorozu\b/i,
      /\bmahoraga\b/i,
      /SecretPlayer/i,
    ]) {
      expect(serialized).not.toMatch(forbidden);
    }
  });

  test('formats degraded embed with amber color and per-probe state', () => {
    const status = makeStatus({
      state: 'degraded',
      online: true,
      players: { online: 3, max: 40 },
      probes: {
        java: { ok: true, latencyMs: 51 },
        bedrock: { ok: false, latencyMs: null },
        tunnel: { ok: true, lossPct: 0 },
      },
      uptime24h: { pct: null, outageCount: 0, buckets: [] },
    });

    const embed = buildDiscordPayload(status).embeds[0];
    expect(embed.color).toBe(DISCORD_COLOR_DEGRADED);
    expect(embed.fields[0]).toEqual({ name: 'Estado', value: '🟡 Degradado', inline: true });
    expect(embed.fields[1]).toEqual({ name: 'Jugadores', value: '3 / 40', inline: true });
    expect(embed.fields[2]).toEqual({ name: 'Uptime (24h)', value: '—', inline: true });
    expect(embed.fields[3]).toEqual({ name: 'Java', value: 'En línea · 51 ms', inline: true });
    expect(embed.fields[4]).toEqual({ name: 'Bedrock', value: 'Fuera de línea', inline: true });
  });

  test('formats offline embed with lacquer crimson color, em-dash players, and optional lastSeenAt', () => {
    const updatedAt = Date.UTC(2026, 4, 15, 16, 15, 0);
    const lastSeenAt = Date.UTC(2026, 4, 15, 16, 0, 0);

    const withLastSeen = buildDiscordPayload(
      makeStatus({
        state: 'offline',
        online: false,
        updatedAt,
        lastSeenAt,
        players: { online: 0, max: 40 },
        latencyMs: null,
        probes: {
          java: { ok: false, latencyMs: null },
          bedrock: { ok: false, latencyMs: null },
          tunnel: { ok: false, lossPct: null },
        },
        uptime24h: { pct: 95.2, outageCount: 1, buckets: [] },
      }),
    ).embeds[0];

    expect(withLastSeen.color).toBe(DISCORD_COLOR_OFFLINE);
    expect(withLastSeen.fields[0]).toEqual({
      name: 'Estado',
      value: '🔴 Fuera de línea',
      inline: true,
    });
    expect(withLastSeen.fields[1]).toEqual({ name: 'Jugadores', value: '—', inline: true });
    expect(withLastSeen.fields[2]).toEqual({ name: 'Uptime (24h)', value: '95.2%', inline: true });
    expect(withLastSeen.fields[3]).toEqual({ name: 'Java', value: 'Fuera de línea', inline: true });
    expect(withLastSeen.fields[4]).toEqual({
      name: 'Bedrock',
      value: 'Fuera de línea',
      inline: true,
    });
    expect(withLastSeen.fields[5]).toEqual({
      name: 'Actualización',
      value: `<t:${Math.floor(updatedAt / 1000)}:R>\nÚltima vez: <t:${Math.floor(lastSeenAt / 1000)}:R>`,
      inline: true,
    });

    const withoutLastSeen = buildDiscordPayload(
      makeStatus({
        state: 'offline',
        online: false,
        updatedAt,
        lastSeenAt: null,
        players: { online: 0, max: 0 },
        latencyMs: null,
        probes: {
          java: { ok: false, latencyMs: null },
          bedrock: { ok: false, latencyMs: null },
          tunnel: { ok: false, lossPct: null },
        },
      }),
    ).embeds[0];

    expect(withoutLastSeen.fields[5]).toEqual({
      name: 'Actualización',
      value: `<t:${Math.floor(updatedAt / 1000)}:R>`,
      inline: true,
    });
  });
});

describe('DiscordStatusUpdater scheduling, coalescing, and resilience', () => {
  test('sends immediate PATCH on state change, throttles steady state until heartbeatMs', async () => {
    let nowMs = 1_000_000;
    const scheduler = makeFakeScheduler();
    const calls: { url: string; method: string; body: string; hasSignal: boolean }[] = [];

    const updater = new DiscordStatusUpdater(makeWebhookConfig(), {
      now: () => nowMs,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      log: () => {},
      fetch: (url, init) => {
        calls.push({
          url,
          method: init?.method ?? '',
          body: bodyAsText(init?.body),
          hasSignal: init?.signal instanceof AbortSignal,
        });
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });

    // 1. Initial probe triggers immediate PATCH.
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 2, max: 40 } }));
    await updater.whenIdle();
    expect(calls.length).toBe(1);
    expect(calls[0]!.url).toBe(`${TEST_WEBHOOK_URL}/messages/${TEST_MESSAGE_ID}`);
    expect(calls[0]!.method).toBe('PATCH');
    expect(calls[0]!.hasSignal).toBe(true);
    expect(calls[0]!.body).toContain('2 / 40');

    // 2. Steady-state probes (only latency/timestamp change) do not PATCH before heartbeatMs.
    for (let i = 1; i <= 5; i++) {
      nowMs += 10_000;
      updater.notify(
        makeStatus({
          updatedAt: nowMs,
          players: { online: 2, max: 40 },
          probes: {
            java: { ok: true, latencyMs: 40 + i },
            bedrock: { ok: true, latencyMs: 45 + i },
            tunnel: { ok: true, lossPct: 0 },
          },
        }),
      );
      await updater.whenIdle();
    }
    expect(calls.length).toBe(1);

    // 3. At 60s steady state, heartbeat triggers PATCH with refreshed metrics.
    nowMs += 10_000;
    updater.notify(
      makeStatus({
        updatedAt: nowMs,
        players: { online: 2, max: 40 },
        probes: {
          java: { ok: true, latencyMs: 39 },
          bedrock: { ok: true, latencyMs: 41 },
          tunnel: { ok: true, lossPct: 0 },
        },
      }),
    );
    await updater.whenIdle();
    expect(calls.length).toBe(2);
    expect(calls[1]!.body).toContain('En línea · 39 ms');

    // 4. Meaningful state change after minIntervalMs sends immediately without waiting for heartbeatMs.
    nowMs += 10_000;
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 3, max: 40 } }));
    await updater.whenIdle();
    expect(calls.length).toBe(3);
    expect(calls[2]!.body).toContain('3 / 40');

    // 5. players.max change and probe flip (java <-> bedrock) also trigger immediate PATCH.
    nowMs += 10_000;
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 3, max: 50 } }));
    await updater.whenIdle();
    expect(calls.length).toBe(4);
    expect(calls[3]!.body).toContain('3 / 50');

    nowMs += 10_000;
    updater.notify(
      makeStatus({
        updatedAt: nowMs,
        state: 'degraded',
        players: { online: 3, max: 50 },
        probes: {
          java: { ok: true, latencyMs: 42 },
          bedrock: { ok: false, latencyMs: null },
          tunnel: { ok: true, lossPct: 0 },
        },
      }),
    );
    await updater.whenIdle();
    expect(calls.length).toBe(5);

    nowMs += 10_000;
    updater.notify(
      makeStatus({
        updatedAt: nowMs,
        state: 'degraded',
        players: { online: 3, max: 50 },
        probes: {
          java: { ok: false, latencyMs: null },
          bedrock: { ok: true, latencyMs: 46 },
          tunnel: { ok: true, lossPct: 0 },
        },
      }),
    );
    await updater.whenIdle();
    expect(calls.length).toBe(6);

    updater.stop();
  });

  test('coalesces rapid bursts within minIntervalMs into one PATCH and skips reverted blips', async () => {
    let nowMs = 2_000_000;
    const scheduler = makeFakeScheduler();
    const sentPlayers: string[] = [];

    const updater = new DiscordStatusUpdater(makeWebhookConfig({ minIntervalMs: 5_000 }), {
      now: () => nowMs,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      log: () => {},
      fetch: (_url, init) => {
        const parsed = JSON.parse(bodyAsText(init?.body) || '{}') as {
          embeds: [{ fields: { name: string; value: string }[] }];
        };
        sentPlayers.push(parsed.embeds[0].fields[1]!.value);
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });

    // Initial send at t=0.
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 1, max: 40 } }));
    await updater.whenIdle();
    expect(sentPlayers).toEqual(['1 / 40']);

    // Rapid burst at t=1s, 2s, 3s inside 5s minIntervalMs.
    nowMs += 1_000;
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 2, max: 40 } }));
    nowMs += 1_000;
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 3, max: 40 } }));
    nowMs += 1_000;
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 4, max: 40 } }));

    expect(sentPlayers).toEqual(['1 / 40']);
    expect(scheduler.pendingCount()).toBe(1);
    expect(scheduler.scheduledDelays).toEqual([4_000]);

    // Window opens at t=5s -> single coalesced PATCH with latest count (4 / 40).
    nowMs += 2_000;
    scheduler.fireNext();
    await updater.whenIdle();
    expect(sentPlayers).toEqual(['1 / 40', '4 / 40']);

    // Transient blip 4 -> 5 -> 4 inside minIntervalMs skips redundant PATCH.
    nowMs += 1_000;
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 5, max: 40 } }));
    nowMs += 1_000;
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 4, max: 40 } }));
    nowMs += 3_000;
    scheduler.fireNext();
    await updater.whenIdle();
    expect(sentPlayers).toEqual(['1 / 40', '4 / 40']);

    updater.stop();
  });

  test('never overlaps in-flight PATCHes and does not block StatusPoller probeOnce', async () => {
    let nowMs = 3_000_000;
    const scheduler = makeFakeScheduler();
    let resolveFirst!: (res: Response) => void;
    let inFlightCount = 0;
    let maxConcurrent = 0;
    const bodies: string[] = [];

    const updater = new DiscordStatusUpdater(makeWebhookConfig({ minIntervalMs: 5_000 }), {
      now: () => nowMs,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      log: () => {},
      fetch: (_url, init) => {
        inFlightCount += 1;
        maxConcurrent = Math.max(maxConcurrent, inFlightCount);
        bodies.push(bodyAsText(init?.body));
        if (bodies.length === 1) {
          return new Promise<Response>((resolve) => {
            resolveFirst = (res) => {
              inFlightCount -= 1;
              resolve(res);
            };
          });
        }
        inFlightCount -= 1;
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });

    const config = loadConfig({});
    const store = new StatusStore(':memory:');
    let playersOnline = 1;
    const poller = new StatusPoller(config, store, {
      probeJava: () =>
        Promise.resolve({
          ok: true,
          latencyMs: 30,
          playersOnline,
          playersMax: 40,
          version: 'Java 26.4.1',
        }),
      probeBedrock: () => Promise.resolve({ ok: true, latencyMs: 32 }),
      now: () => nowMs,
    });
    poller.onProbe((status) => updater.notify(status));

    try {
      // Probe 1 completes immediately even though Discord PATCH is still pending.
      const status1 = await poller.probeOnce();
      expect(status1.players.online).toBe(1);
      expect(bodies.length).toBe(1);

      // Probe 2 arrives while PATCH 1 is still in flight -> must NOT overlap.
      nowMs += 1_000;
      playersOnline = 6;
      await poller.probeOnce();
      expect(bodies.length).toBe(1);
      expect(maxConcurrent).toBe(1);

      // Finish PATCH 1 -> schedules follow-up for player count 6 after minIntervalMs.
      resolveFirst(new Response('{}', { status: 200 }));
      await updater.whenIdle();
      expect(scheduler.pendingCount()).toBe(1);
      expect(scheduler.scheduledDelays).toEqual([5_000]);

      nowMs += 5_000;
      scheduler.fireNext();
      await updater.whenIdle();
      expect(bodies.length).toBe(2);
      expect(bodies[1]).toContain('6 / 40');
      expect(maxConcurrent).toBe(1);
    } finally {
      updater.stop();
      poller.stop();
      store.close();
    }
  });

  test('handles 429 Retry-After header and JSON retry_after with 1s..120s clamping', async () => {
    let nowMs = 4_000_000;
    const scheduler = makeFakeScheduler();
    const logs: string[] = [];
    const responses: Response[] = [
      new Response('{}', { status: 429, headers: { 'Retry-After': '0.2' } }),
      new Response(JSON.stringify({ retry_after: 7.2 }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
      new Response('{}', { status: 429, headers: { 'Retry-After': '300' } }),
      new Response('{}', { status: 200 }),
    ];

    const updater = new DiscordStatusUpdater(makeWebhookConfig(), {
      now: () => nowMs,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      log: (msg) => logs.push(msg),
      fetch: () => Promise.resolve(responses.shift()!),
    });

    updater.notify(makeStatus({ updatedAt: nowMs }));
    await updater.whenIdle();
    expect(scheduler.scheduledDelays).toEqual([1_000]);

    nowMs += 1_000;
    scheduler.fireNext();
    await updater.whenIdle();
    expect(scheduler.scheduledDelays).toEqual([1_000, 7_200]);

    nowMs += 7_200;
    scheduler.fireNext();
    await updater.whenIdle();
    expect(scheduler.scheduledDelays).toEqual([1_000, 7_200, 120_000]);

    nowMs += 120_000;
    scheduler.fireNext();
    await updater.whenIdle();
    expect(scheduler.pendingCount()).toBe(0);

    expect(logs.length).toBe(3);
    for (const entry of logs) {
      expect(entry).not.toContain(TEST_WEBHOOK_TOKEN);
      expect(entry).not.toContain(TEST_WEBHOOK_URL);
    }

    updater.stop();
  });

  test('applies bounded backoff (5s -> 15s -> 30s -> 60s) on 5xx/network errors and redacts secrets', async () => {
    let nowMs = 5_000_000;
    const scheduler = makeFakeScheduler();
    const logs: string[] = [];
    let attempt = 0;

    const updater = new DiscordStatusUpdater(makeWebhookConfig(), {
      now: () => nowMs,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      log: (msg) => logs.push(msg),
      fetch: () => {
        attempt += 1;
        if (attempt === 1) {
          return Promise.reject(
            new Error(
              `connect failed for ${TEST_WEBHOOK_URL}/messages/${TEST_MESSAGE_ID} token=${TEST_WEBHOOK_TOKEN}`,
            ),
          );
        }
        if (attempt <= 5) {
          return Promise.resolve(new Response('upstream error', { status: 503 }));
        }
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });

    updater.notify(makeStatus({ updatedAt: nowMs }));
    await updater.whenIdle();

    for (const expectedDelay of [5_000, 15_000, 30_000, 60_000, 60_000]) {
      expect(scheduler.scheduledDelays[scheduler.scheduledDelays.length - 1]).toBe(expectedDelay);
      nowMs += expectedDelay;
      scheduler.fireNext();
      await updater.whenIdle();
    }

    expect(attempt).toBe(6);
    expect(scheduler.pendingCount()).toBe(0);
    expect(logs.length).toBe(5);
    for (const entry of logs) {
      expect(entry).not.toContain(TEST_WEBHOOK_TOKEN);
      expect(entry).not.toContain(TEST_WEBHOOK_URL);
    }

    // Backoff resets after a successful PATCH.
    attempt = 0;
    nowMs += 10_000;
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 9, max: 40 } }));
    await updater.whenIdle();
    expect(scheduler.scheduledDelays[scheduler.scheduledDelays.length - 1]).toBe(5_000);

    updater.stop();
  });

  test('applies dedicated long backoff (60s -> 300s -> 900s) for non-429 4xx responses', async () => {
    let nowMs = 5_500_000;
    const scheduler = makeFakeScheduler();
    const logs: string[] = [];
    const statuses = [400, 401, 403, 404, 200];

    const updater = new DiscordStatusUpdater(makeWebhookConfig(), {
      now: () => nowMs,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      log: (msg) => logs.push(msg),
      fetch: () => Promise.resolve(new Response('client error', { status: statuses.shift()! })),
    });

    updater.notify(makeStatus({ updatedAt: nowMs }));
    await updater.whenIdle();

    for (const expectedDelay of [60_000, 300_000, 900_000, 900_000]) {
      expect(scheduler.scheduledDelays[scheduler.scheduledDelays.length - 1]).toBe(expectedDelay);
      nowMs += expectedDelay;
      scheduler.fireNext();
      await updater.whenIdle();
    }

    expect(statuses.length).toBe(0);
    expect(scheduler.pendingCount()).toBe(0);
    expect(logs.length).toBe(4);
    for (const entry of logs) {
      expect(entry).not.toContain(TEST_WEBHOOK_TOKEN);
      expect(entry).not.toContain(TEST_WEBHOOK_URL);
    }

    updater.stop();
  });

  test('stop() during 429 body read exits without logging or scheduling retries', async () => {
    const nowMs = 6_500_000;
    const scheduler = makeFakeScheduler();
    const logs: string[] = [];
    let releaseJson!: () => void;

    const slow429 = {
      ok: false,
      status: 429,
      headers: new Headers({ 'Content-Type': 'application/json' }),
      body: null,
      json: () =>
        new Promise<{ retry_after: number }>((resolve) => {
          releaseJson = () => resolve({ retry_after: 5 });
        }),
    } as unknown as Response;

    const updater = new DiscordStatusUpdater(makeWebhookConfig(), {
      now: () => nowMs,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      log: (msg) => logs.push(msg),
      fetch: () => Promise.resolve(slow429),
    });

    updater.notify(makeStatus({ updatedAt: nowMs }));
    await Promise.resolve();
    await Promise.resolve();

    updater.stop();
    releaseJson();
    await updater.whenIdle();

    expect(logs).toEqual([]);
    expect(scheduler.pendingCount()).toBe(0);
    expect(scheduler.scheduledDelays).toEqual([]);
  });

  test('stop() aborts in-flight requests, clears pending timers, and ignores further notifications', async () => {
    let nowMs = 6_000_000;
    const scheduler = makeFakeScheduler();
    const logs: string[] = [];
    let aborted = false;
    let fetchCalls = 0;

    const updater = new DiscordStatusUpdater(makeWebhookConfig(), {
      now: () => nowMs,
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      log: (msg) => logs.push(msg),
      fetch: (_url, init) => {
        fetchCalls += 1;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true;
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      },
    });

    updater.notify(makeStatus({ updatedAt: nowMs }));
    expect(fetchCalls).toBe(1);

    updater.stop();
    await updater.whenIdle();
    expect(aborted).toBe(true);
    expect(logs).toEqual([]);
    expect(scheduler.pendingCount()).toBe(0);

    nowMs += 60_000;
    updater.notify(makeStatus({ updatedAt: nowMs, players: { online: 10, max: 40 } }));
    expect(fetchCalls).toBe(1);
  });

  test('redactWebhookSecrets strips full URLs and raw tokens', () => {
    const raw = `Error calling ${TEST_WEBHOOK_URL}/messages/${TEST_MESSAGE_ID} (${TEST_WEBHOOK_TOKEN})`;
    const redacted = redactWebhookSecrets(raw, TEST_WEBHOOK_URL);
    expect(redacted).not.toContain(TEST_WEBHOOK_TOKEN);
    expect(redacted).not.toContain(TEST_WEBHOOK_URL);
  });
});
