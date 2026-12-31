import { describe, expect, test } from 'bun:test';

import {
  buildRakNetPing,
  parseRakNetPong,
  probeBedrock,
  RAKNET_MAGIC,
} from '../src/probe/bedrock.ts';
import {
  decodeVarInt,
  encodeVarInt,
  framePacket,
  parseStatusResponsePacket,
  probeJava,
  sanitizeVersion,
} from '../src/probe/java.ts';

function buildSlpResponsePacket(payload: Record<string, unknown>): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const jsonLen = encodeVarInt(jsonBytes.length);
  const body = new Uint8Array(jsonLen.length + jsonBytes.length);
  body.set(jsonLen, 0);
  body.set(jsonBytes, jsonLen.length);
  return framePacket(0x00, body);
}

describe('Java SLP codec & probe', () => {
  test('VarInt round-trips boundary values and handles truncated/oversized input', () => {
    for (const value of [0, 1, 127, 128, 255, 25565, 2097151, 2147483647]) {
      const encoded = encodeVarInt(value);
      const decoded = decodeVarInt(encoded);
      expect(decoded).not.toBeNull();
      expect(decoded?.value).toBe(value);
      expect(decoded?.bytesRead).toBe(encoded.length);
    }

    expect(decodeVarInt(Uint8Array.from([0x80]))).toBeNull();
    expect(() => decodeVarInt(Uint8Array.from([0x80, 0x80, 0x80, 0x80, 0x80]))).toThrow();
  });

  test('sanitizeVersion strips color codes, formats semver, and drops private hosts/IPs', () => {
    expect(sanitizeVersion('§a26.4.1')).toBe('Java 26.4.1');
    expect(sanitizeVersion('Paper 1.21.4')).toBe('Paper 1.21.4');
    expect(sanitizeVersion('10.66.0.2:25565')).toBeNull();
    expect(sanitizeVersion('uiui-node')).toBeNull();
    expect(sanitizeVersion('yorozu')).toBeNull();
    expect(sanitizeVersion('casa')).toBeNull();
    expect(sanitizeVersion('mahoraga')).toBeNull();
    expect(sanitizeVersion('custom.internal', 'custom.internal')).toBeNull();
  });

  test('probes a real local TCP mock Minecraft server without exposing player names', async () => {
    const responsePacket = buildSlpResponsePacket({
      version: { name: '§b26.4.1', protocol: 769 },
      players: {
        max: 40,
        online: 5,
        sample: [
          { name: 'SecretPlayerOne', id: '00000000-0000-0000-0000-000000000001' },
          { name: 'AnotherSecretName', id: '00000000-0000-0000-0000-000000000002' },
        ],
      },
      description: { text: 'Private SMP' },
    });

    const receivedChunks: Uint8Array[] = [];
    const listener = Bun.listen({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        data(socket, data) {
          receivedChunks.push(new Uint8Array(data));
          const totalBytes = receivedChunks.reduce((sum, c) => sum + c.length, 0);
          // Handshake + 2-byte status request [0x01, 0x00]
          if (totalBytes >= 10) {
            // Send response split across two chunks to test incremental framing.
            const mid = Math.floor(responsePacket.length / 2);
            socket.write(responsePacket.subarray(0, mid));
            setTimeout(() => {
              socket.write(responsePacket.subarray(mid));
            }, 5);
          }
        },
      },
    });

    try {
      const res = await probeJava('127.0.0.1', listener.port, 1500);
      expect(res.ok).toBe(true);
      expect(res.playersOnline).toBe(5);
      expect(res.playersMax).toBe(40);
      expect(res.version).toBe('Java 26.4.1');
      expect(res.latencyMs).not.toBeNull();
      expect(res.latencyMs!).toBeGreaterThanOrEqual(0);
      expect(JSON.stringify(res)).not.toContain('SecretPlayerOne');
      expect(JSON.stringify(res)).not.toContain('AnotherSecretName');
    } finally {
      listener.stop(true);
    }
  });

  test('times out cleanly against a silent TCP server', async () => {
    const listener = Bun.listen({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        data() {
          // Intentionally stay silent.
        },
      },
    });

    try {
      const start = performance.now();
      const res = await probeJava('127.0.0.1', listener.port, 150);
      const elapsed = performance.now() - start;
      expect(res.ok).toBe(false);
      expect(res.latencyMs).toBeNull();
      expect(elapsed).toBeLessThan(1000);
    } finally {
      listener.stop(true);
    }
  });

  test('parseStatusResponsePacket returns null for incomplete frames', () => {
    const full = buildSlpResponsePacket({ players: { online: 1, max: 10 } });
    expect(parseStatusResponsePacket(full.subarray(0, 4))).toBeNull();
  });

  test('parseStatusResponsePacket redacts >32-char and boundary-spanning forbiddenHost before truncation', () => {
    const longHost = 'very-long-private-minecraft-backend-hostname.internal';
    expect(longHost.length).toBeGreaterThan(32);

    const longHostPacket = buildSlpResponsePacket({
      version: { name: `Paper 1.21.4 ${longHost}`, protocol: 769 },
      players: { online: 2, max: 20 },
    });
    const parsedLong = parseStatusResponsePacket(longHostPacket, longHost);
    expect(parsedLong).not.toBeNull();
    expect(parsedLong?.version).toBeNull();

    const boundaryHost = 'secret-backend.example.internal';
    const boundaryVersion = `Paper 1.21.4 hosted on ${boundaryHost}`;
    expect(boundaryVersion.indexOf(boundaryHost)).toBeLessThan(32);
    expect(boundaryVersion.indexOf(boundaryHost) + boundaryHost.length).toBeGreaterThan(32);

    const boundaryPacket = buildSlpResponsePacket({
      version: { name: boundaryVersion, protocol: 769 },
      players: { online: 3, max: 20 },
    });
    const parsedBoundary = parseStatusResponsePacket(boundaryPacket, boundaryHost);
    expect(parsedBoundary).not.toBeNull();
    expect(parsedBoundary?.version).toBeNull();
  });
});

