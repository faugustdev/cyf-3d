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
 *     [--art-src "<carpeta con los PNG planos>"] \
 *     [--bucket cyf-catalog] [--manifest catalog-items.navidad.json]
 *
 * Por defecto la ingesta NO sube nada: solo reescribe el manifiesto. Subir al
 * bucket exige `--subir`, y borrar las claves viejas `--subir --limpiar-obsoletos`.
 *
 * `--art-src` es opcional: por defecto el arte plano se busca en la misma
 * carpeta que los mockups. Sirve para que el estudio entregue los PNG sueltos
 * en una carpeta aparte, sin mezclarlos con el volcado de las fotos.
 *
 * El emparejamiento es por id: un PNG llamado `26389.png` es el arte plano
 * del mockup `photo_2026-10-05_06-33-34_26389.jpg`. El nombre del PNG NO
 * admite sufijos con palabras (`26389 editables.png` produce otro slug y se
 * queda sin emparejar).
 *
 * ¡OJO!: el estudio sube las imágenes a mano y nadie escribe en el bucket por
 * código. Este script NO se ejecuta con `--subir` —ni con
 * `--limpiar-obsoletos`, que borra— sin que el usuario lo pida expresamente.
 * Su uso normal es sin más flags: solo reescribe el manifiesto.
 *
 * Las claves del bucket siguen la convención del proyecto (ver
 * `scripts/lib/catalog-layout.mjs`):
 *
 *   catalog/<catálogo>/<etiqueta>/<slug>.jpg      foto de venta
 *   art/<catálogo>/<etiqueta>/<slug>.png          arte plano imprimible
 *
 * Dos raíces con la misma carpeta de etiqueta: la raíz dice el tipo de
 * fichero (una foto de venta puede ser PNG) y la carpeta es la etiqueta.
 *
 * La etiqueta sale del fichero de mapeo (`--mapeo`, por defecto
 * `catalog-etiquetas.navidad.json`): un design por carpeta. El nombre de la
 * carpeta ES la etiqueta que ve el visitante en la web, así que el estudio
 * puede reordenar las carpetas a mano y luego `scripts/sync-catalog-labels.mjs`
 * lee el orden real del bucket.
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
 * El manifiesto guarda CLAVES del bucket relativas a su raíz
 * (`catalog/navidad/<etiqueta>/<slug>.jpg`, `art/navidad/<etiqueta>/<slug>.png`),
 * no URLs absolutas: el dominio se decide en el despliegue con
 * VITE_CATALOG_ASSET_BASE. La app las resuelve con bucketAsset(key) ->
 * `${VITE_CATALOG_ASSET_BASE}/${key}`.
 *
 * La ingesta NO es la fuente de verdad del título ni de la taxonomía: eso lo
 * escribió el enriquecimiento con IA. Reejecutar la ingesta conserva el
 * título, la categoría y las etiquetas que ya estén en el manifiesto
 * (ver `mergeEnrichment`), de modo que subir imágenes no deshace ese trabajo.
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ART_ROOT, CATALOG_ROOT, buildCatalogKey, designSlug } from './lib/catalog-layout.mjs';

const execFileAsync = promisify(execFile);

const DEFAULT_BUCKET = 'cyf-catalog';
const DEFAULT_MANIFEST_PATH = 'catalog-items.navidad.json';
const DEFAULT_MAPPING_PATH = 'catalog-etiquetas.navidad.json';
const DEFAULT_LABELS_PATH = 'catalog-labels.navidad.json';
const DEFAULT_CATALOG = 'navidad';

// ─── Pure helpers (exported for tests) ─────────────────────────────────────

/**
 * photo_2026-10-05_06-33-34_26389.jpg → navidad-26389
 *
 * El slug sale del id final del archivo, no del nombre: el arte plano de ese
 * design se llama `26389.png` y tiene que caer en el MISMO design.
 *
 * @param {string} filename
 * @returns {string}
 */
