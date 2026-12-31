import type { Lang } from './types.ts';

export interface CopyDict {
  landingTitle: string;
  statusTitle: string;
  langLabel: string;
  navStatus: string;
  online: string;
  degraded: string;
  offline: string;
  playersUnit: string;
  whitelistOnly: string;
  joinDiscord: string;
  serverStatus: string;
  live: string;
  reconnecting: string;
  allOperational: string;
  partialOutage: string;
  serverUnreachable: string;
  relayOnlineSuffix: string;
  noRecentContact: string;
  lastSeenPrefix: string;
  agoSuffix: string;
  updatedPrefix: string;
  players: string;
  relayLatency: string;
  relayRoute: string;
  edition: string;
  relayHost: string;
  javaServer: string;
  bedrockCrossplay: string;
  relayTunnel: string;
  operational: string;
  unreachable: string;
  unreachableLower: string;
  onlineLower: string;
  downLower: string;
  timeoutLower: string;
  lossSuffix: string;
  uptime24h: string;
  uptimeSuffix: string;
  ago24h: string;
  now: string;
  noOutages24h: string;
  noDataYet: string;
  outageSingular: string;
  outagePlural: string;
  externalRelayMonitor: string;
  barOperational: string;
  barDegraded: string;
  barOutage: string;
  barNoData: string;
  modsTitle: string;
  modsRecommended: string;
  modsManual: string;
  modsPrismNote: string;
  modsManualNotePrefix: string;
  modsDownloadMrpack: string;
  modsDownloadZip: string;
  modsUnavailable: string;
}

export const COPY: Record<Lang, CopyDict> = {
  en: {
    landingTitle: 'dahdor SMP — Minecraft Server',
    statusTitle: 'Status — dahdor SMP',
    langLabel: 'Cambiar a español',
    navStatus: 'Status',
    online: 'Online',
    degraded: 'Degraded',
    offline: 'Offline',
    playersUnit: 'players',
    whitelistOnly: 'Whitelist Only',
    joinDiscord: 'Join Discord',
    serverStatus: 'Server Status',
    live: 'Live',
    reconnecting: 'Reconnecting',
    allOperational: 'All Systems Operational',
    partialOutage: 'Partial Outage',
    serverUnreachable: 'Server Unreachable',
    relayOnlineSuffix: 'Relay online',
    noRecentContact: 'No recent contact',
    lastSeenPrefix: 'Last seen',
    agoSuffix: 'ago',
    updatedPrefix: 'Updated',
    players: 'Players',
    relayLatency: 'Relay Latency',
    relayRoute: 'Relay ↔ Server',
    edition: 'Edition',
    relayHost: 'Relay Host',
    javaServer: 'Java Server',
    bedrockCrossplay: 'Bedrock Crossplay',
    relayTunnel: 'Relay Tunnel',
    operational: 'Operational',
    unreachable: 'Unreachable',
    unreachableLower: 'unreachable',
    onlineLower: 'online',
    downLower: 'down',
    timeoutLower: 'timeout',
    lossSuffix: '% loss',
    uptime24h: '24-Hour Uptime',
    uptimeSuffix: '% uptime',
    ago24h: '24h ago',
    now: 'Now',
    noOutages24h: 'No outages in the last 24h',
    noDataYet: 'Collecting uptime data',
    outageSingular: '1 outage in 24h',
    outagePlural: 'outages in 24h',
    externalRelayMonitor: 'External relay monitor',
    barOperational: 'Operational',
    barDegraded: 'Degraded',
    barOutage: 'Outage',
    barNoData: 'No data',
    modsTitle: 'Mods — dahdor SMP',
    modsRecommended: 'Recommended',
    modsManual: 'Manual',
    modsPrismNote: 'Import directly in Prism or Modrinth.',
    modsManualNotePrefix: 'Extract into .minecraft/mods/',
    modsDownloadMrpack: 'Download .mrpack',
    modsDownloadZip: 'Download .zip',
    modsUnavailable: 'Unavailable',
  },
  es: {
    landingTitle: 'dahdor SMP — Servidor de Minecraft',
    statusTitle: 'Estado — dahdor SMP',
    langLabel: 'Switch to English',
    navStatus: 'Estado',
    online: 'En línea',
    degraded: 'Degradado',
    offline: 'Sin conexión',
    playersUnit: 'jugadores',
    whitelistOnly: 'Solo Whitelist',
    joinDiscord: 'Entrar al Discord',
    serverStatus: 'Estado del server',
    live: 'En vivo',
    reconnecting: 'Reconectando',
    allOperational: 'Todo operativo',
    partialOutage: 'Caída parcial',
    serverUnreachable: 'Server sin conexión',
    relayOnlineSuffix: 'Relay en línea',
    noRecentContact: 'Sin contacto reciente',
    lastSeenPrefix: 'Visto hace',
    agoSuffix: '',
    updatedPrefix: 'Actualizado hace',
    players: 'Jugadores',
    relayLatency: 'Latencia relay',
    relayRoute: 'Relay ↔ Servidor',
    edition: 'Edición',
    relayHost: 'Host relay',
    javaServer: 'Servidor Java',
    bedrockCrossplay: 'Bedrock Crossplay',
    relayTunnel: 'Túnel relay',
    operational: 'Operativo',
    unreachable: 'Sin conexión',
    unreachableLower: 'sin conexión',
    onlineLower: 'en línea',
    downLower: 'caído',
    timeoutLower: 'timeout',
    lossSuffix: '% pérdida',
    uptime24h: 'Uptime (24h)',
    uptimeSuffix: '% uptime',
    ago24h: 'Hace 24h',
    now: 'Ahora',
    noOutages24h: 'Sin caídas en las últimas 24h',
    noDataYet: 'Recopilando datos de uptime',
    outageSingular: '1 caída en 24h',
    outagePlural: 'caídas en 24h',
    externalRelayMonitor: 'Monitor relay externo',
    barOperational: 'Operativo',
    barDegraded: 'Degradado',
    barOutage: 'Caída',
    barNoData: 'Sin datos',
    modsTitle: 'Mods — dahdor SMP',
    modsRecommended: 'Recomendado',
    modsManual: 'Manual',
    modsPrismNote: 'Impórtalo directo en Prism o Modrinth.',
    modsManualNotePrefix: 'Extráelo en .minecraft/mods/',
    modsDownloadMrpack: 'Descargar .mrpack',
    modsDownloadZip: 'Descargar .zip',
    modsUnavailable: 'No disponible',
  },
};