describe('Bedrock RakNet codec & probe', () => {
  test('builds valid 33-byte Unconnected Ping and validates Unconnected Pong', () => {
    const ping = buildRakNetPing(42n);
    expect(ping.length).toBe(33);
    expect(ping[0]).toBe(0x01);
    expect(ping.subarray(9, 25)).toEqual(RAKNET_MAGIC);

    const motd = new TextEncoder().encode('MCPE;dahdor SMP;766;1.21.50;5;40;12345;World;Survival;');
    const pong = new Uint8Array(35 + motd.length);
    pong[0] = 0x1c;
    new DataView(pong.buffer).setBigInt64(1, 42n, false);
    pong.set(RAKNET_MAGIC, 17);
    new DataView(pong.buffer).setUint16(33, motd.length, false);
    pong.set(motd, 35);

    expect(parseRakNetPong(pong)).toBe(true);
    expect(parseRakNetPong(pong, 42n)).toBe(true);
    expect(parseRakNetPong(pong, 99n)).toBe(false);
    expect(parseRakNetPong(pong.subarray(0, 20))).toBe(false);
    // Truncated pong: declared strLen exceeds remaining buffer length
    expect(parseRakNetPong(pong.subarray(0, pong.length - 1), 42n)).toBe(false);

    const badMagic = new Uint8Array(pong);
    badMagic[17] = 0xff;
    expect(parseRakNetPong(badMagic, 42n)).toBe(false);
  });

  test('probes a real local UDP mock Bedrock server via IP and resolved hostname', async () => {
    const serverSocket = await Bun.udpSocket({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        data(socket, buf, port, addr) {
          const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
          if (bytes.length === 33 && bytes[0] === 0x01) {
            const motd = new TextEncoder().encode(
              'MCPE;Geyser;766;1.21.50;5;40;999;SMP;Survival;1;19132;19133;',
            );
            const pong = new Uint8Array(35 + motd.length);
            pong[0] = 0x1c;
            pong.set(bytes.subarray(1, 9), 1);
            pong.set(RAKNET_MAGIC, 17);
            new DataView(pong.buffer).setUint16(33, motd.length, false);
            pong.set(motd, 35);
            socket.send(pong, port, addr);
          }
        },
      },
    });

    try {
      const ipRes = await probeBedrock('127.0.0.1', serverSocket.port, 1500);
      expect(ipRes.ok).toBe(true);
      expect(ipRes.latencyMs).not.toBeNull();
      expect(ipRes.latencyMs!).toBeGreaterThanOrEqual(0);

      const hostRes = await probeBedrock('localhost', serverSocket.port, 1500);
      expect(hostRes.ok).toBe(true);
      expect(hostRes.latencyMs).not.toBeNull();
      expect(hostRes.latencyMs!).toBeGreaterThanOrEqual(0);
    } finally {
      serverSocket.close();
    }
  });

  test('rejects Bedrock pong with mismatched ping timestamp', async () => {
    const serverSocket = await Bun.udpSocket({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        data(socket, buf, port, addr) {
          const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
          if (bytes.length === 33 && bytes[0] === 0x01) {
            const motd = new TextEncoder().encode('MCPE;Geyser;766;1.21.50;5;40;999;SMP;Survival;');
            const pong = new Uint8Array(35 + motd.length);
            pong[0] = 0x1c;
            const sentTs = new DataView(
              bytes.buffer,
              bytes.byteOffset,
              bytes.byteLength,
            ).getBigInt64(1, false);
            new DataView(pong.buffer).setBigInt64(1, sentTs + 1n, false);
            pong.set(RAKNET_MAGIC, 17);
            new DataView(pong.buffer).setUint16(33, motd.length, false);
            pong.set(motd, 35);
            socket.send(pong, port, addr);
          }
        },
      },
    });

    try {
      const res = await probeBedrock('127.0.0.1', serverSocket.port, 150);
      expect(res.ok).toBe(false);
      expect(res.latencyMs).toBeNull();
    } finally {
      serverSocket.close();
    }
  });

  test('times out cleanly against a silent UDP socket', async () => {
    const serverSocket = await Bun.udpSocket({
      hostname: '127.0.0.1',
      port: 0,
      socket: {
        data() {
          // Intentionally ignore ping.
        },
      },
    });

    try {
      const res = await probeBedrock('127.0.0.1', serverSocket.port, 150);
      expect(res.ok).toBe(false);
      expect(res.latencyMs).toBeNull();
    } finally {
      serverSocket.close();
    }
  });
});
