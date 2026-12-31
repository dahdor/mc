import type { AppConfig } from './types.ts';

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

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const probeIntervalMs = parseIntInRange(env, 'PROBE_INTERVAL_MS', 10_000, 500, 3_600_000);
  const probeTimeoutMs = parseIntInRange(env, 'PROBE_TIMEOUT_MS', 2_500, 100, 60_000);

  if (probeTimeoutMs > probeIntervalMs) {
    throw new Error(
      `PROBE_TIMEOUT_MS (${probeTimeoutMs}) must not exceed PROBE_INTERVAL_MS (${probeIntervalMs})`,
    );
  }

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
  };
}