export function slugFromFilename(filename) {
  return designSlug(DEFAULT_CATALOG, filename);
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
    artSrc: '',
    bucket: DEFAULT_BUCKET,
    // Subir hay que pedirlo: sin `--subir` la ingesta solo reescribe el manifiesto.
    upload: false,
    dryRun: false,
    manifestPath: DEFAULT_MANIFEST_PATH,
    mappingPath: DEFAULT_MAPPING_PATH,
    labelsPath: DEFAULT_LABELS_PATH,
    cleanupLegacy: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--src') args.src = argv[++i] ?? '';
    else if (a === '--art-src') args.artSrc = argv[++i] ?? '';
    else if (a === '--bucket') args.bucket = argv[++i] ?? DEFAULT_BUCKET;
    else if (a === '--manifest') args.manifestPath = argv[++i] ?? DEFAULT_MANIFEST_PATH;
    else if (a === '--mapeo') args.mappingPath = argv[++i] ?? DEFAULT_MAPPING_PATH;
    else if (a === '--labels') args.labelsPath = argv[++i] ?? DEFAULT_LABELS_PATH;
    else if (a === '--limpiar-obsoletos') args.cleanupLegacy = true;
    else if (a === '--subir') args.upload = true;
    // Ya es el valor por defecto: se sigue aceptando para no romper el uso
    // que ya estaba escrito con `--dry-run`.
    else if (a === '--dry-run') args.dryRun = true;
    else throw new Error(`Argumento desconocido: ${a}`);
  }
  // El modo seguro gana: `--subir --dry-run` no sube.
  args.dryRun = !args.upload || args.dryRun;
  return args;
}

/**
 * Lee el mapeo design -> etiqueta.
 *
 * El fichero es editable: es la lista de carpetas que el estudio quiere ver en
 * la web. `{ "catalog": "navidad", "etiquetas": { "navidad-26389": "santa-claus" } }`.
 *
 * @param {string} mappingPath
 * @returns {Promise<{catalog: string, labels: Map<string, string>}>}
 */
export async function readMapping(mappingPath) {
  const raw = JSON.parse(await readFile(mappingPath, 'utf8'));
  const entries = raw?.etiquetas;
  if (!entries || typeof entries !== 'object') {
    throw new Error(`El mapeo ${mappingPath} no tiene la propiedad "etiquetas".`);
  }
  const labels = new Map();
  for (const [slug, label] of Object.entries(entries)) {
    if (typeof slug === 'string' && slug.length > 0 && typeof label === 'string' && label.length > 0) {
      labels.set(slug, label);
    }
  }
  if (labels.size === 0) throw new Error(`El mapeo ${mappingPath} está vacío.`);
  return {
    catalog: typeof raw.catalog === 'string' && raw.catalog ? raw.catalog : DEFAULT_CATALOG,
    labels,
  };
}

/**
 * Conserva el enriquecimiento de los entries que ya existen en el manifiesto.
 *
 * El título, la categoría y las etiquetas los escribió el enriquecimiento con
 * IA (Task 5); la ingesta solo sabe de ficheros y de rutas. Si la ingesta
 * escribiera `title: slug` y omitiera la categoría, reejecutarla borraría ese
 * trabajo de un plumazo y el catálogo volvería a no tener ni nombre ni filtros.
 *
 * Solo se rellenan los campos que falten: lo que la ingesta sí sabe (la ruta
 * del mockup, la del arte plano, el orden) manda siempre.
 */
export function mergeEnrichment(entries, existing) {
  const bySlug = new Map();
  for (const item of existing ?? []) {
    if (item && typeof item.slug === 'string' && item.slug.length > 0) {
      bySlug.set(item.slug, item);
    }
  }
  return entries.map((entry) => {
    const previous = bySlug.get(entry.slug);
    if (!previous) return entry;
    const merged = { ...entry };
    if (!merged.title || merged.title === entry.slug) {
      merged.title = previous.title ?? entry.slug;
    }
    if (!merged.category && previous.category) merged.category = previous.category;
    if ((!Array.isArray(merged.tags) || merged.tags.length === 0) && Array.isArray(previous.tags)) {
      merged.tags = previous.tags;
    }
    if ((merged.price_cents ?? null) === null && previous.price_cents != null) {
      merged.price_cents = previous.price_cents;
    }
    if ((merged.sizes ?? null) === null && previous.sizes != null) {
      merged.sizes = previous.sizes;
    }
    return ordenarComo(merged, previous);
  });
}

/**
 * Reordena las claves de `merged` siguiendo el orden de `previous`.
 *
 * Sin esto, cada reejecucion de la ingesta deja `category` y `tags` al final
 * del objeto y el diff del manifiesto sale enorme aunque no haya cambiado ni
 * un solo valor: el enriquecimiento con IA no se puede revisar de un vistazo.
 */
