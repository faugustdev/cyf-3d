import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const SCRIPT_PATH = fileURLToPath(new URL('../check-flat-art.mjs', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Catálogo mínimo para probar el emparejamiento por id final. */
const MANIFEST = [
  { slug: 'navidad-26389', title: 'Grinch con vestido', mockup_url: 'na/navidad-26389.jpg' },
  { slug: 'navidad-26390', title: 'Dinosaurios nórdicos', mockup_url: 'na/navidad-26390.jpg' },
];

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), 'cyf-check-art-test-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('check-flat-art (CLI)', () => {
  it('empareja los PNG nombrados por id y dice cuantos faltan', async () => {
    await withTempDir(async (dir) => {
      const artDir = path.join(dir, 'plano');
      const manifestPath = path.join(dir, 'manifest.json');
      await mkdir(artDir);
      await writeFile(path.join(artDir, '26389.png'), 'arte');
      await writeFile(manifestPath, JSON.stringify(MANIFEST), 'utf8');

      const { stdout } = await execFileAsync(
        process.execPath,
        [SCRIPT_PATH, '--art-src', artDir, '--manifest', manifestPath],
        { cwd: REPO_ROOT },
      );

      expect(stdout).toContain('Emparejados con el catálogo: 1 de 2');
      expect(stdout).toContain('Falta arte plano para: 1');
      expect(stdout).toContain('navidad-26390');
      expect(stdout).toContain('Se puede subir');
    });
  });

  it('falla y explica el nombre cuando un PNG no empareja', async () => {
    await withTempDir(async (dir) => {
      const artDir = path.join(dir, 'plano');
      const manifestPath = path.join(dir, 'manifest.json');
      await mkdir(artDir);
      // Nombre con palabras de más: produce otro slug y no empareja.
      await writeFile(path.join(artDir, '26389 editables.png'), 'arte');
      await writeFile(manifestPath, JSON.stringify(MANIFEST), 'utf8');

      const error = await execFileAsync(
        process.execPath,
        [SCRIPT_PATH, '--art-src', artDir, '--manifest', manifestPath],
        { cwd: REPO_ROOT },
      ).catch((err: unknown) => err as { code: number; stderr: string });

      expect(error.code).toBe(1);
      expect(error.stderr).toContain('26389 editables.png');
      expect(error.stderr).toContain('navidad-26389-editables');
    });
  });

  it('falla cuando la carpeta no tiene ningun PNG', async () => {
    await withTempDir(async (dir) => {
      const artDir = path.join(dir, 'plano');
      const manifestPath = path.join(dir, 'manifest.json');
      await mkdir(artDir);
      await writeFile(manifestPath, JSON.stringify(MANIFEST), 'utf8');

      const error = await execFileAsync(
        process.execPath,
        [SCRIPT_PATH, '--art-src', artDir, '--manifest', manifestPath],
        { cwd: REPO_ROOT },
      ).catch((err: unknown) => err as { code: number; stderr: string });

      expect(error.code).toBe(1);
      expect(error.stderr).toContain('No hay ningún PNG');
    });
  });
});
