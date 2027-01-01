import { loadConfig } from './config.ts';
import { buildDiscordPayload, DiscordStatusUpdater } from './discord.ts';
import { StatusPoller } from './poller.ts';
import { buildRakNetPing, parseRakNetPong, RAKNET_MAGIC } from './probe/bedrock.ts';
import {
  buildHandshakePacket,
  buildStatusRequestPacket,
  decodeVarInt,
  encodeVarInt,
  framePacket,
  parseStatusResponsePacket,
} from './probe/java.ts';
import { FAVICON_SVG, renderLandingHtml, renderModsPage, renderStatusHtml } from './render.ts';
import { startServer } from './server.ts';
import { StatusStore } from './store.ts';
import type { Lang } from './types.ts';

export function runSelfCheck(env: Record<string, string | undefined> = process.env): void {
  const config = loadConfig(env);

  // 1. Exercise Java SLP codec.
  const encoded = encodeVarInt(25565);
  const decoded = decodeVarInt(encoded);
  if (!decoded || decoded.value !== 25565) {
    throw new Error('Self-check failed: Java VarInt round-trip mismatch');
  }
  const handshake = buildHandshakePacket('example.invalid', 25565);
  const request = buildStatusRequestPacket();
  if (handshake.length === 0 || request.length !== 2) {
    throw new Error('Self-check failed: Java SLP packet builder invalid');
  }
  const jsonBytes = new TextEncoder().encode(
    JSON.stringify({
      version: { name: '26.4.1', protocol: 769 },
      players: { max: 40, online: 5, sample: [{ name: 'SecretPlayer', id: '0' }] },
    }),
  );
  const jsonLen = encodeVarInt(jsonBytes.length);
  const payload = new Uint8Array(jsonLen.length + jsonBytes.length);
  payload.set(jsonLen, 0);
  payload.set(jsonBytes, jsonLen.length);
  const parsed = parseStatusResponsePacket(framePacket(0x00, payload));
  if (!parsed || parsed.playersOnline !== 5 || parsed.playersMax !== 40) {
    throw new Error('Self-check failed: Java SLP response parser mismatch');
  }

  // 2. Exercise Bedrock RakNet codec.
  const ping = buildRakNetPing(1234n);
  if (ping.length !== 33 || ping[0] !== 0x01) {
    throw new Error('Self-check failed: RakNet ping invalid');
  }
  const pongStr = new TextEncoder().encode('MCPE;Server;766;1.21.50;0;40;1;World;Survival;');
  const pong = new Uint8Array(35 + pongStr.length);
  pong[0] = 0x1c;
  pong.set(RAKNET_MAGIC, 17);
  new DataView(pong.buffer).setUint16(33, pongStr.length, false);
  pong.set(pongStr, 35);
  if (!parseRakNetPong(pong)) {
    throw new Error('Self-check failed: RakNet pong parser rejected valid packet');
  }

  // 3. Exercise in-memory SQLite store + bucket calculation + SSR rendering.
  const store = new StatusStore(':memory:');
  try {
    const now = Date.now();
    store.recordSample({
      ts: now,
      online: true,
      javaOk: true,
      bedrockOk: true,
      playersOnline: 5,
      playersMax: 40,
      javaLatencyMs: 51,
      bedrockLatencyMs: 53,
      latencyMs: 51,
      version: parsed.version,
    });

    const status = store.buildPublicStatus(config, now);
    if (status.uptime24h.buckets.length !== 48 || !status.online) {
      throw new Error('Self-check failed: status store bucket math invalid');
    }

    const langs: Lang[] = ['en', 'es'];
    for (const lang of langs) {
      const landing = renderLandingHtml(status, config, lang);
      const statusHtml = renderStatusHtml(status, config, lang, now);
      const modsHtml = renderModsPage(lang, { mrpack: null, zip: null }, config);
      for (const body of [landing, statusHtml, modsHtml]) {
        if (!body.includes('<!doctype html>')) {
          throw new Error(`Self-check failed: invalid HTML render (${lang})`);
        }
        if (body.includes(config.mcHost) || body.includes('SecretPlayer')) {
          throw new Error('Self-check failed: privacy invariant violated');
        }
      }
    }

    if (!FAVICON_SVG.includes('<svg')) {
      throw new Error('Self-check failed: favicon SVG missing');
    }

    const discordPayload = JSON.stringify(buildDiscordPayload(status));
    if (discordPayload.includes(config.mcHost) || discordPayload.includes('SecretPlayer')) {
      throw new Error('Self-check failed: Discord payload privacy invariant violated');
    }
  } finally {
    store.close();
  }
}

function main(): void {
  if (process.argv.includes('--check')) {
    runSelfCheck(process.env);
    console.log('mc: check ok');
    return;
  }

  const config = loadConfig(process.env);
  if (config.discordWebhookWarning !== null) {
    console.warn(config.discordWebhookWarning);
  }
  const store = StatusStore.openInDir(config.dataDir);
  const poller = new StatusPoller(config, store);
  const discordUpdater =
    config.discordWebhook !== null ? new DiscordStatusUpdater(config.discordWebhook) : null;
  if (discordUpdater !== null) {
    poller.onProbe((status) => discordUpdater.notify(status));
  }
  poller.start();

  const handle = startServer({ config, poller });
  console.log(`mc: listening on http://${config.listenHost}:${handle.server.port}`);

  let shuttingDown = false;
  const shutdown = (): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    discordUpdater?.stop();
    poller.stop();
    handle.stop();
    store.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (import.meta.main) {
  main();
}
