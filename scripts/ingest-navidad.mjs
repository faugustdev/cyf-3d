#!/usr/bin/env node
/**
 * Ingesta los mockups del catálogo de Navidad en Cloudflare R2.
 *
 * Deduplica por MD5, de modo que reejecutarlo solo sube lo que falta. Es
 * seguro ejecutar contra la misma carpeta tantas veces como haga falta.
 *
 * Uso:
 *   node scripts/ingest-navidad.mjs \
 *     --src "$HOME/Google Drive/My Drive/JGraficos-Groups/navidad" \
 *     [--bucket cyf-catalog] [--dry-run] [--manifest catalog-items.navidad.json]
 *
 * Requiere un wrangler autenticado (`wrangler login`): el script no puede
 * autenticarse por su cuenta.
 *
 * Antes de hashear y subir, los ficheros de origen se copian a un directorio
 * temporal local. La carpeta de origen está en Google Drive, que es I/O de
 * red: hashear los 350 ficheros directamente tarda minutos y puede agotar el
 * tiempo del proceso. El temporal vive fuera del repo y se borra al
 * terminar, así que no hay forma de commitear imágenes por accidente.
 *
 * El manifiesto guarda CLAVES RELATIVAS (`na/<slug>.<ext>`), no URLs
 * absolutas: el dominio del bucket todavía no existe y se decide en el
 * despliegue con VITE_CATALOG_ASSET_BASE. La app las resuelve con
 * catalogAsset(path) -> `${VITE_CATALOG_ASSET_BASE}/catalog/${path}`.
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);

const DEFAULT_BUCKET = 'cyf-catalog';
const DEFAULT_MANIFEST_PATH = 'catalog-items.navidad.json';
// Prefijos de clave DENTRO del bucket R2 (no son rutas de URL).
const MOCKUP_PREFIX = 'catalog/na';
const ARTWORK_PREFIX = 'catalog/art';

// ─── Pure helpers (exported for tests) ─────────────────────────────────────

/** photo_2026-10-05_06-33-34_26389.jpg → navidad-26389 */
export function slugFromFilename(filename) {
  const base = filename.replace(/\.[^.]+$/, '');       // strip extension
  const withoutDup = base.replace(/\s\(\d+\)$/, '');     // strip " (1)"
  const idMatch = withoutDup.match(/_(\d+)$/);
  if (idMatch) return `navidad-${idMatch[1]}`;
  const sanitized = withoutDup
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `navidad-${sanitized || 'sin-id'}`;
}

/** Keeps the first entry for each checksum. */
export function dedupeByChecksum(entries) {
  const seen = new Set();
  const out = [];
  for (const entry of entries) {
    if (seen.has(entry.checksum)) continue;
    seen.add(entry.checksum);
    out.push(entry);
  }
  return out;
}

/** Parses the manifest JSON, dropping malformed entries. */
export function parseManifest(json) {
  let raw;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    // Contrato explícito: un manifiesto ilegible se trata como vacío, no como
    // un error fatal. Es la razón de existir de esta función. El error no se
    // silencia: se reporta por stderr antes de devolver el array vacío.
    console.warn(
      `[ingest-navidad] Manifiesto ilegible (${error instanceof Error ? error.message : String(error)}); se trata como vacío.`,
    );
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e) => e && typeof e.slug === 'string' && e.slug.length > 0 &&
           typeof e.mockup_url === 'string' && e.mockup_url.length > 0
  );
}

// ─── CLI ────────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = {
    src: '',
    bucket: DEFAULT_BUCKET,
    dryRun: false,
    manifestPath: DEFAULT_MANIFEST_PATH,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--src') args.src = argv[++i] ?? '';
    else if (a === '--bucket') args.bucket = argv[++i] ?? DEFAULT_BUCKET;
    else if (a === '--manifest') args.manifestPath = argv[++i] ?? DEFAULT_MANIFEST_PATH;
    else if (a === '--dry-run') args.dryRun = true;
    else throw new Error(`Argumento desconocido: ${a}`);
  }
  return args;
}

