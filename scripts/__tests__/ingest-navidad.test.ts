import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { slugFromFilename, dedupeByChecksum, parseManifest, mergeEnrichment } from '../ingest-navidad.mjs';

const execFileAsync = promisify(execFile);

const SCRIPT_PATH = fileURLToPath(new URL('../ingest-navidad.mjs', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Crea un directorio temporal con ficheros de prueba y lo devuelve. */
async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), 'cyf-ingest-test-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('slugFromFilename', () => {
  it('extrae el id de mensaje final', () => {
    expect(slugFromFilename('photo_2026-10-05_06-33-34_26389.jpg')).toBe('navidad-26389');
  });

  it('ignora el sufijo de duplicado', () => {
    expect(slugFromFilename('photo_2026-11-11_11-37-45_27088 (1).jpg')).toBe('navidad-27088');
  });

  it('cae a un nombre saneado cuando no hay id', () => {
    expect(slugFromFilename('diseño especial.jpg')).toBe('navidad-diseno-especial');
  });

  it('acepta cualquier sufijo numerico de duplicado', () => {
    expect(slugFromFilename('photo_2026-11-11_11-37-45_27088 (2).jpg')).toBe('navidad-27088');
  });

  it('no confunde la fecha con el id', () => {
    expect(slugFromFilename('photo_2026-10-05_06-33-34_26389.png')).toBe('navidad-26389');
  });
});

describe('dedupeByChecksum', () => {
  it('conserva la primera entrada de cada checksum', () => {
    const entries = [
      { checksum: 'a', slug: 'navidad-1' },
      { checksum: 'b', slug: 'navidad-2' },
      { checksum: 'a', slug: 'navidad-3' },
    ];
    expect(dedupeByChecksum(entries).map((e) => e.slug)).toEqual(['navidad-1', 'navidad-2']);
  });

  it('devuelve un array vacio sin entradas', () => {
    expect(dedupeByChecksum([])).toEqual([]);
  });

  it('conserva el objeto original intacto, no una copia recortada', () => {
    const first = { checksum: 'a', slug: 'navidad-1', bytes: 10 };
    const dup = { checksum: 'a', slug: 'navidad-9', bytes: 10 };
    const result = dedupeByChecksum([first, dup]);
    expect(result).toHaveLength(1);
    expect(result[0]).toBe(first);
  });
});

describe('parseManifest', () => {
  it('parsea entradas validas', () => {
    const json = JSON.stringify([
      { slug: 'navidad-26389', title: 'Navidad 26389', mockup_url: 'https://x/na/a.jpg', sort_order: 0 },
    ]);
    expect(parseManifest(json)).toHaveLength(1);
  });

  it('conserva todos los campos de una entrada valida', () => {
    const entry = {
      slug: 'navidad-26389',
      title: 'Navidad 26389',
      mockup_url: 'https://x/na/a.jpg',
      artwork_url: null,
      sort_order: 7,
      is_public: true,
    };
    expect(parseManifest(JSON.stringify([entry]))).toEqual([entry]);
  });

  it('descarta entradas sin slug o sin mockup_url', () => {
    const json = JSON.stringify([
      { slug: 'navidad-1', mockup_url: 'https://x/na/a.jpg' },
      { title: 'sin slug', mockup_url: 'https://x/na/b.jpg' },
      { slug: 'navidad-3' },
    ]);
    expect(parseManifest(json)).toHaveLength(1);
  });

  it('descarta la entrada invalida y se queda con la valida', () => {
    const json = JSON.stringify([
      { title: 'sin slug', mockup_url: 'https://x/na/b.jpg' },
      { slug: 'navidad-1', mockup_url: 'https://x/na/a.jpg' },
    ]);
    const parsed = parseManifest(json);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].slug).toBe('navidad-1');
  });

  it('descarta entradas con slug o mockup_url vacios', () => {
    const json = JSON.stringify([
      { slug: '', mockup_url: 'https://x/na/a.jpg' },
      { slug: 'navidad-2', mockup_url: '' },
    ]);
    expect(parseManifest(json)).toEqual([]);
  });

  it('devuelve un array vacio para json malformado', () => {
    expect(parseManifest('{not json')).toEqual([]);
  });

  it('devuelve un array vacio si el json no es un array', () => {
    expect(parseManifest('{"slug":"navidad-1"}')).toEqual([]);
  });
});

