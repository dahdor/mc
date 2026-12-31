import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { formatBytes, isSafeModFilename, resolveModFile, scanModsDir } from '../src/mods.ts';

function withTempDir(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'mc-mods-test-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('mods artifact scanner and safe path resolver', () => {
  test('scanModsDir picks newest .mrpack and .zip with deterministic filename tie-break', () => {
    withTempDir((dir) => {
      const oldMrpack = join(dir, 'dahdor-smp-1.0.mrpack');
      const newMrpack = join(dir, 'dahdor-smp-1.1.mrpack');
      const tieZipA = join(dir, 'dahdor-smp-a.zip');
      const tieZipB = join(dir, 'dahdor-smp-b.zip');

      writeFileSync(oldMrpack, 'old-mrpack');
      writeFileSync(newMrpack, 'newer-mrpack-bytes');
      writeFileSync(tieZipA, 'zip-a');
      writeFileSync(tieZipB, 'zip-b-longer');

      // Unsafe/ignored entries
      writeFileSync(join(dir, 'bad name.zip'), 'space-name');
      writeFileSync(join(dir, 'double..dot.mrpack'), 'double-dot');
      writeFileSync(join(dir, 'sodium.jar'), 'jar-file');
      writeFileSync(join(dir, 'readme.txt'), 'text-file');
      mkdirSync(join(dir, 'nested.zip'));

      const t1 = new Date('2026-04-01T10:00:00Z');
      const t2 = new Date('2026-04-02T10:00:00Z');
      utimesSync(oldMrpack, t1, t1);
      utimesSync(newMrpack, t2, t2);
      utimesSync(tieZipA, t2, t2);
      utimesSync(tieZipB, t2, t2);

      const artifacts = scanModsDir(dir);
      expect(artifacts.mrpack).toEqual({
        filename: 'dahdor-smp-1.1.mrpack',
        sizeBytes: Buffer.byteLength('newer-mrpack-bytes'),
        href: '/mods/files/dahdor-smp-1.1.mrpack',
      });
      expect(artifacts.zip).toEqual({
        filename: 'dahdor-smp-b.zip',
        sizeBytes: Buffer.byteLength('zip-b-longer'),
        href: '/mods/files/dahdor-smp-b.zip',
      });
    });
  });

  test('scanModsDir handles null, missing directory, and file path cleanly', () => {
    expect(scanModsDir(null)).toEqual({ mrpack: null, zip: null });
    expect(scanModsDir('')).toEqual({ mrpack: null, zip: null });
    expect(scanModsDir(join(tmpdir(), 'definitely-missing-mc-mods-dir-99999'))).toEqual({
      mrpack: null,
      zip: null,
    });

    withTempDir((dir) => {
      const regularFile = join(dir, 'not-a-dir.zip');
      writeFileSync(regularFile, 'hello');
      expect(scanModsDir(regularFile)).toEqual({ mrpack: null, zip: null });
    });
  });

  test('resolveModFile allows valid regular files and blocks traversal, bad extensions, dirs, and symlinks', () => {
    withTempDir((root) => {
      const modsDir = join(root, 'mods');
      mkdirSync(modsDir);

      const outsideFile = join(root, 'secret.zip');
      writeFileSync(outsideFile, 'outside-secret');

      const validMrpack = join(modsDir, 'dahdor-smp-26.4.1.mrpack');
      const validZip = join(modsDir, 'dahdor-smp-26.4.1.zip');
      writeFileSync(validMrpack, 'mrpack-ok');
      writeFileSync(validZip, 'zip-ok');
      writeFileSync(join(modsDir, 'mod.jar'), 'jar');
      writeFileSync(join(modsDir, 'notes.txt'), 'txt');
      mkdirSync(join(modsDir, 'folder.zip'));

      expect(resolveModFile(modsDir, 'dahdor-smp-26.4.1.mrpack')).not.toBeNull();
      expect(resolveModFile(modsDir, 'dahdor-smp-26.4.1.zip')).not.toBeNull();

      // Traversal & unsafe filename attempts
      const blocked = [
        '../secret.zip',
        '..\\secret.zip',
        '%2e%2e/secret.zip',
        '..zip',
        'foo..bar.zip',
        'sub/dahdor-smp-26.4.1.zip',
        'sub\\dahdor-smp-26.4.1.zip',
        'mod.jar',
        'notes.txt',
        'folder.zip',
        'missing.zip',
        'bad name.zip',
        '',
      ];
      for (const name of blocked) {
        expect(resolveModFile(modsDir, name)).toBeNull();
      }
      expect(resolveModFile(null, 'dahdor-smp-26.4.1.zip')).toBeNull();

      // Symlink rejection (when OS permissions allow creating symlinks)
      const linkPath = join(modsDir, 'escape.zip');
      let symlinkCreated = false;
      try {
        symlinkSync(outsideFile, linkPath);
        symlinkCreated = true;
      } catch {
        // Windows without Developer Mode / admin may deny file symlinks (EPERM).
      }
      if (symlinkCreated) {
        expect(resolveModFile(modsDir, 'escape.zip')).toBeNull();
        const scanned = scanModsDir(modsDir);
        expect(scanned.zip?.filename).not.toBe('escape.zip');
      }
    });
  });

  test('isSafeModFilename and formatBytes handle edge cases cleanly', () => {
    expect(isSafeModFilename('dahdor-smp_26.4.1.mrpack')).toBe(true);
    expect(isSafeModFilename('mods-26.4.1.zip')).toBe(true);
    expect(isSafeModFilename('../a.zip')).toBe(false);
    expect(isSafeModFilename('a..b.zip')).toBe(false);
    expect(isSafeModFilename('a.jar')).toBe(false);

    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2765)).toBe('2.7 KB');
    expect(formatBytes(46_032_486)).toBe('43.9 MB');
  });
});
