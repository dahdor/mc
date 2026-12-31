import { lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';

import type { ModArtifact, ModArtifacts } from './types.ts';

const SAFE_MOD_FILENAME_RE = /^[A-Za-z0-9._-]+\.(?:mrpack|zip)$/;

export function isSafeModFilename(name: string): boolean {
  if (!SAFE_MOD_FILENAME_RE.test(name)) return false;
  if (name.includes('..') || name.includes('/') || name.includes('\\')) return false;
  return true;
}

function resolveRealModsDir(modsDir: string | null): string | null {
  if (!modsDir) return null;
  const trimmed = modsDir.trim();
  if (trimmed === '') return null;

  try {
    const base = resolve(trimmed);
    const stat = statSync(base);
    if (!stat.isDirectory()) return null;
    return realpathSync(base);
  } catch {
    return null;
  }
}

interface CandidateArtifact extends ModArtifact {
  mtimeMs: number;
}

function isNewerCandidate(
  candidate: CandidateArtifact,
  current: CandidateArtifact | null,
): boolean {
  if (!current) return true;
  if (candidate.mtimeMs !== current.mtimeMs) {
    return candidate.mtimeMs > current.mtimeMs;
  }
  return candidate.filename > current.filename;
}

export function scanModsDir(modsDir: string | null): ModArtifacts {
  const realBase = resolveRealModsDir(modsDir);
  if (!realBase) {
    return { mrpack: null, zip: null };
  }

  let entries: string[];
  try {
    entries = readdirSync(realBase);
  } catch {
    return { mrpack: null, zip: null };
  }

  let bestMrpack: CandidateArtifact | null = null;
  let bestZip: CandidateArtifact | null = null;

  for (const entry of entries) {
    if (!isSafeModFilename(entry)) continue;

    const candidatePath = resolve(realBase, entry);
    const rel = relative(realBase, candidatePath);
    if (rel === '' || rel.startsWith('..') || isAbsolute(rel) || rel !== entry) {
      continue;
    }

    let st: ReturnType<typeof lstatSync>;
    try {
      st = lstatSync(candidatePath);
    } catch {
      continue;
    }
    if (!st.isFile() || st.isSymbolicLink()) continue;

    const artifact: CandidateArtifact = {
      filename: entry,
      sizeBytes: st.size,
      href: `/mods/files/${encodeURIComponent(entry)}`,
      mtimeMs: st.mtimeMs,
    };

    if (entry.endsWith('.mrpack')) {
      if (isNewerCandidate(artifact, bestMrpack)) {
        bestMrpack = artifact;
      }
    } else if (entry.endsWith('.zip')) {
      if (isNewerCandidate(artifact, bestZip)) {
        bestZip = artifact;
      }
    }
  }

  return {
    mrpack: bestMrpack
      ? {
          filename: bestMrpack.filename,
          sizeBytes: bestMrpack.sizeBytes,
          href: bestMrpack.href,
        }
      : null,
    zip: bestZip
      ? {
          filename: bestZip.filename,
          sizeBytes: bestZip.sizeBytes,
          href: bestZip.href,
        }
      : null,
  };
}

export function resolveModFile(modsDir: string | null, requestedName: string): string | null {
  if (!isSafeModFilename(requestedName)) return null;

  const realBase = resolveRealModsDir(modsDir);
  if (!realBase) return null;

  const candidatePath = resolve(realBase, requestedName);
  const rel = relative(realBase, candidatePath);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel) || rel !== requestedName) {
    return null;
  }

  let st: ReturnType<typeof lstatSync>;
  try {
    st = lstatSync(candidatePath);
  } catch {
    return null;
  }
  if (!st.isFile() || st.isSymbolicLink()) return null;

  let realCandidate: string;
  try {
    realCandidate = realpathSync(candidatePath);
  } catch {
    return null;
  }

  const realRel = relative(realBase, realCandidate);
  if (
    realRel === '' ||
    realRel.startsWith('..') ||
    isAbsolute(realRel) ||
    realRel !== requestedName
  ) {
    return null;
  }

  return realCandidate;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value.toFixed(1)} ${units[idx]}`;
}
