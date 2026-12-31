import type { JavaProbeResult } from '../types.ts';

const MAX_RESPONSE_BYTES = 128 * 1024;
const PROTOCOL_VERSION = 769;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const INTERNAL_HOST_RE = /\b(?:uiui|yorozu|casa|mahoraga)\b/i;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;
const SEMVER_ONLY_RE = /^\d+(?:\.\d+)+(?:-[a-z0-9.]+)?$/i;

export function encodeVarInt(value: number): Uint8Array {
  const bytes: number[] = [];
  let v = value >>> 0;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    bytes.push(byte);
  } while (v !== 0);
  return Uint8Array.from(bytes);
}

export function decodeVarInt(
  buf: Uint8Array,
  offset = 0,
): { value: number; bytesRead: number } | null {
  let result = 0;
  let shift = 0;

  for (let i = 0; i < 5; i++) {
    const pos = offset + i;
    if (pos >= buf.length) return null;
    const byte = buf[pos]!;
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value: result, bytesRead: i + 1 };
    }
    shift += 7;
  }

  throw new Error('VarInt exceeds 5 bytes');
}

export function framePacket(packetId: number, payload: Uint8Array): Uint8Array {
  const idBytes = encodeVarInt(packetId);
  const lenBytes = encodeVarInt(idBytes.length + payload.length);
  const out = new Uint8Array(lenBytes.length + idBytes.length + payload.length);
  out.set(lenBytes, 0);
  out.set(idBytes, lenBytes.length);
  out.set(payload, lenBytes.length + idBytes.length);
  return out;
}

export function buildHandshakePacket(
  host: string,
  port: number,
  protocolVersion = PROTOCOL_VERSION,
): Uint8Array {
  const protoBytes = encodeVarInt(protocolVersion);
  const hostBytes = textEncoder.encode(host);
  const hostLenBytes = encodeVarInt(hostBytes.length);
  const nextStateBytes = encodeVarInt(1);

  const payload = new Uint8Array(
    protoBytes.length + hostLenBytes.length + hostBytes.length + 2 + nextStateBytes.length,
  );
  let cursor = 0;
  payload.set(protoBytes, cursor);
  cursor += protoBytes.length;
  payload.set(hostLenBytes, cursor);
  cursor += hostLenBytes.length;
  payload.set(hostBytes, cursor);
  cursor += hostBytes.length;
  payload[cursor++] = (port >> 8) & 0xff;
  payload[cursor++] = port & 0xff;
  payload.set(nextStateBytes, cursor);

  return framePacket(0x00, payload);
}

export function buildStatusRequestPacket(): Uint8Array {
  return Uint8Array.from([0x01, 0x00]);
}

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    out += code < 0x20 || code === 0x7f ? ' ' : input[i]!;
  }
  return out;
}

export function sanitizeVersion(
  raw: string | null | undefined,
  forbiddenHost?: string,
): string | null {
  if (!raw) return null;
  let cleaned = stripControlChars(raw.replace(/§./g, '')).replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  if (IPV4_RE.test(cleaned) || INTERNAL_HOST_RE.test(cleaned)) return null;
  if (forbiddenHost && cleaned.toLowerCase().includes(forbiddenHost.toLowerCase())) return null;
  if (SEMVER_ONLY_RE.test(cleaned)) {
    cleaned = `Java ${cleaned}`;
  }
  return cleaned.slice(0, 32);
}

export interface ParsedSlpResponse {
  playersOnline: number | null;
  playersMax: number | null;
  version: string | null;
}

function asNonNegativeInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