export function parseAcceptLanguage(header: string | null): Lang {
  if (!header) return 'en';

  const entries = header
    .split(',')
    .map((part, index) => {
      const [rawTag, ...params] = part.trim().split(';');
      const tag = (rawTag ?? '').trim().toLowerCase();
      let q = 1;
      for (const param of params) {
        const [k, v] = param.trim().split('=');
        if (k?.trim() === 'q' && v !== undefined) {
          const parsed = Number.parseFloat(v);
          if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
            q = parsed;
          }
        }
      }
      return { tag, q, index };
    })
    .filter((entry) => entry.tag.length > 0 && entry.q > 0)
    .sort((a, b) => (b.q !== a.q ? b.q - a.q : a.index - b.index));

  for (const entry of entries) {
    if (entry.tag === 'es' || entry.tag.startsWith('es-')) return 'es';
    if (entry.tag === 'en' || entry.tag.startsWith('en-')) return 'en';
  }

  return 'en';
}

export function resolveRequestLang(url: URL, acceptLanguage: string | null): Lang {
  const param = url.searchParams.get('lang')?.toLowerCase();
  if (param === 'en' || param === 'es') return param;
  return parseAcceptLanguage(acceptLanguage);
}

export function formatMinutesAgo(lastSeenAt: number | null, nowMs: number, lang: Lang): string {
  const dict = COPY[lang];
  if (lastSeenAt === null) {
    return dict.noRecentContact;
  }
  const diffSec = Math.max(0, Math.floor((nowMs - lastSeenAt) / 1000));
  const diffMin = Math.floor(diffSec / 60);
  let span: string;
  if (diffMin < 1) {
    span = '<1 min';
  } else if (diffMin < 60) {
    span = `${diffMin} min`;
  } else {
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    span = m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return lang === 'es'
    ? `${dict.lastSeenPrefix} ${span}`
    : `${dict.lastSeenPrefix} ${span} ${dict.agoSuffix}`;
}

export function formatOutageSubnote(lastSeenAt: number | null, nowMs: number, lang: Lang): string {
  const dict = COPY[lang];
  return `${formatMinutesAgo(lastSeenAt, nowMs, lang)} · ${dict.relayOnlineSuffix}`;
}

export function formatUpdatedAgo(updatedAt: number, nowMs: number, lang: Lang): string {
  const dict = COPY[lang];
  const sec = Math.max(0, Math.floor((nowMs - updatedAt) / 1000));
  let span: string;
  if (sec < 60) {
    span = `${sec}s`;
  } else if (sec < 3600) {
    span = `${Math.floor(sec / 60)}m`;
  } else {
    span = `${Math.floor(sec / 3600)}h`;
  }
  return lang === 'es'
    ? `${dict.updatedPrefix} ${span}`
    : `${dict.updatedPrefix} ${span} ${dict.agoSuffix}`;
}