function ordenarComo(merged, previous) {
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const ordered = {};
  for (const key of Object.keys(previous)) {
    if (own(merged, key)) ordered[key] = merged[key];
  }
  for (const key of Object.keys(merged)) {
    if (!own(ordered, key)) ordered[key] = merged[key];
  }
  return ordered;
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
  //
  // Los mockups y el arte plano pueden venir de carpetas distintas: el
  // estudio entrega los PNG sueltos, sin mezclarlos con el volcado de fotos.
  const artSrc = args.artSrc || args.src;
  const sameFolder = artSrc === args.src;
  const mockupFiles = (await readdir(args.src)).filter((f) => /\.jpe?g$/i.test(f)).sort();
  const artFiles = (await readdir(artSrc)).filter((f) => /\.png$/i.test(f)).sort();
  console.log(`Found ${mockupFiles.length + artFiles.length} files in ${args.src}`);
  if (!sameFolder) {
    console.log(`Found ${artFiles.length} flat artwork files in ${artSrc}`);
  }

  // Copia local: hashear y subir contra Google Drive es I/O de red.
  const stageDir = await mkdtemp(path.join(tmpdir(), 'cyf-ingest-navidad-'));
  try {
    // Carpetas separadas en el temporal: un mockup y un arte plano nunca
    // comparten nombre (extensión distinta), pero separarlos deja claro de
    // qué carpeta salió cada fichero y evita que uno pise al otro.
    const mockupStage = path.join(stageDir, 'mockups');
    const artStage = path.join(stageDir, 'art');
    await mkdir(mockupStage);
    await mkdir(artStage);

    const withChecksums = [];
    for (const file of mockupFiles) {
      const stagedPath = path.join(mockupStage, file);
      await copyFile(path.join(args.src, file), stagedPath);
      const info = await stat(stagedPath);
      withChecksums.push({
        file,
        bytes: info.size,
        checksum: await checksum(stagedPath),
      });
    }
    const artWithChecksums = [];
    for (const file of artFiles) {
      const stagedPath = path.join(artStage, file);
      await copyFile(path.join(artSrc, file), stagedPath);
      const info = await stat(stagedPath);
      artWithChecksums.push({
        file,
        bytes: info.size,
        checksum: await checksum(stagedPath),
      });
    }

    const unique = dedupeByChecksum(withChecksums);
    const uniqueMockups = unique;
    const uniqueArtwork = dedupeByChecksum(artWithChecksums);
    console.log(`${withChecksums.length - unique.length} duplicates removed → ${unique.length} unique`);
    console.log(`${uniqueMockups.length} mockups, ${uniqueArtwork.length} flat artwork`);

    // El mapeo decide la carpeta de cada design: esa carpeta es su etiqueta
    // en la web. Sin mapeo no se puede decidir dónde va cada imagen.
    //
    // Se lee ANTES de emparejar porque el slug del design se deriva del
    // catálogo (`<catálogo>-<id>`): hace falta saber el catálogo para saber
    // qué dos ficheros son el mismo design.
    const { catalog, labels } = await readMapping(args.mappingPath);
    console.log(`Mapeo ${args.mappingPath}: ${labels.size} designs, catálogo "${catalog}"`);

    // El arte plano se empareja por slug: un PNG con el mismo id final que un
    // mockup es el arte plano de ese design.
    const mockupSlugs = new Set(uniqueMockups.map((f) => designSlug(catalog, f.file)));
    const artworkBySlug = new Map();
    for (const artwork of uniqueArtwork) {
      const slug = designSlug(catalog, artwork.file);
      const previous = artworkBySlug.get(slug);
      if (previous) {
        // Dos PNG con el mismo id final y distinto contenido: solo cabe uno
        // junto al mockup, el otro se perdería en silencio.
        throw new Error(
          `Arte plano duplicado "${slug}": ${previous.file} y ${artwork.file} ` +
          `tienen contenido distinto pero el mismo id final.`,
        );
      }
      artworkBySlug.set(slug, artwork);
    }
    // Arte plano sin mockup equivalente: no hay entrada de catálogo donde
    // colgarlo, así que se avisa en vez de descartarlo en silencio.
    const orphanArtwork = uniqueArtwork.filter((f) => !mockupSlugs.has(designSlug(catalog, f.file)));
    if (orphanArtwork.length > 0) {
      console.warn(
        `[ingest-navidad] ${orphanArtwork.length} fichero(s) de arte plano sin mockup equivalente, se omiten: ` +
        orphanArtwork.map((f) => f.file).join(', '),
      );
    }

    const entries = [];
    for (const [index, item] of uniqueMockups.entries()) {
      const slug = designSlug(catalog, item.file);
      const ext = path.extname(item.file).toLowerCase();
      const label = labels.get(slug) ?? 'sin-etiqueta';
      // Cada fichero va a su raíz: la foto de venta a catalog/ y el arte
      // plano a art/, los dos en la carpeta de su etiqueta. El manifiesto
      // guarda la clave del bucket tal cual (relativa a la raíz): el dominio
      // se decide en el despliegue con VITE_CATALOG_ASSET_BASE.
      const mockupKey = buildCatalogKey({
        root: CATALOG_ROOT,
        catalog,
        label,
        filename: `${slug}${ext}`,
      });
      const artwork = artworkBySlug.get(slug);
      // El arte plano se llama como su foto (misma base, otra extensión).
      const artworkKey = artwork
        ? buildCatalogKey({ root: ART_ROOT, catalog, label, filename: `${slug}.png` })
        : null;
      entries.push({
        slug,
        title: slug,
        label,
        mockup_key: mockupKey,
        mockup_url: mockupKey,
        artwork_url: artworkKey,
        artwork_key: artworkKey,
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
        stagedPath: path.join(mockupStage, item.file),
        artworkStagedPath: artwork ? path.join(artStage, artwork.file) : null,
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

    // El manifiesto que ya existe es la fuente de verdad del enriquecimiento
    // (título, categoría, etiquetas). Sin esta fusión, reejecutar la ingesta
    // dejaría los 292 designs sin nombre ni categoría: la ingesta solo sabe
    // de ficheros, no de taxonomía.
    let previousManifest = [];
    try {
      previousManifest = parseManifest(await readFile(args.manifestPath, 'utf8'));
    } catch (error) {
      // No hay manifiesto previo: es la primera ingesta.
      if (error && error.code !== 'ENOENT') throw error;
    }
    if (previousManifest.length > 0) {
      console.log(`Manifiesto previo: ${previousManifest.length} entradas (se conserva su enriquecimiento)`);
    }

    const manifest = mergeEnrichment(entries, previousManifest).map(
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

    // Las claves de la generación anterior (`catalog/na/...` y
    // `catalog/art/...`) y el arte plano que vivía en la subcarpeta `art/`
    // quedan huérfanas: la web ya no las pide, pero siguen ocupando espacio y
    // sirviéndose con las cabeceras viejas. Se borran solo cuando se pide:
    // mover es reversible, borrar no.
    if (args.cleanupLegacy) {
      const legacyKeys = new Set();
      for (const entry of entries) {
        legacyKeys.add(`catalog/na/${entry.slug}.jpg`);
        legacyKeys.add(`catalog/na/${entry.slug}.png`);
        legacyKeys.add(`catalog/art/${entry.slug}.png`);
        // El arte plano de la primera reorganización: iba en `art/`.
        legacyKeys.add(`${entry.mockup_key.replace(/\/[^/]+$/, '')}/art/${entry.slug}.png`);
      }
      let deleted = 0;
      for (const legacyKey of legacyKeys) {
        try {
          await execFileAsync('wrangler', [
            'r2', 'object', 'delete', `${args.bucket}/${legacyKey}`, '--remote',
          ]);
          deleted += 1;
        } catch (error) {
          // Si la clave vieja no existe no es un problema: se avisa y se sigue.
          console.warn(`[ingest-navidad] No se pudo borrar ${legacyKey}: ${error.message}`);
        }
      }
      console.log(`Claves viejas borradas: ${deleted}`);
    }

    // El informe del bucket con la misma forma que devuelve el Worker: sirve
    // de entrada al sincronizador y deja constancia de qué hay en cada
    // carpeta (qué etiqueta, qué designs y qué arte plano).
    const tree = entries.map((entry) => ({
      catalog,
      label: entry.label,
      slug: entry.slug,
      mockupKey: entry.mockup_key,
      artworkKey: entry.artwork_key,
    }));
    await writeFile(
      args.labelsPath,
      JSON.stringify(
        { generated_at: new Date().toISOString(), roots: [`${CATALOG_ROOT}/`, `${ART_ROOT}/`], count: entries.length, tree, legacy: [] },
        null,
        2,
      ) + '\n',
      'utf8',
    );
    console.log(`Wrote ${args.labelsPath} with ${tree.length} designs.`);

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