/** MD5 del fichero, leído en streaming para no cargar el archivo en memoria. */
async function checksum(filePath) {
  const hash = createHash('md5');
  const stream = createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.src) {
    console.error('Missing --src <folder>');
    process.exit(1);
  }

  // Orden explícito: readdir no garantiza orden entre máquinas, y de él
  // depende sort_order. El sort por defecto (orden de bytes UTF-16) es
  // determinista y no depende de la configuración regional del sistema.
  const files = (await readdir(args.src))
    .filter((f) => /\.(jpe?g|png)$/i.test(f))
    .sort();
  console.log(`Found ${files.length} files in ${args.src}`);

  // Copia local: hashear y subir contra Google Drive es I/O de red.
  const stageDir = await mkdtemp(path.join(tmpdir(), 'cyf-ingest-navidad-'));
  try {
    const withChecksums = [];
    for (const file of files) {
      const stagedPath = path.join(stageDir, file);
      await copyFile(path.join(args.src, file), stagedPath);
      const info = await stat(stagedPath);
      withChecksums.push({
        file,
        bytes: info.size,
        checksum: await checksum(stagedPath),
      });
    }

    const unique = dedupeByChecksum(withChecksums);
    const uniqueMockups = unique.filter((f) => /\.(jpe?g)$/i.test(f.file));
    const uniqueArtwork = unique.filter((f) => /\.png$/i.test(f.file));
    console.log(`${withChecksums.length - unique.length} duplicates removed → ${unique.length} unique`);
    console.log(`${uniqueMockups.length} mockups, ${uniqueArtwork.length} flat artwork`);

    // El arte plano se empareja por slug: un PNG con el mismo id final que un
    // mockup es el arte plano de ese design.
    const mockupSlugs = new Set(uniqueMockups.map((f) => slugFromFilename(f.file)));
    const artworkBySlug = new Map();
    for (const artwork of uniqueArtwork) {
      const slug = slugFromFilename(artwork.file);
      const previous = artworkBySlug.get(slug);
      if (previous) {
        // Dos PNG con el mismo id final y distinto contenido: solo cabe uno
        // en `art/<slug>.png`, el otro se perdería en silencio.
        throw new Error(
          `Arte plano duplicado "${slug}": ${previous.file} y ${artwork.file} ` +
          `tienen contenido distinto pero el mismo id final.`,
        );
      }
      artworkBySlug.set(slug, artwork);
    }
    // Arte plano sin mockup equivalente: no hay entrada de catálogo donde
    // colgarlo, así que se avisa en vez de descartarlo en silencio.
    const orphanArtwork = uniqueArtwork.filter((f) => !mockupSlugs.has(slugFromFilename(f.file)));
    if (orphanArtwork.length > 0) {
      console.warn(
        `[ingest-navidad] ${orphanArtwork.length} fichero(s) de arte plano sin mockup equivalente, se omiten: ` +
        orphanArtwork.map((f) => f.file).join(', '),
      );
    }

    const entries = [];
    for (const [index, item] of uniqueMockups.entries()) {
      const slug = slugFromFilename(item.file);
      const ext = path.extname(item.file).toLowerCase();
      // Clave del objeto en R2: no cambia. El prefijo `catalog/` es el del
      // bucket; el manifiesto guarda la clave RELATIVA a ese prefijo.
      const key = `${MOCKUP_PREFIX}/${slug}${ext}`;
      // El manifiesto guarda la clave relativa, no una URL absoluta: el
      // dominio del bucket aún no existe y se decide en Vercel con
      // VITE_CATALOG_ASSET_BASE. La app resuelve con catalogAsset(path) ->
      // `${VITE_CATALOG_ASSET_BASE}/catalog/${path}`.
      const assetKey = `na/${slug}${ext}`;
      const artwork = artworkBySlug.get(slug);
      entries.push({
        slug,
        title: slug,
        mockup_key: key,
        mockup_url: assetKey,
        artwork_url: artwork ? `art/${slug}.png` : null,
        artwork_key: artwork ? `${ARTWORK_PREFIX}/${slug}.png` : null,
        product_id: null,
        design_id: null,
        price_cents: null,
        sizes: null,
        sort_order: index,
        is_public: true,
        bytes: item.bytes,
        checksum: item.checksum,
        // Campos internos: no forman parte del manifiesto.
        file: item.file,
        // Ruta local ya copiada: se sube desde aquí, no desde Google Drive.
        stagedPath: path.join(stageDir, item.file),
        artworkStagedPath: artwork ? path.join(stageDir, artwork.file) : null,
      });
    }

    // catalog_items.slug es UNIQUE en la base de datos: dos ficheros distintos
    // con el mismo id final producirían el mismo slug y el seed los
    // sobrescribiría en silencio, perdiendo un design.
    const bySlug = new Map();
    for (const entry of entries) {
      const previous = bySlug.get(entry.slug);
      if (previous) {
        throw new Error(
          `Slug duplicado "${entry.slug}": ${previous.file} y ${entry.file} ` +
          `tienen contenido distinto pero el mismo id final.`,
        );
      }
      bySlug.set(entry.slug, entry);
    }

    const manifest = entries.map(
      ({ mockup_key, artwork_key, bytes, checksum, file, stagedPath, artworkStagedPath, ...rest }) => rest,
    );

    if (args.dryRun) {
      // El manifiesto describe los ficheros de origen, no el estado de R2, así
      // que se puede emitir sin subir nada.
      await writeFile(args.manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
      console.log(JSON.stringify(manifest.slice(0, 3), null, 2));
      console.log(`Dry run: ${entries.length} entries would be uploaded.`);
      console.log(`Wrote ${args.manifestPath} with ${manifest.length} entries.`);
      return;
    }

    for (const entry of entries) {
      const uploads = [
        { key: entry.mockup_key, filePath: entry.stagedPath, contentType: 'image/jpeg' },
      ];
      if (entry.artwork_key && entry.artworkStagedPath) {
        uploads.push({ key: entry.artwork_key, filePath: entry.artworkStagedPath, contentType: 'image/png' });
      }
      for (const upload of uploads) {
        try {
          // `--remote` es obligatorio: en wrangler 4 el default es el modo LOCAL,
          // que escribe los blobs bajo `.wrangler/state/v3/r2/` y sale con
          // código 0 sin subir nada a la nube. Sin este flag, la subida "tiene
          // éxito" y todas las mockup_url del manifiesto dan 404.
          await execFileAsync('wrangler', [
            'r2', 'object', 'put', `${args.bucket}/${upload.key}`,
            '--file', upload.filePath,
            '--content-type', upload.contentType,
            '--cache-control', 'public, max-age=31536000, immutable',
            '--remote',
          ]);
        } catch (error) {
          throw new Error(`No se pudo subir ${upload.key} al bucket ${args.bucket}: ${error.message}`);
        }
      }
      process.stdout.write('.');
    }
    process.stdout.write('\n');

    await writeFile(args.manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log(`Wrote ${args.manifestPath} with ${manifest.length} entries.`);
  } finally {
    await rm(stageDir, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
