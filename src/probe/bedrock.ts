import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

import type { BedrockProbeResult } from '../types.ts';

export const RAKNET_MAGIC = Uint8Array.from([
  0x00, 0xff, 0xff, 0x00, 0xfe, 0xfe, 0xfe, 0xfe, 0xfd, 0xfd, 0xfd, 0xfd, 0x12, 0x34, 0x56, 0x78,
]);

const ID_UNCONNECTED_PING = 0x01;
const ID_UNCONNECTED_PONG = 0x1c;
const DEFAULT_CLIENT_GUID = 0x646168646f726d63n;
const textDecoder = new TextDecoder();

export function buildRakNetPing(
  timestamp: bigint = BigInt(Date.now()),
  clientGuid: bigint = DEFAULT_CLIENT_GUID,
): Uint8Array {
  const buf = new Uint8Array(33);
  const view = new DataView(buf.buffer);
  buf[0] = ID_UNCONNECTED_PING;
  view.setBigInt64(1, timestamp, false);
  buf.set(RAKNET_MAGIC, 9);
  view.setBigUint64(25, clientGuid, false);
  return buf;
}

export function parseRakNetPong(buf: Uint8Array, expectedTimestamp?: bigint): boolean {
  if (buf.length < 35) return false;
  if (buf[0] !== ID_UNCONNECTED_PONG) return false;

  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (expectedTimestamp !== undefined && view.getBigInt64(1, false) !== expectedTimestamp) {
    return false;
  }

  for (let i = 0; i < RAKNET_MAGIC.length; i++) {
    if (buf[17 + i] !== RAKNET_MAGIC[i]) return false;
  }

  const strLen = view.getUint16(33, false);
  if (strLen < 5 || buf.length < 35 + strLen) return false;

  const prefix = textDecoder.decode(buf.subarray(35, 35 + 5));
  return prefix === 'MCPE;' || prefix === 'MCEE;';
}

const FAILED_BEDROCK_RESULT: BedrockProbeResult = {
  ok: false,
  latencyMs: null,
};

export function probeBedrock(
  host: string,
  port: number,
  timeoutMs: number,
): Promise<BedrockProbeResult> {
  return new Promise((resolve) => {
    let settled = false;
    let sentAt = performance.now();
    let activeSocket: Bun.udp.Socket<'buffer'> | null = null;

    const finish = (result: BedrockProbeResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (activeSocket) {
        try {
          activeSocket.close();
        } catch {
          // Ignore already-closed sockets.
        }
        activeSocket = null;
      }
      resolve(result);
    };

    const timer = setTimeout(() => finish(FAILED_BEDROCK_RESULT), timeoutMs);
    const pingTimestamp = BigInt(Date.now());

    void (async () => {
      try {
        const ipVersion = isIP(host);
        const targetIp = ipVersion === 0 ? (await lookup(host, { family: 4 })).address : host;
        if (settled) return;

        const bindHost = ipVersion === 6 ? '::' : '0.0.0.0';

        const socket = await Bun.udpSocket({
          hostname: bindHost,
          port: 0,
          socket: {
            data(_socket, data, senderPort) {
              if (settled) return;
              if (senderPort !== port) return;
              const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
              if (parseRakNetPong(bytes, pingTimestamp)) {
                const latencyMs = Math.max(0, Math.round(performance.now() - sentAt));
                finish({ ok: true, latencyMs });
              }
            },
            error() {
              finish(FAILED_BEDROCK_RESULT);
            },
          },
        });

        activeSocket = socket;
        if (settled) {
          try {
            socket.close();
          } catch {
            // Ignore closed socket.
          }
          activeSocket = null;
          return;
        }

        const ping = buildRakNetPing(pingTimestamp);
        sentAt = performance.now();
        socket.send(ping, port, targetIp);
      } catch {
        finish(FAILED_BEDROCK_RESULT);
      }
    })();
  });
}
