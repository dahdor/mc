import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AppConfig, DiscordWebhookConfig } from './types.ts';

const DISCORD_SNOWFLAKE_RE = /^\d{17,20}$/;
const DISCORD_WEBHOOK_RE =
  /^https:\/\/discord\.com\/api\/webhooks\/(\d{17,20})\/([A-Za-z0-9_-]{1,256})$/;

function parseString(
  env: Record<string, string | undefined>,
  key: string,
  fallback: string,
): string {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  return raw.trim();
}

function parseOptionalString(env: Record<string, string | undefined>, key: string): string | null {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return null;
  return raw.trim();
}

function parseIntInRange(
  env: Record<string, string | undefined>,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return fallback;
  if (!/^\d+$/.test(raw.trim())) {
    throw new Error(`Invalid integer for ${key}: "${raw}"`);
  }
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`Out-of-range value for ${key}: ${value} (expected ${min}..${max})`);
  }
  return value;
}

function parseHttpUrl(
  env: Record<string, string | undefined>,
  key: string,
  fallback: string,
): string {
  const raw = parseString(env, key, fallback);
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid URL for ${key}: "${raw}"`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Unsupported URL protocol for ${key}: "${parsed.protocol}"`);
  }
  return parsed.toString().replace(/\/$/, '') === raw ? raw : parsed.href;
}

function validateDiscordWebhookUrl(raw: string, source: string): string {
  const match = DISCORD_WEBHOOK_RE.exec(raw);
  if (!match) {
    throw new Error(`Invalid ${source}: expected https://discord.com/api/webhooks/<id>/<token>`);
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid ${source}: expected https://discord.com/api/webhooks/<id>/<token>`);
  }

  const expectedPath = `/api/webhooks/${match[1]}/${match[2]}`;
  if (
    parsed.origin !== 'https://discord.com' ||
    parsed.pathname !== expectedPath ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.port !== ''
  ) {
    throw new Error(`Invalid ${source}: expected https://discord.com/api/webhooks/<id>/<token>`);
  }

  return raw;
}

function readWebhookUrlFile(filePath: string, source: string, optional: boolean): string | null {
  let content: string | null = null;
  let readErrorCode: string | null = null;
  try {
    content = readFileSync(filePath, 'utf8');
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : 'READ_ERROR';
    if (optional && code === 'ENOENT') {
      return null;
    }
    readErrorCode = code;
  }

  if (readErrorCode !== null || content === null) {
    // Intentionally omit `cause` so a raw misconfigured path containing a webhook token cannot leak.
    throw new Error(`Failed to read ${source} (${readErrorCode ?? 'READ_ERROR'})`);
  }

  const trimmed = content.trim();
  if (trimmed === '') {
    throw new Error(`Invalid ${source}: expected https://discord.com/api/webhooks/<id>/<token>`);
  }
  return validateDiscordWebhookUrl(trimmed, source);
}

function loadDiscordWebhookUrl(
  env: Record<string, string | undefined>,
  allowCredentialsFallback: boolean,
): string | null {
  const direct = parseOptionalString(env, 'DISCORD_WEBHOOK_URL');
  if (direct !== null) {
    return validateDiscordWebhookUrl(direct, 'DISCORD_WEBHOOK_URL');
  }

  const explicitFile = parseOptionalString(env, 'DISCORD_WEBHOOK_URL_FILE');
  if (explicitFile !== null) {
    return readWebhookUrlFile(explicitFile, 'DISCORD_WEBHOOK_URL_FILE', false);
  }

  if (allowCredentialsFallback) {
    const credentialsDir = parseOptionalString(env, 'CREDENTIALS_DIRECTORY');
    if (credentialsDir !== null) {
      return readWebhookUrlFile(
        join(credentialsDir, 'discord_webhook_url'),
        'CREDENTIALS_DIRECTORY/discord_webhook_url',
        true,
      );
    }
  }

  return null;
}

function parseDiscordSnowflake(
  env: Record<string, string | undefined>,
  key: string,
): string | null {
  const raw = parseOptionalString(env, key);
  if (raw === null) return null;
  if (!DISCORD_SNOWFLAKE_RE.test(raw)) {
    throw new Error(`Invalid ${key}: expected a 17-20 digit Discord snowflake`);
  }
  return raw;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const probeIntervalMs = parseIntInRange(env, 'PROBE_INTERVAL_MS', 10_000, 500, 3_600_000);
  const probeTimeoutMs = parseIntInRange(env, 'PROBE_TIMEOUT_MS', 2_500, 100, 60_000);

  if (probeTimeoutMs > probeIntervalMs) {
    throw new Error(
      `PROBE_TIMEOUT_MS (${probeTimeoutMs}) must not exceed PROBE_INTERVAL_MS (${probeIntervalMs})`,
    );
  }

  const discordMessageId = parseDiscordSnowflake(env, 'DISCORD_MESSAGE_ID');
  const discordWebhookUrl = loadDiscordWebhookUrl(env, discordMessageId !== null);
  const discordHeartbeatMs = parseIntInRange(env, 'DISCORD_HEARTBEAT_MS', 60_000, 1_000, 3_600_000);
  const discordMinIntervalMs = parseIntInRange(
    env,
    'DISCORD_MIN_INTERVAL_MS',
    5_000,
    1_000,
    3_600_000,
  );

  if (discordMinIntervalMs > discordHeartbeatMs) {
    throw new Error(
      `DISCORD_MIN_INTERVAL_MS (${discordMinIntervalMs}) must not exceed DISCORD_HEARTBEAT_MS (${discordHeartbeatMs})`,
    );
  }

  const discordWebhook: DiscordWebhookConfig | null =
    discordWebhookUrl !== null && discordMessageId !== null
      ? {
          webhookUrl: discordWebhookUrl,
          messageId: discordMessageId,
          heartbeatMs: discordHeartbeatMs,
          minIntervalMs: discordMinIntervalMs,
        }
      : null;

  const discordWebhookWarning: string | null =
    discordWebhookUrl !== null && discordMessageId === null
      ? 'mc: Discord webhook URL is configured without DISCORD_MESSAGE_ID; Discord status updates disabled'
      : discordWebhookUrl === null && discordMessageId !== null
        ? 'mc: DISCORD_MESSAGE_ID is configured without a Discord webhook URL; Discord status updates disabled'
        : null;

  return {
    listenHost: parseString(env, 'LISTEN_HOST', '127.0.0.1'),
    listenPort: parseIntInRange(env, 'LISTEN_PORT', 8080, 0, 65_535),
    mcHost: parseString(env, 'MC_HOST', '10.66.0.2'),
    mcJavaPort: parseIntInRange(env, 'MC_JAVA_PORT', 25_565, 1, 65_535),
    mcBedrockPort: parseIntInRange(env, 'MC_BEDROCK_PORT', 19_132, 1, 65_535),
    probeIntervalMs,
    probeTimeoutMs,
    dataDir: parseString(env, 'DATA_DIR', './data'),
    discordUrl: parseHttpUrl(env, 'DISCORD_URL', 'https://dahdor.gg/discord'),
    serverName: parseString(env, 'SERVER_NAME', 'dahdor SMP'),
    fallbackEdition: parseString(env, 'FALLBACK_EDITION', 'Java 26.4.1'),
    maxSseClients: parseIntInRange(env, 'MAX_SSE_CLIENTS', 256, 1, 4_096),
    modsDir: parseOptionalString(env, 'MODS_DIR'),
    discordWebhook,
    discordWebhookWarning,
  };
}