/**
 * Escribe el mapeo de design -> etiqueta que usa la ingesta.
 *
 * Sin mapeo la ingesta no sabe en qué carpeta va cada imagen: la etiqueta es
 * el nombre de la carpeta, así que es el fichero que decide el orden del
 * bucket.
 */
async function writeMapping(dir: string, slugs: string[], label = 'santa-claus'): Promise<string> {
  const mappingPath = path.join(dir, 'mapeo.json');
  const etiquetas: Record<string, string> = {};
  for (const slug of slugs) etiquetas[slug] = label;
  await writeFile(mappingPath, JSON.stringify({ catalog: 'navidad', etiquetas }));
  return mappingPath;
}

describe('ingest-navidad (CLI)', () => {
  it('deduplica por MD5 y escribe el manifiesto', async () => {
    await withTempDir(async (dir) => {
      // Dos ficheros con contenido identico (patron real " (1)") y uno distinto.
      await writeFile(path.join(dir, 'photo_2026-11-11_11-37-45_27088.jpg'), 'contenido-a');
      await writeFile(path.join(dir, 'photo_2026-11-11_11-37-45_27088 (1).jpg'), 'contenido-a');
      await writeFile(path.join(dir, 'photo_2026-10-05_06-33-34_26389.jpg'), 'contenido-b');

      const mapeoPath = await writeMapping(dir, ['navidad-26389', 'navidad-27088']);
      const manifestPath = path.join(dir, 'manifest.json');
      const labelsPath = path.join(dir, 'labels.json');
      const { stdout } = await execFileAsync(
        process.execPath,
        [SCRIPT_PATH, '--src', dir, '--dry-run', '--manifest', manifestPath, '--mapeo', mapeoPath, '--labels', labelsPath],
        { cwd: REPO_ROOT },
      );

      expect(stdout).toContain('Found 3 files');
      expect(stdout).toContain('1 duplicates removed');
      expect(stdout).toContain('2 unique');

      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      expect(manifest).toHaveLength(2);
      expect(manifest.map((e: { slug: string }) => e.slug).sort()).toEqual([
        'navidad-26389',
        'navidad-27088',
      ]);
      expect(manifest.map((e: { sort_order: number }) => e.sort_order).sort()).toEqual([0, 1]);
      for (const entry of manifest) {
        // Clave RELATIVA, no URL absoluta: el dominio del bucket se decide en
        // el despliegue (VITE_CATALOG_ASSET_BASE), no se congela aquí.
        expect(entry.mockup_url).toMatch(/^catalog\/[a-z-]+\/[a-z-]+\/navidad-\d+\.jpg$/);
        expect(entry.is_public).toBe(true);
      }
    });
  });

  it('guarda claves relativas y no URLs absolutas en el manifiesto', async () => {
    await withTempDir(async (dir) => {
      await writeFile(path.join(dir, 'photo_2026-10-05_06-33-34_26389.jpg'), 'contenido-b');

      const mapeoPath = await writeMapping(dir, ['navidad-26389', 'navidad-27088']);
      const manifestPath = path.join(dir, 'manifest.json');
      const labelsPath = path.join(dir, 'labels.json');
      await execFileAsync(
        process.execPath,
        [SCRIPT_PATH, '--src', dir, '--dry-run', '--manifest', manifestPath, '--mapeo', mapeoPath, '--labels', labelsPath],
        { cwd: REPO_ROOT },
      );

      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      expect(manifest).toHaveLength(1);

      const entry = manifest[0];
      // Guardián de la regresión: si alguien reintroduce el dominio, falla.
      expect(entry.mockup_url).not.toMatch(/^https?:/);
      expect(entry.mockup_url).not.toContain('cyfcustom.site');
      expect(entry.mockup_url).toBe('catalog/navidad/santa-claus/navidad-26389.jpg');
      expect(entry.label).toBe('santa-claus');

      // El arte plano, cuando existe, se construye igual: clave relativa.
      expect(entry.artwork_url).toBeNull();
      if (entry.artwork_url !== null) {
        expect(entry.artwork_url).not.toMatch(/^https?:/);
        expect(entry.artwork_url).toMatch(/^art\/[a-z-]+\/[a-z-]+\/navidad-\d+\.png$/);
      }
    });
  });

  it('empareja el arte plano por slug y lo guarda como clave relativa', async () => {
    await withTempDir(async (dir) => {
      // Mockup JPG y arte plano PNG con el mismo id final.
      await writeFile(path.join(dir, 'photo_2026-10-05_06-33-34_26389.jpg'), 'mockup');
      await writeFile(path.join(dir, 'photo_2026-10-05_06-33-34_26389.png'), 'arte-plano');

      const mapeoPath = await writeMapping(dir, ['navidad-26389', 'navidad-27088']);
      const manifestPath = path.join(dir, 'manifest.json');
      const labelsPath = path.join(dir, 'labels.json');
      await execFileAsync(
        process.execPath,
        [SCRIPT_PATH, '--src', dir, '--dry-run', '--manifest', manifestPath, '--mapeo', mapeoPath, '--labels', labelsPath],
        { cwd: REPO_ROOT },
      );

      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      // El PNG es arte plano, no un mockup: no genera una entrada propia.
      expect(manifest).toHaveLength(1);
      expect(manifest[0].slug).toBe('navidad-26389');
      expect(manifest[0].artwork_url).toBe('art/navidad/santa-claus/navidad-26389.png');
      expect(manifest[0].artwork_url).not.toMatch(/^https?:/);
    });
  });

  it('avisa del arte plano sin mockup equivalente en vez de perderlo en silencio', async () => {
    await withTempDir(async (dir) => {
      // Un mockup y un PNG cuyo id final no corresponde a ningun mockup.
      await writeFile(path.join(dir, 'photo_2026-10-05_06-33-34_26389.jpg'), 'mockup');
      await writeFile(path.join(dir, 'photo_2026-01-01_00-00-00_99999.png'), 'arte-suelto');

      const mapeoPath = await writeMapping(dir, ['navidad-26389', 'navidad-27088']);
      const manifestPath = path.join(dir, 'manifest.json');
      const labelsPath = path.join(dir, 'labels.json');
      const { stderr } = await execFileAsync(
        process.execPath,
        [SCRIPT_PATH, '--src', dir, '--dry-run', '--manifest', manifestPath, '--mapeo', mapeoPath, '--labels', labelsPath],
        { cwd: REPO_ROOT },
      );

      // El aviso nombra el fichero huérfano: no se pierde en silencio.
      expect(stderr).toContain('arte plano sin mockup equivalente');
      expect(stderr).toContain('photo_2026-01-01_00-00-00_99999.png');

      // El PNG huérfano no genera entrada propia.
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      expect(manifest).toHaveLength(1);
      expect(manifest[0].slug).toBe('navidad-26389');
      expect(manifest[0].artwork_url).toBeNull();
    });
  });

  it('falla con error explicito cuando dos arte planos comparten slug', async () => {
    await withTempDir(async (dir) => {
      // Dos PNG con el mismo id final y distinto contenido: solo cabe uno
      // junto al mockup, el otro se perderia en silencio.
      await writeFile(path.join(dir, 'photo_2026-10-05_06-33-34_26389.jpg'), 'mockup');
      await writeFile(path.join(dir, 'photo_2026-10-05_06-33-34_26389.png'), 'arte-a');
      await writeFile(path.join(dir, 'photo_2026-11-11_11-37-45_26389.png'), 'arte-b');

      const mapeoPath = await writeMapping(dir, ['navidad-26389', 'navidad-27088']);
      const manifestPath = path.join(dir, 'manifest.json');
      const labelsPath = path.join(dir, 'labels.json');
      await expect(
        execFileAsync(
          process.execPath,
          [SCRIPT_PATH, '--src', dir, '--dry-run', '--manifest', manifestPath, '--mapeo', mapeoPath, '--labels', labelsPath],
          { cwd: REPO_ROOT },
        ),
      ).rejects.toThrow(/arte plano duplicado/i);
    });
  });

  it('falla con error explicito cuando dos ficheros unicos comparten slug', async () => {
    await withTempDir(async (dir) => {
      // Mismo id final, distinto contenido: el slug seria duplicado y
      // catalog_items.slug es UNIQUE en la base de datos.
      await writeFile(path.join(dir, 'photo_2026-11-11_11-37-45_27088.jpg'), 'contenido-a');
      await writeFile(path.join(dir, 'photo_2026-12-12_09-00-00_27088.jpg'), 'contenido-b');

      const mapeoPath = await writeMapping(dir, ['navidad-26389', 'navidad-27088']);
      const manifestPath = path.join(dir, 'manifest.json');
      const labelsPath = path.join(dir, 'labels.json');
      await expect(
        execFileAsync(
          process.execPath,
          [SCRIPT_PATH, '--src', dir, '--dry-run', '--manifest', manifestPath, '--mapeo', mapeoPath, '--labels', labelsPath],
          { cwd: REPO_ROOT },
        ),
      ).rejects.toThrow(/slug/i);
    });
  });

  it('sube con --remote para que la subida llegue al bucket remoto', async () => {
    await withTempDir(async (dir) => {
      // Un wrangler simulado graba el argv que recibe el script.
      const binDir = path.join(dir, 'bin');
      const srcDir = path.join(dir, 'src');
      await mkdir(binDir, { recursive: true });
      await mkdir(srcDir, { recursive: true });
      await writeFile(path.join(srcDir, 'photo_2026-10-05_06-33-34_26389.jpg'), 'contenido');
      await writeFile(path.join(srcDir, 'photo_2026-10-05_06-33-34_26389.png'), 'arte-plano');

      const mapeoPath = await writeMapping(dir, ['navidad-26389']);
      const argvLog = path.join(dir, 'argv.log');
      const mockWrangler = path.join(binDir, 'wrangler');
      await writeFile(
        mockWrangler,
        `#!/bin/sh\nprintf '%s\\n' "$@" >> ${JSON.stringify(argvLog)}\n`,
        { mode: 0o755 },
      );

      await execFileAsync(
        process.execPath,
        [
          SCRIPT_PATH,
          '--src', srcDir,
          '--manifest', path.join(dir, 'manifest.json'),
          '--mapeo', mapeoPath,
          '--labels', path.join(dir, 'labels.json'),
        ],
        {
          cwd: REPO_ROOT,
          env: { ...process.env, PATH: `${binDir}${path.delimiter}${process.env.PATH ?? ''}` },
        },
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

  it('empareja el arte plano que llega en otra carpeta (--art-src)', async () => {
    await withTempDir(async (dir) => {
      const mockupDir = path.join(dir, 'mockups');
      const artDir = path.join(dir, 'plano');
      await mkdir(mockupDir);
      await mkdir(artDir);
      // El PNG se llama por id a secas: el emparejamiento es por id final.
      await writeFile(path.join(mockupDir, 'photo_2026-10-05_06-33-34_26389.jpg'), 'mockup');
      await writeFile(path.join(artDir, '26389.png'), 'arte-plano');

      const mapeoPath = await writeMapping(dir, ['navidad-26389', 'navidad-27088']);
      const manifestPath = path.join(dir, 'manifest.json');
      const labelsPath = path.join(dir, 'labels.json');
      await execFileAsync(
        process.execPath,
        [
          SCRIPT_PATH,
          '--src', mockupDir,
          '--art-src', artDir,
          '--dry-run',
          '--manifest', manifestPath,
          '--mapeo', mapeoPath,
          '--labels', path.join(dir, 'labels.json'),
        ],
        { cwd: REPO_ROOT },
      );

      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      expect(manifest).toHaveLength(1);
      expect(manifest[0].artwork_url).toBe('art/navidad/santa-claus/navidad-26389.png');
    });
  });

  it('reejecutar la ingesta no borra el enriquecimiento del manifiesto', async () => {
    await withTempDir(async (dir) => {
      await writeFile(path.join(dir, 'photo_2026-10-05_06-33-34_26389.jpg'), 'mockup');
      const mapeoPath = await writeMapping(dir, ['navidad-26389', 'navidad-27088']);
      const manifestPath = path.join(dir, 'manifest.json');
      const labelsPath = path.join(dir, 'labels.json');
      // Manifiesto ya enriquecido, como lo deja el enriquecimiento con IA.
      await writeFile(
        manifestPath,
        JSON.stringify([
          {
            slug: 'navidad-26389',
            title: 'Grinch con vestido',
            category: 'otros',
            tags: ['grinch', 'vestido'],
            mockup_url: 'catalog/navidad/santa-claus/navidad-26389.jpg',
            artwork_url: null,
          },
        ]),
        'utf8',
      );

      await execFileAsync(
        process.execPath,
        [SCRIPT_PATH, '--src', dir, '--dry-run', '--manifest', manifestPath, '--mapeo', mapeoPath, '--labels', labelsPath],
        { cwd: REPO_ROOT },
      );

      // Regresión: la ingesta solo sabe de ficheros. Si escribiera
      // `title: slug` perderíamos los 292 nombres y las 12 categorías.
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      expect(manifest[0].title).toBe('Grinch con vestido');
      expect(manifest[0].category).toBe('otros');
      expect(manifest[0].tags).toEqual(['grinch', 'vestido']);
    });
  });
});

describe('mergeEnrichment', () => {
  it('conserva el titulo, la categoria y las etiquetas del manifiesto previo', () => {
    const merged = mergeEnrichment(
      [{ slug: 'navidad-26389', title: 'navidad-26389', mockup_url: 'na/navidad-26389.jpg' }],
      [
        {
          slug: 'navidad-26389',
          title: 'Grinch con vestido',
          category: 'otros',
          tags: ['grinch', 'vestido'],
          mockup_url: 'na/navidad-26389.jpg',
        },
      ],
    );
    expect(merged[0].title).toBe('Grinch con vestido');
    expect(merged[0].category).toBe('otros');
    expect(merged[0].tags).toEqual(['grinch', 'vestido']);
  });

  it('conserva el orden de claves del manifiesto previo', () => {
    const merged = mergeEnrichment(
      [{ slug: 'navidad-26389', title: 'navidad-26389', mockup_url: 'na/navidad-26389.jpg' }],
      [
        {
          slug: 'navidad-26389',
          title: 'Grinch con vestido',
          category: 'otros',
          tags: ['grinch', 'vestido'],
          mockup_url: 'na/navidad-26389.jpg',
        },
      ],
    );
    expect(Object.keys(merged[0])).toEqual([
      'slug',
      'title',
      'category',
      'tags',
      'mockup_url',
    ]);
  });

  it('deja el titulo en el slug cuando el design es nuevo', () => {
    const merged = mergeEnrichment(
      [{ slug: 'navidad-99999', title: 'navidad-99999', mockup_url: 'na/navidad-99999.jpg' }],
      [],
    );
    expect(merged[0].title).toBe('navidad-99999');
    expect(merged[0].category).toBeUndefined();
  });

  it('la ingesta manda en las rutas, que es lo que si sabe', () => {
    const merged = mergeEnrichment(
      [
        {
          slug: 'navidad-26389',
          title: 'navidad-26389',
          mockup_url: 'catalog/navidad/santa-claus/navidad-26389.jpg',
          artwork_url: 'art/navidad/santa-claus/navidad-26389.png',
        },
      ],
      [
        {
          slug: 'navidad-26389',
          title: 'Grinch con vestido',
          mockup_url: 'catalog/navidad/santa-claus/ANTIGUO.jpg',
          artwork_url: null,
        },
      ],
    );
    expect(merged[0].mockup_url).toBe('catalog/navidad/santa-claus/navidad-26389.jpg');
    expect(merged[0].artwork_url).toBe('art/navidad/santa-claus/navidad-26389.png');
  });
});
