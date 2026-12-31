import { describe, expect, test } from 'bun:test';

import { loadConfig } from '../src/config.ts';
import { BUCKET_COUNT, BUCKET_MS, RETENTION_MS, StatusStore } from '../src/store.ts';
import type { ProbeSample } from '../src/types.ts';

function makeSample(overrides: Partial<ProbeSample> & { ts: number }): ProbeSample {
  return {
    online: true,
    javaOk: true,
    bedrockOk: true,
    playersOnline: 4,
    playersMax: 40,
    javaLatencyMs: 50,
    bedrockLatencyMs: 52,
    latencyMs: 50,
    version: 'Java 26.4.1',
    ...overrides,
  };
}

describe('StatusStore', () => {
  test('computes 48x30m buckets, outage count, uptime %, and lastSeenAt accurately', () => {
    const store = new StatusStore(':memory:');
    try {
      const cfg = loadConfig({});
      // Align "now" cleanly inside a 30-minute bucket.
      const baseBucket = Math.floor(Date.UTC(2026, 4, 10, 17, 0, 0) / BUCKET_MS) * BUCKET_MS;
      const nowMs = baseBucket + 10 * 60 * 1000;

      // Bucket 0 (oldest in 24h window): 2 up samples
      const firstBucket = baseBucket - (BUCKET_COUNT - 1) * BUCKET_MS;
      store.recordSample(makeSample({ ts: firstBucket + 1000 }));
      store.recordSample(makeSample({ ts: firstBucket + 2000 }));

      // Bucket 10: 4 samples, 2 down (50% down -> 'down', 15m)
      const b10 = firstBucket + 10 * BUCKET_MS;
      store.recordSample(makeSample({ ts: b10 + 1000 }));
      store.recordSample(makeSample({ ts: b10 + 2000 }));
      store.recordSample(
        makeSample({
          ts: b10 + 3000,
          online: false,
          javaOk: false,
          bedrockOk: false,
          playersOnline: 0,
          latencyMs: null,
          javaLatencyMs: null,
          bedrockLatencyMs: null,
        }),
      );
      store.recordSample(
        makeSample({
          ts: b10 + 4000,
          online: false,
          javaOk: false,
          bedrockOk: false,
          playersOnline: 0,
          latencyMs: null,
          javaLatencyMs: null,
          bedrockLatencyMs: null,
        }),
      );

      // Bucket 11 (adjacent to bucket 10): also has a down sample -> same contiguous outage run!
      const b11 = firstBucket + 11 * BUCKET_MS;
      store.recordSample(
        makeSample({
          ts: b11 + 1000,
          online: false,
          javaOk: false,
          bedrockOk: false,
          playersOnline: 0,
          latencyMs: null,
          javaLatencyMs: null,
          bedrockLatencyMs: null,
        }),
      );

      // Bucket 20: Java ok, Bedrock down -> 'degraded'
      const b20 = firstBucket + 20 * BUCKET_MS;
      store.recordSample(
        makeSample({
          ts: b20 + 1000,
          online: true,
          javaOk: true,
          bedrockOk: false,
          bedrockLatencyMs: null,
        }),
      );

      // Bucket 47 (current bucket): online at +1m, then offline at +5m
      const lastOnlineTs = baseBucket + 60_000;
      store.recordSample(makeSample({ ts: lastOnlineTs, playersOnline: 5, playersMax: 40 }));
      store.recordSample(
        makeSample({
          ts: baseBucket + 5 * 60_000,
          online: false,
          javaOk: false,
          bedrockOk: false,
          playersOnline: 0,
          playersMax: 0,
          latencyMs: null,
          javaLatencyMs: null,
          bedrockLatencyMs: null,
          version: null,
        }),
      );

      const status = store.buildPublicStatus(cfg, nowMs);
      expect(status.uptime24h.buckets.length).toBe(48);
      expect(status.uptime24h.buckets[0]?.state).toBe('up');
      expect(status.uptime24h.buckets[1]?.state).toBe('unknown');
      expect(status.uptime24h.buckets[10]?.state).toBe('down');
      expect(status.uptime24h.buckets[10]?.downMinutes).toBe(15);
      expect(status.uptime24h.buckets[11]?.state).toBe('down');
      expect(status.uptime24h.buckets[20]?.state).toBe('degraded');
      expect(status.uptime24h.buckets[47]?.state).toBe('down');

      // Two distinct outage runs: [10..11] and [47]
      expect(status.uptime24h.outageCount).toBe(2);
      // 10 total samples: 4 down -> 6/10 = 60%
      expect(status.uptime24h.pct).toBe(60);

      expect(status.online).toBe(false);
      expect(status.state).toBe('offline');
      expect(status.lastSeenAt).toBe(lastOnlineTs);
      // Preserves last-known edition & max players across outage
      expect(status.edition).toBe('Java 26.4.1');
      expect(status.players.online).toBe(0);
      expect(status.players.max).toBe(40);
    } finally {
      store.close();
    }
  });

  test('prunes samples older than 8 days', () => {
    const store = new StatusStore(':memory:');
    try {
      const now = Date.UTC(2026, 4, 20, 12, 0, 0);
      store.recordSample(makeSample({ ts: now - RETENTION_MS - 60_000 }));
      store.recordSample(makeSample({ ts: now - 10_000 }));

      const deleted = store.prune(now);
      expect(deleted).toBe(1);
      expect(store.getLatestSample()?.ts).toBe(now - 10_000);
    } finally {
      store.close();
    }
  });
});