export function parseStatusResponsePacket(
  buf: Uint8Array,
  forbiddenHost?: string,
): ParsedSlpResponse | null {
  const outerLen = decodeVarInt(buf, 0);
  if (!outerLen) return null;
  if (outerLen.value <= 0 || outerLen.value > MAX_RESPONSE_BYTES) {
    throw new Error(`Invalid SLP packet length: ${outerLen.value}`);
  }
  const totalNeeded = outerLen.bytesRead + outerLen.value;
  if (buf.length < totalNeeded) return null;

  const packetBody = buf.subarray(outerLen.bytesRead, totalNeeded);
  const packetId = decodeVarInt(packetBody, 0);
  if (!packetId) throw new Error('Truncated SLP packet ID');
  if (packetId.value !== 0x00) {
    throw new Error(`Unexpected SLP packet ID: ${packetId.value}`);
  }

  const jsonLen = decodeVarInt(packetBody, packetId.bytesRead);
  if (!jsonLen) throw new Error('Truncated SLP JSON length');
  const jsonStart = packetId.bytesRead + jsonLen.bytesRead;
  const jsonEnd = jsonStart + jsonLen.value;
  if (jsonLen.value < 0 || jsonEnd > packetBody.length) {
    throw new Error('SLP JSON length exceeds packet bounds');
  }

  const rawJson = textDecoder.decode(packetBody.subarray(jsonStart, jsonEnd));
  const parsed: unknown = JSON.parse(rawJson);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('SLP response payload is not an object');
  }

  const record = parsed as Record<string, unknown>;
  const players =
    record['players'] && typeof record['players'] === 'object'
      ? (record['players'] as Record<string, unknown>)
      : null;
  const versionObj =
    record['version'] && typeof record['version'] === 'object'
      ? (record['version'] as Record<string, unknown>)
      : null;

  // Intentionally extract counts and version only; never read players.sample.
  const playersOnline = asNonNegativeInt(players?.['online']);
  const playersMax = asNonNegativeInt(players?.['max']);
  const rawVersion = typeof versionObj?.['name'] === 'string' ? versionObj['name'] : null;

  return {
    playersOnline,
    playersMax,
    version: sanitizeVersion(rawVersion, forbiddenHost),
  };
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  if (a.length === 0) return new Uint8Array(b);
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

const FAILED_JAVA_RESULT: JavaProbeResult = {
  ok: false,
  latencyMs: null,
  playersOnline: null,
  playersMax: null,
  version: null,
};

export function probeJava(host: string, port: number, timeoutMs: number): Promise<JavaProbeResult> {
  return new Promise((resolve) => {
    let settled = false;
    let sentAt = performance.now();
    let buffer: Uint8Array = new Uint8Array(0);
    let activeSocket: Bun.Socket<undefined> | null = null;

    const finish = (result: JavaProbeResult, graceful: boolean): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (activeSocket) {
        try {
          if (graceful) activeSocket.end();
          else activeSocket.terminate();
        } catch {
          // Ignore already-closed sockets.
        }
        activeSocket = null;
      }
      resolve(result);
    };

    const timer = setTimeout(() => finish(FAILED_JAVA_RESULT, false), timeoutMs);

    const handshake = buildHandshakePacket(host, port);
    const statusReq = buildStatusRequestPacket();
    const initialPayload = concatBytes(handshake, statusReq);

    Bun.connect({
      hostname: host,
      port,
      socket: {
        open(socket) {
          activeSocket = socket;
          if (settled) {
            socket.terminate();
            return;
          }
          sentAt = performance.now();
          socket.write(initialPayload);
        },
        data(_socket, chunk) {
          if (settled) return;
          if (buffer.length + chunk.length > MAX_RESPONSE_BYTES) {
            finish(FAILED_JAVA_RESULT, false);
            return;
          }
          buffer = concatBytes(buffer, chunk);
          try {
            const parsed = parseStatusResponsePacket(buffer, host);
            if (parsed) {
              const latencyMs = Math.max(0, Math.round(performance.now() - sentAt));
              finish(
                {
                  ok: true,
                  latencyMs,
                  playersOnline: parsed.playersOnline,
                  playersMax: parsed.playersMax,
                  version: parsed.version,
                },
                true,
              );
            }
          } catch {
            finish(FAILED_JAVA_RESULT, false);
          }
        },
        error() {
          finish(FAILED_JAVA_RESULT, false);
        },
        close() {
          finish(FAILED_JAVA_RESULT, false);
        },
        connectError() {
          finish(FAILED_JAVA_RESULT, false);
        },
      },
    })
      .then((socket) => {
        activeSocket = socket;
        if (settled) {
          try {
            socket.terminate();
          } catch {
            // Ignore closed socket.
          }
        }
      })
      .catch(() => {
        finish(FAILED_JAVA_RESULT, false);
      });
  });
}
