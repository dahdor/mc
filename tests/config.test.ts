import { describe, expect, test } from 'bun:test';

import { loadConfig } from '../src/config.ts';

describe('loadConfig', () => {
  test('returns safe defaults when env is empty', () => {
    const cfg = loadConfig({});
    expect(cfg.listenHost).toBe('127.0.0.1');
    expect(cfg.listenPort).toBe(8080);
    expect(cfg.mcHost).toBe('10.66.0.2');
    expect(cfg.mcJavaPort).toBe(25565);
    expect(cfg.mcBedrockPort).toBe(19132);
    expect(cfg.probeIntervalMs).toBe(10000);
    expect(cfg.probeTimeoutMs).toBe(2500);
    expect(cfg.dataDir).toBe('./data');
    expect(cfg.discordUrl).toBe('https://dahdor.gg/discord');
    expect(cfg.serverName).toBe('dahdor SMP');
    expect(cfg.fallbackEdition).toBe('Java 26.4.1');
    expect(cfg.maxSseClients).toBe(256);
    expect(cfg.modsDir).toBeNull();
    expect(cfg.discordWebhook).toBeNull();
  });

  test('parses valid overrides', () => {
    const cfg = loadConfig({
      LISTEN_HOST: '0.0.0.0',
      LISTEN_PORT: '9090',
      MC_HOST: '127.0.0.1',
      MC_JAVA_PORT: '25566',
      MC_BEDROCK_PORT: '19133',
      PROBE_INTERVAL_MS: '5000',
      PROBE_TIMEOUT_MS: '1000',
      DATA_DIR: '/var/lib/mc',
      DISCORD_URL: 'https://dahdor.gg/discord',
      SERVER_NAME: 'Test SMP',
      FALLBACK_EDITION: 'Java 1.21.5',
      MAX_SSE_CLIENTS: '128',
      MODS_DIR: '  /srv/mc/mods  ',
    });

    expect(cfg.listenHost).toBe('0.0.0.0');
    expect(cfg.listenPort).toBe(9090);
    expect(cfg.mcJavaPort).toBe(25566);
    expect(cfg.mcBedrockPort).toBe(19133);
    expect(cfg.probeIntervalMs).toBe(5000);
    expect(cfg.probeTimeoutMs).toBe(1000);
    expect(cfg.maxSseClients).toBe(128);
    expect(cfg.modsDir).toBe('/srv/mc/mods');
    expect(loadConfig({ MODS_DIR: '   ' }).modsDir).toBeNull();
  });

  test('rejects invalid ports, timeout > interval, and non-http discord URLs', () => {
    expect(() => loadConfig({ LISTEN_PORT: '70000' })).toThrow();
    expect(() => loadConfig({ MC_JAVA_PORT: '0' })).toThrow();
    expect(() => loadConfig({ PROBE_INTERVAL_MS: '1000', PROBE_TIMEOUT_MS: '2000' })).toThrow();
    expect(() => loadConfig({ DISCORD_URL: 'javascript:alert(1)' })).toThrow();
    expect(() => loadConfig({ LISTEN_PORT: 'abc' })).toThrow();
  });
});
