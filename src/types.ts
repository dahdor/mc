export type Lang = 'en' | 'es';
export type OverallState = 'online' | 'degraded' | 'offline';
export type BucketState = 'up' | 'degraded' | 'down' | 'unknown';

export interface DiscordWebhookConfig {
  webhookUrl: string;
  messageId: string;
  heartbeatMs: number;
  minIntervalMs: number;
}

export interface AppConfig {
  listenHost: string;
  listenPort: number;
  mcHost: string;
  mcJavaPort: number;
  mcBedrockPort: number;
  probeIntervalMs: number;
  probeTimeoutMs: number;
  dataDir: string;
  discordUrl: string;
  serverName: string;
  fallbackEdition: string;
  maxSseClients: number;
  modsDir: string | null;
  discordWebhook: DiscordWebhookConfig | null;
  discordWebhookWarning: string | null;
}

export interface ModArtifact {
  filename: string;
  sizeBytes: number;
  href: string;
}

export interface ModArtifacts {
  mrpack: ModArtifact | null;
  zip: ModArtifact | null;
}

export interface JavaProbeResult {
  ok: boolean;
  latencyMs: number | null;
  playersOnline: number | null;
  playersMax: number | null;
  version: string | null;
}

export interface BedrockProbeResult {
  ok: boolean;
  latencyMs: number | null;
}

export interface ProbeSample {
  ts: number;
  online: boolean;
  javaOk: boolean;
  bedrockOk: boolean;
  playersOnline: number;
  playersMax: number;
  javaLatencyMs: number | null;
  bedrockLatencyMs: number | null;
  latencyMs: number | null;
  version: string | null;
}

export interface UptimeBucket {
  startMs: number;
  state: BucketState;
  uptimePct: number | null;
  downMinutes: number;
  samples: number;
}

export interface Uptime24h {
  pct: number | null;
  outageCount: number;
  buckets: UptimeBucket[];
}

export interface PublicStatus {
  serverName: string;
  state: OverallState;
  online: boolean;
  updatedAt: number;
  lastSeenAt: number | null;
  edition: string;
  players: {
    online: number;
    max: number;
  };
  latencyMs: number | null;
  probes: {
    java: { ok: boolean; latencyMs: number | null };
    bedrock: { ok: boolean; latencyMs: number | null };
    tunnel: { ok: boolean; lossPct: number | null };
  };
  uptime24h: Uptime24h;
}
