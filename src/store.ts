import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { sanitizeVersion } from './probe/java.ts';
import type {
  AppConfig,
  BucketState,
  OverallState,
  ProbeSample,
  PublicStatus,
  Uptime24h,
  UptimeBucket,
} from './types.ts';

export const BUCKET_MS = 30 * 60 * 1000;
export const BUCKET_COUNT = 48;
export const RETENTION_MS = 8 * 24 * 60 * 60 * 1000;
const RECENT_LOSS_WINDOW_MS = 10 * 60 * 1000;
const PRUNE_EVERY_INSERTS = 60;

interface SampleRow {
  ts: number;
  online: number;
  java_ok: number;
  bedrock_ok: number;
  players_online: number;
  players_max: number;
  java_latency_ms: number | null;
  bedrock_latency_ms: number | null;
  latency_ms: number | null;
  version: string | null;
}

interface BucketRow {
  ts: number;
  online: number;
  java_ok: number;
  bedrock_ok: number;
}

export class StatusStore {
  private readonly db: Database;
  private insertsSincePrune = 0;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      this.db = new Database(dbPath, { create: true, strict: true });
      this.db.run('PRAGMA journal_mode = WAL');
      this.db.run('PRAGMA synchronous = NORMAL');
    } else {
      this.db = new Database(':memory:', { strict: true });
    }
    this.db.run('PRAGMA busy_timeout = 5000');

    this.db.run(`
      CREATE TABLE IF NOT EXISTS probe_samples (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        online INTEGER NOT NULL,
        java_ok INTEGER NOT NULL,
        bedrock_ok INTEGER NOT NULL,
        players_online INTEGER NOT NULL,
        players_max INTEGER NOT NULL,
        java_latency_ms INTEGER,
        bedrock_latency_ms INTEGER,
        latency_ms INTEGER,
        version TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_probe_samples_ts ON probe_samples (ts DESC);
      CREATE INDEX IF NOT EXISTS idx_probe_samples_online_ts ON probe_samples (online, ts DESC);
    `);

    this.prune(Date.now());
  }

  static openInDir(dataDir: string): StatusStore {
    mkdirSync(dataDir, { recursive: true });
    return new StatusStore(join(dataDir, 'status.sqlite'));
  }

  recordSample(sample: ProbeSample): void {
    this.db
      .query(
        `INSERT INTO probe_samples (
          ts, online, java_ok, bedrock_ok, players_online, players_max,
          java_latency_ms, bedrock_latency_ms, latency_ms, version
        ) VALUES ($ts, $online, $javaOk, $bedrockOk, $playersOnline, $playersMax,
          $javaLatencyMs, $bedrockLatencyMs, $latencyMs, $version)`,
      )
      .run({
        ts: sample.ts,
        online: sample.online ? 1 : 0,
        javaOk: sample.javaOk ? 1 : 0,
        bedrockOk: sample.bedrockOk ? 1 : 0,
        playersOnline: sample.playersOnline,
        playersMax: sample.playersMax,
        javaLatencyMs: sample.javaLatencyMs,
        bedrockLatencyMs: sample.bedrockLatencyMs,
        latencyMs: sample.latencyMs,
        version: sample.version,
      });

    this.insertsSincePrune += 1;
    if (this.insertsSincePrune >= PRUNE_EVERY_INSERTS) {
      this.insertsSincePrune = 0;
      this.prune(sample.ts);
    }
  }

  prune(nowMs: number = Date.now()): number {
    const cutoff = nowMs - RETENTION_MS;
    const res = this.db.query('DELETE FROM probe_samples WHERE ts < $cutoff').run({ cutoff });
    return res.changes;
  }

  getLastSeenAt(): number | null {
    const row = this.db
      .query('SELECT MAX(ts) AS last_seen FROM probe_samples WHERE online = 1')
      .get() as { last_seen: number | null } | null;
    return row?.last_seen ?? null;
  }

  getLatestSample(): ProbeSample | null {
    const row = this.db
      .query(
        `SELECT ts, online, java_ok, bedrock_ok, players_online, players_max,
                java_latency_ms, bedrock_latency_ms, latency_ms, version
         FROM probe_samples
         ORDER BY ts DESC, id DESC
         LIMIT 1`,
      )
      .get() as SampleRow | null;

    if (!row) return null;
    return {
      ts: row.ts,
      online: row.online === 1,
      javaOk: row.java_ok === 1,
      bedrockOk: row.bedrock_ok === 1,
      playersOnline: row.players_online,
      playersMax: row.players_max,
      javaLatencyMs: row.java_latency_ms,
      bedrockLatencyMs: row.bedrock_latency_ms,
      latencyMs: row.latency_ms,
      version: row.version,
    };
  }

  getLastKnownEdition(fallback: string, forbiddenHost?: string): string {
    const row = this.db
      .query(
        `SELECT version FROM probe_samples
         WHERE version IS NOT NULL AND version != ''
         ORDER BY ts DESC, id DESC
         LIMIT 1`,
      )
      .get() as { version: string | null } | null;

    return sanitizeVersion(row?.version, forbiddenHost) ?? fallback;
  }

  getLastKnownMaxPlayers(): number {
    const row = this.db
      .query(
        `SELECT players_max FROM probe_samples
         WHERE players_max > 0
         ORDER BY ts DESC, id DESC
         LIMIT 1`,
      )
      .get() as { players_max: number } | null;

    return row?.players_max ?? 0;
  }

  getRecentLossPct(nowMs: number = Date.now()): number | null {
    const since = nowMs - RECENT_LOSS_WINDOW_MS;
    const row = this.db
      .query(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN online = 0 THEN 1 ELSE 0 END) AS down
         FROM probe_samples
         WHERE ts >= $since`,
      )
      .get({ since }) as { total: number; down: number | null } | null;

    if (!row || row.total === 0) return null;
    return Math.round(((row.down ?? 0) / row.total) * 100);
  }

  getUptime24h(nowMs: number = Date.now()): Uptime24h {
    const currentBucketStart = Math.floor(nowMs / BUCKET_MS) * BUCKET_MS;
    const firstBucketStart = currentBucketStart - (BUCKET_COUNT - 1) * BUCKET_MS;
    const windowEnd = currentBucketStart + BUCKET_MS;

    const rows = this.db
      .query(
        `SELECT ts, online, java_ok, bedrock_ok
         FROM probe_samples
         WHERE ts >= $start AND ts < $end
         ORDER BY ts ASC`,
      )
      .all({ start: firstBucketStart, end: windowEnd }) as BucketRow[];

    const counts = Array.from({ length: BUCKET_COUNT }, () => ({
      samples: 0,
      down: 0,
      degraded: 0,
    }));

    let totalSamples = 0;
    let totalDown = 0;

    for (const row of rows) {
      const idx = Math.floor((row.ts - firstBucketStart) / BUCKET_MS);
      if (idx < 0 || idx >= BUCKET_COUNT) continue;
      const entry = counts[idx]!;
      entry.samples += 1;
      totalSamples += 1;
      if (row.online === 0) {
        entry.down += 1;
        totalDown += 1;
      } else if (row.java_ok === 0 || row.bedrock_ok === 0) {
        entry.degraded += 1;
      }
    }

    const buckets: UptimeBucket[] = [];
    let outageCount = 0;
    let inOutageRun = false;

    for (let i = 0; i < BUCKET_COUNT; i++) {
      const startMs = firstBucketStart + i * BUCKET_MS;
      const entry = counts[i]!;

      if (entry.samples === 0) {
        inOutageRun = false;
        buckets.push({
          startMs,
          state: 'unknown',
          uptimePct: null,
          downMinutes: 0,
          samples: 0,
        });
        continue;
      }

      const downRatio = entry.down / entry.samples;
      const uptimePct = Math.round((1 - downRatio) * 1000) / 10;
      const downMinutes = entry.down > 0 ? Math.max(1, Math.round(downRatio * 30)) : 0;

      let state: BucketState;
      if (entry.down > 0 && downRatio >= 0.25) {
        state = 'down';
      } else if (entry.down > 0 || entry.degraded > 0) {
        state = 'degraded';
      } else {
        state = 'up';
      }

      if (entry.down > 0) {
        if (!inOutageRun) {
          outageCount += 1;
          inOutageRun = true;
        }
      } else {
        inOutageRun = false;
      }

      buckets.push({
        startMs,
        state,
        uptimePct,
        downMinutes,
        samples: entry.samples,
      });
    }

    const pct =
      totalSamples > 0 ? Math.round(((totalSamples - totalDown) / totalSamples) * 1000) / 10 : null;

    return {
      pct,
      outageCount,
      buckets,
    };
  }

  buildPublicStatus(config: AppConfig, nowMs: number = Date.now()): PublicStatus {
    const latest = this.getLatestSample();
    const lastSeenAt = this.getLastSeenAt();
    const uptime24h = this.getUptime24h(nowMs);
    const lossPct = this.getRecentLossPct(nowMs);
    const edition =
      sanitizeVersion(latest?.version, config.mcHost) ??
      this.getLastKnownEdition(config.fallbackEdition, config.mcHost);

    if (!latest) {
      return {
        serverName: config.serverName,
        state: 'offline',
        online: false,
        updatedAt: nowMs,
        lastSeenAt,
        edition,
        players: { online: 0, max: 0 },
        latencyMs: null,
        probes: {
          java: { ok: false, latencyMs: null },
          bedrock: { ok: false, latencyMs: null },
          tunnel: { ok: false, lossPct: null },
        },
        uptime24h,
      };
    }

    let state: OverallState;
    if (latest.javaOk && latest.bedrockOk) {
      state = 'online';
    } else if (latest.online) {
      state = 'degraded';
    } else {
      state = 'offline';
    }

    const playersMax = latest.playersMax > 0 ? latest.playersMax : this.getLastKnownMaxPlayers();

    return {
      serverName: config.serverName,
      state,
      online: latest.online,
      updatedAt: latest.ts,
      lastSeenAt,
      edition,
      players: {
        online: latest.online ? latest.playersOnline : 0,
        max: playersMax,
      },
      latencyMs: latest.online ? latest.latencyMs : null,
      probes: {
        java: { ok: latest.javaOk, latencyMs: latest.javaLatencyMs },
        bedrock: { ok: latest.bedrockOk, latencyMs: latest.bedrockLatencyMs },
        tunnel: { ok: latest.online, lossPct: latest.online ? (lossPct ?? 0) : null },
      },
      uptime24h,
    };
  }

  close(): void {
    this.db.close();
  }
}
