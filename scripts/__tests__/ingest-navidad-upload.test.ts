import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const SCRIPT_PATH = fileURLToPath(new URL('../ingest-navidad.mjs', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Crea un directorio temporal con ficheros de prueba y lo devuelve. */
async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), 'cyf-ingest-upload-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Un `wrangler` simulado en el PATH: graba en `argv.log` los argumentos que
 * recibe. Si la ingesta intenta subir o borrar algo, queda escrito ahí.
 */
async function wranglerSimulado(dir: string) {
  const binDir = path.join(dir, 'bin');
  const argvLog = path.join(dir, 'argv.log');
  await mkdir(binDir, { recursive: true });
  await writeFile(
    path.join(binDir, 'wrangler'),
    `#!/bin/sh\nprintf '%s\\n' "$@" >> ${JSON.stringify(argvLog)}\n`,
    { mode: 0o755 },
  );
  return { argvLog, env: { ...process.env, PATH: `${binDir}${path.delimiter}${process.env.PATH ?? ''}` } };
}

/** Una carpeta de origen con un mockup y su arte plano (mismo id final). */
async function carpetaConUnDesign(dir: string) {
  const srcDir = path.join(dir, 'src');
  await mkdir(srcDir, { recursive: true });
  await writeFile(path.join(srcDir, 'photo_2026-10-05_06-33-34_26389.jpg'), 'contenido');
  await writeFile(path.join(srcDir, 'photo_2026-10-05_06-33-34_26389.png'), 'arte-plano');
  return srcDir;
}

/** Escribe el mapeo design -> etiqueta, con una sola etiqueta para todos. */
async function writeMapping(dir: string, slugs: string[], label = 'santa-claus'): Promise<string> {
  const mappingPath = path.join(dir, 'mapeo.json');
  const etiquetas: Record<string, string> = {};
  for (const slug of slugs) etiquetas[slug] = label;
  await writeFile(mappingPath, JSON.stringify({ catalog: 'navidad', etiquetas }));
  return mappingPath;
}

/**
 * El estudio sube las imágenes a mano y nadie escribe en el bucket por código.
 * De la ingesta solo se usa el manifiesto; que suba o borre algo en el bucket
 * tiene que pedirlo quien ejecuta el script, con `--subir`.
 *
 * Estas pruebas llevan un `wrangler` simulado en el PATH: no pueden tocar el
 * bucket de verdad y no necesitan autenticación. `--labels` apunta siempre al
 * temporal, para que ni un regreso al modo con subidas pise el informe del repo.
 */
describe('la ingesta no escribe en el bucket salvo que se pida', () => {
  it('sin --subir no llama a wrangler: solo reescribe el manifiesto', async () => {
    await withTempDir(async (dir) => {
      // Un flag olvidado no puede bastar para escribir (o borrar) en el bucket.
      const srcDir = await carpetaConUnDesign(dir);
      const { argvLog, env } = await wranglerSimulado(dir);
      const mapeoPath = await writeMapping(dir, ['navidad-26389']);
      const manifestPath = path.join(dir, 'manifest.json');

      const { stdout } = await execFileAsync(
        process.execPath,
        [
          SCRIPT_PATH,
          '--src', srcDir,
          '--manifest', manifestPath,
          '--labels', path.join(dir, 'labels.json'),
          '--mapeo', mapeoPath,
        ],
        { cwd: REPO_ROOT, env },
      );

      await expect(readFile(argvLog, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
      expect(stdout).toContain('Dry run');
      expect(JSON.parse(await readFile(manifestPath, 'utf8'))).toHaveLength(1);
    });
  });

  it('con --subir --dry-run tampoco sube: el modo seguro gana', async () => {
    await withTempDir(async (dir) => {
      // Quien añade `--subir` a un comando que ya llevaba `--dry-run` espera
      // una prueba; para subir de verdad hace falta pedir solo eso.
      const srcDir = await carpetaConUnDesign(dir);
      const { argvLog, env } = await wranglerSimulado(dir);
      const mapeoPath = await writeMapping(dir, ['navidad-26389']);

      await execFileAsync(
        process.execPath,
        [
          SCRIPT_PATH,
          '--src', srcDir,
          '--subir',
          '--dry-run',
          '--manifest', path.join(dir, 'manifest.json'),
          '--labels', path.join(dir, 'labels.json'),
          '--mapeo', mapeoPath,
        ],
        { cwd: REPO_ROOT, env },
      );

      await expect(readFile(argvLog, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
    });
  });

  it('con --subir sube con --remote para que la subida llegue al bucket remoto', async () => {
    await withTempDir(async (dir) => {
      const srcDir = await carpetaConUnDesign(dir);
      const { argvLog, env } = await wranglerSimulado(dir);
      const mapeoPath = await writeMapping(dir, ['navidad-26389']);

      await execFileAsync(
        process.execPath,
        [
          SCRIPT_PATH,
          '--src', srcDir,
          '--subir',
          '--manifest', path.join(dir, 'manifest.json'),
          '--mapeo', mapeoPath,
          '--labels', path.join(dir, 'labels.json'),
        ],
        { cwd: REPO_ROOT, env },
      );

      const argv = (await readFile(argvLog, 'utf8')).split('\n').filter(Boolean);

      // Regresión: sin `--remote`, wrangler 4 escribe en el store local
      // (.wrangler/state/v3/r2/) y sale con codigo 0 sin subir nada a la nube.
      expect(argv).toContain('--remote');
      // Cada fichero va a su raíz: catalog/ es de las fotos de venta y art/
      // del arte plano.
      expect(argv.slice(0, 4)).toEqual([
        'r2',
        'object',
        'put',
        'cyf-catalog/catalog/navidad/santa-claus/navidad-26389.jpg',
      ]);
      expect(argv).toContain('cyf-catalog/art/navidad/santa-claus/navidad-26389.png');
      expect(argv).toContain('--cache-control');
      expect(argv).toContain('public, max-age=31536000, immutable');

      // El manifiesto guarda la clave del bucket (relativa a su raíz), no una URL.
      const manifest = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'));
      expect(manifest[0].mockup_url).toBe('catalog/navidad/santa-claus/navidad-26389.jpg');
    });
  });
});
