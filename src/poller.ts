import { probeBedrock } from './probe/bedrock.ts';
import { probeJava } from './probe/java.ts';
import type { StatusStore } from './store.ts';
import type {
  AppConfig,
  BedrockProbeResult,
  JavaProbeResult,
  ProbeSample,
  PublicStatus,
} from './types.ts';

export interface ProbeFunctions {
  probeJava: (host: string, port: number, timeoutMs: number) => Promise<JavaProbeResult>;
  probeBedrock: (host: string, port: number, timeoutMs: number) => Promise<BedrockProbeResult>;
  now: () => number;
}

export type StatusListener = (status: PublicStatus, payloadJson: string) => void;
export type ProbeListener = (status: PublicStatus) => void;

export function statusFingerprint(status: PublicStatus): string {
  return JSON.stringify({
    serverName: status.serverName,
    state: status.state,
    online: status.online,
    lastSeenAt: status.online ? null : status.lastSeenAt,
    edition: status.edition,
    players: status.players,
    latencyMs: status.latencyMs,
    probes: status.probes,
    uptime24h: {
      pct: status.uptime24h.pct,
      outageCount: status.uptime24h.outageCount,
      buckets: status.uptime24h.buckets.map((b) => ({
        startMs: b.startMs,
        state: b.state,
        uptimePct: b.uptimePct,
        downMinutes: b.downMinutes,
      })),
    },
  });
}

export class StatusPoller {
  private readonly config: AppConfig;
  private readonly store: StatusStore;
  private readonly probes: ProbeFunctions;
  private readonly listeners = new Set<StatusListener>();
  private readonly probeListeners = new Set<ProbeListener>();
  private latestStatus: PublicStatus;
  private latestJson: string;
  private lastFingerprint: string;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private inFlight = false;

  constructor(config: AppConfig, store: StatusStore, probes?: Partial<ProbeFunctions>) {
    this.config = config;
    this.store = store;
    this.probes = {
      probeJava: probes?.probeJava ?? probeJava,
      probeBedrock: probes?.probeBedrock ?? probeBedrock,
      now: probes?.now ?? (() => Date.now()),
    };

    this.latestStatus = this.store.buildPublicStatus(this.config, this.probes.now());
    this.latestJson = JSON.stringify(this.latestStatus);
    this.lastFingerprint = statusFingerprint(this.latestStatus);
  }

  getLatest(): PublicStatus {
    return this.latestStatus;
  }

  getLatestJson(): string {
    return this.latestJson;
  }

  subscriberCount(): number {
    return this.listeners.size;
  }

  subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onProbe(listener: ProbeListener): () => void {
    this.probeListeners.add(listener);
    return () => {
      this.probeListeners.delete(listener);
    };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.tick();
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.listeners.clear();
    this.probeListeners.clear();
  }

  private async tick(): Promise<void> {
    if (!this.running) return;
    try {
      await this.probeOnce();
    } catch {
      // Probe failures are isolated; keep loop alive.
    }
    if (this.running) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.tick();
      }, this.config.probeIntervalMs);
    }
  }

  async probeOnce(): Promise<PublicStatus> {
    if (this.inFlight) return this.latestStatus;
    this.inFlight = true;
    try {
      const [java, bedrock] = await Promise.all([
        this.probes.probeJava(
          this.config.mcHost,
          this.config.mcJavaPort,
          this.config.probeTimeoutMs,
        ),
        this.probes.probeBedrock(
          this.config.mcHost,
          this.config.mcBedrockPort,
          this.config.probeTimeoutMs,
        ),
      ]);

      const ts = this.probes.now();
      const online = java.ok || bedrock.ok;
      const latencyMs = java.ok ? java.latencyMs : bedrock.ok ? bedrock.latencyMs : null;

      const sample: ProbeSample = {
        ts,
        online,
        javaOk: java.ok,
        bedrockOk: bedrock.ok,
        playersOnline: java.ok && java.playersOnline !== null ? java.playersOnline : 0,
        playersMax: java.ok && java.playersMax !== null ? java.playersMax : 0,
        javaLatencyMs: java.ok ? java.latencyMs : null,
        bedrockLatencyMs: bedrock.ok ? bedrock.latencyMs : null,
        latencyMs,
        version: java.ok ? java.version : null,
      };

      this.store.recordSample(sample);

      const nextStatus = this.store.buildPublicStatus(this.config, ts);
      const nextJson = JSON.stringify(nextStatus);
      const nextFingerprint = statusFingerprint(nextStatus);

      this.latestStatus = nextStatus;
      this.latestJson = nextJson;

      for (const listener of this.probeListeners) {
        try {
          listener(nextStatus);
        } catch {
          // Isolate broken probe listeners.
        }
      }

      if (nextFingerprint !== this.lastFingerprint) {
        this.lastFingerprint = nextFingerprint;
        for (const listener of this.listeners) {
          try {
            listener(nextStatus, nextJson);
          } catch {
            // Isolate broken subscribers.
          }
        }
      }

      return nextStatus;
    } finally {
      this.inFlight = false;
    }
  }
}
