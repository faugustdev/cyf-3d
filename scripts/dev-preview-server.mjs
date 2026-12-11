#!/usr/bin/env node
/**
 * Servidor de previsualización local del catálogo.
 *
 * Sirve dos cosas a la vez, para poder ver la landing con datos reales sin
 * tocar la base de datos de producción:
 *
 *   1. Un PostgREST mínimo para las tablas del catálogo. `catalog_items` y
 *      `catalog_categories` responden con filas locales; el resto de tablas
 *      se reenvía a Supabase de verdad, con las mismas cabeceras, para que la
 *      página use los datos reales que sí existen (company_info, product_models,
 *      design_folders...). Lo que no existe en la base de datos todavía
 *      (`payment_methods`) responde una lista vacía, que es como se comporta
 *      la landing cuando el bloque de pagos no está disponible.
 *
 *   2. Los assets del catálogo en las MISMAS claves que usaría R2, con sus
 *      dos raíces: `/catalog/<catálogo>/<etiqueta>/<fichero>` (las fotos de
 *      venta) y `/art/<catálogo>/<etiqueta>/<fichero>` (el arte plano). Con
 *      `VITE_CATALOG_ASSET_BASE` apuntando aquí, la app resuelve las URLs
 *      exactamente igual que en producción (`bucketAsset()`), así que lo que
 *      se ve en local es lo que se verá con el bucket real.
 *
 * Es una herramienta de desarrollo: no escribe en la base de datos ni sube
 * nada a ningún sitio.
 *
 * Uso:
 *   node scripts/dev-preview-server.mjs \
 *     --assets "<carpeta con catalog/<catálogo>/<etiqueta>/*.jpg>" \
 *     [--port 4400] [--items 2] [--manifest catalog-items.navidad.json]
 *
 * Se combina con el dev server de Vite:
 *   VITE_SUPABASE_URL=http://localhost:4400 \
 *   VITE_CATALOG_ASSET_BASE=http://localhost:4400 \
 *   npm run dev
 */
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ART_ROOT,
  CATALOG_ROOT,
  groupListingByEtiqueta,
  legacyKeys,
} from './lib/catalog-layout.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));

const DEFAULT_PORT = 4400;
const DEFAULT_ITEMS = 2;
const DEFAULT_MANIFEST = 'catalog-items.navidad.json';

/** Las 12 ranuras de la taxonomía cerrada, en el orden de la migración. */
const TAXONOMIA = [
  { slug: 'regalos', name: 'Regalos', sort_order: 0 },
  { slug: 'santa', name: 'Santa Claus', sort_order: 1 },
  { slug: 'renos', name: 'Renos', sort_order: 2 },
  { slug: 'arbol', name: 'Árbol de Navidad', sort_order: 3 },
  { slug: 'nacimiento', name: 'Nacimiento', sort_order: 4 },
  { slug: 'angeles', name: 'Ángeles', sort_order: 5 },
  { slug: 'estrellas', name: 'Estrellas', sort_order: 6 },
  { slug: 'invierno', name: 'Invierno', sort_order: 7 },
  { slug: 'familia', name: 'Familia', sort_order: 8 },
  { slug: 'tipografia', name: 'Tipografía', sort_order: 9 },
  { slug: 'animales', name: 'Animales', sort_order: 10 },
  { slug: 'otros', name: 'Otros', sort_order: 11 },
];

const CATEGORY_BY_SLUG = new Map(TAXONOMIA.map((c) => [c.slug, c]));

/** UUID estable a partir de un slug (FNV-1a): los ids no se inventan al azar. */
function uuidFromSlug(slug) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < slug.length; i += 1) {
    hash ^= slug.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const hex = hash.toString(16).padStart(8, '0').repeat(4).slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4000-8000-${hex.slice(16, 28)}`;
}

function parseArgs(argv) {
  const args = {
    assets: '',
    port: DEFAULT_PORT,
    items: DEFAULT_ITEMS,
    manifest: path.join(REPO_ROOT, DEFAULT_MANIFEST),
    supabaseUrl: '',
    supabaseKey: '',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--assets') args.assets = argv[++i] ?? '';
    else if (a === '--port') args.port = Number(argv[++i] ?? DEFAULT_PORT);
    else if (a === '--items') args.items = Number(argv[++i] ?? DEFAULT_ITEMS);
    else if (a === '--manifest') args.manifest = argv[++i] ?? args.manifest;
    else if (a === '--supabase-url') args.supabaseUrl = argv[++i] ?? '';
    else if (a === '--supabase-key') args.supabaseKey = argv[++i] ?? '';
    else throw new Error(`Argumento desconocido: ${a}`);
  }
  return args;
}

/** Lee una variable de entorno del .env del repo (sin usar el shell). */
async function readEnvValue(key) {
  try {
    const raw = await readFile(path.join(REPO_ROOT, '.env'), 'utf8');
    for (const line of raw.split('\n')) {
      const match = line.match(new RegExp(`^${key}=(.*)$`));
      if (match) return match[1].trim().replace(/^["']|["']$/g, '');
    }
  } catch {
    // Sin .env: se sigue con lo que haya en el entorno.
  }
  return process.env[key] ?? '';
}

function sendJson(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    ...corsHeaders(),
    ...headers,
  });
  res.end(payload);
}

/**
 * Cabeceras de CORS.
 *
 * El dev server de Vite corre en otro puerto que este servidor, así que el
 * navegador los trata como orígenes distintos y bloquea la petición si el
 * servidor no responde al preflight. Es solo para el preview local: aquí no
 * hay nada que proteger.
 */
function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'apikey, authorization, content-type, prefer, accept-profile, content-profile, x-client-info, range, range-unit',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Location',
    'Access-Control-Max-Age': '86400',
  };
}

/**
 * Content-Range con el total: de ahí lee supabase-js el `count: 'exact'`.
 * `0-1/2` son dos filas de un total de dos.
 */
function contentRange(total) {
  if (total === 0) return '*/0';
  return `0-${total - 1}/${total}`;
}

/**
 * Las claves de todos los ficheros bajo una raíz de `<assets>`, relativas a
 * esa carpeta: son las mismas claves que tendrían en el bucket.
 *
 * @param {string} rootDir Carpeta de la raíz (por ejemplo `<assets>/catalog`).
 * @returns {Promise<string[]>} Vacío si la raíz todavía no existe.
 */
async function listKeys(rootDir) {
  try {
    const info = await stat(rootDir);
    if (!info.isDirectory()) throw new Error(`${rootDir} no es un directorio`);
  } catch (error) {
    // Que falte la raíz no es un error: puede que todavía no haya arte plano.
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const entries = await readdir(rootDir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path
        .relative(path.dirname(rootDir), path.join(entry.parentPath ?? entry.path, entry.name))
        .split(path.sep)
        .join('/'),
    );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.assets) {
    console.error('Missing --assets <folder>');
    process.exit(1);
  }
  if (!args.supabaseUrl) args.supabaseUrl = await readEnvValue('VITE_SUPABASE_URL');
  if (!args.supabaseKey) args.supabaseKey = await readEnvValue('VITE_SUPABASE_PUBLISHABLE_KEY');

  // Catálogo local: los primeros N designs del manifiesto que tengan foto de
  // venta en `<assets>`. Las carpetas se leen con el mismo parser que el
  // bucket, así que aquí vale cualquier distribución de etiquetas.
  const manifest = JSON.parse(await readFile(args.manifest, 'utf8'));
  // `listKeys` ya devuelve la clave relativa a `<assets>`, raíz incluida:
  // es la misma clave que tendría el fichero en el bucket.
  const bucketKeys = [
    ...(await listKeys(path.join(args.assets, CATALOG_ROOT))),
    ...(await listKeys(path.join(args.assets, ART_ROOT))),
  ];
  const objetos = bucketKeys.map((key) => ({ key }));
  const fueraDeConvencion = legacyKeys(objetos);
  if (fueraDeConvencion.length > 0) {
    console.warn(`Ficheros fuera de la convención (se ignoran): ${fueraDeConvencion.join(', ')}`);
  }
  const designs = new Map(groupListingByEtiqueta(objetos).map((entry) => [entry.slug, entry]));
  const items = manifest
    .filter((entry) => designs.get(entry.slug)?.mockupKey)
    .slice(0, args.items)
    .map((entry, index) => {
      const category = CATEGORY_BY_SLUG.get(entry.category) ?? null;
      const design = designs.get(entry.slug);
      return {
        id: uuidFromSlug(entry.slug),
        folder_id: uuidFromSlug('folder-navidad'),
        slug: entry.slug,
        title: entry.title,
        // Las claves del bucket, tal cual: `catalog/…` y `art/…`.
        artwork_url: design.artworkKey,
        mockup_url: design.mockupKey,
        label: design.label,
        product_id: null,
        design_id: null,
        price_cents: entry.price_cents ?? null,
        sizes: entry.sizes ?? null,
        sort_order: index,
        is_public: true,
        created_at: '2026-12-07T00:00:00Z',
        category_id: category ? uuidFromSlug(`cat-${category.slug}`) : null,
        tags: entry.tags ?? null,
        _category: category,
        _folder: { slug: 'navidad' },
      };
    });

  if (items.length === 0) {
    console.error(`No hay designs con foto de venta en ${path.join(args.assets, CATALOG_ROOT)}`);
    process.exit(1);
  }

  const categories = TAXONOMIA.map((category) => ({
    id: uuidFromSlug(`cat-${category.slug}`),
    slug: category.slug,
    name: category.name,
    sort_order: category.sort_order,
    is_active: true,
    created_at: '2026-12-07T00:00:00Z',
    _count: items.filter((i) => i._category?.slug === category.slug).length,
  }));

  console.log(`Catálogo local: ${items.length} designs`);
  for (const item of items) {
    console.log(`  ${item.slug}  "${item.title}"  [${item._category?.slug ?? 'sin categoría'}]`);
  }
  console.log(`Assets: ${args.assets}`);
  console.log(`Proxy a Supabase: ${args.supabaseUrl || '(sin proxy: solo el catálogo)'}`);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://localhost:${args.port}`);
    const params = url.searchParams;

    // Preflight: el navegador lo manda antes de cualquier GET con cabeceras
    // propias (apikey, authorization).
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders()).end();
      return;
    }

    // ── Assets del catálogo (mismas claves que R2) ─────────────────────────
    // Dos raíces, como en el bucket: catalog/ (fotos de venta) y art/ (arte).
    const root = [CATALOG_ROOT, ART_ROOT].find((raiz) => url.pathname.startsWith(`/${raiz}/`));
    if (root) {
      const rootDir = path.join(args.assets, root);
      const relative = decodeURIComponent(url.pathname.slice(root.length + 2));
      const target = path.join(rootDir, relative);
      // Sin escapar del directorio de la raíz.
      if (!target.startsWith(rootDir + path.sep)) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      try {
        const info = await stat(target);
        if (!info.isFile()) throw new Error('no es un fichero');
        res.writeHead(200, {
          'Content-Type': target.endsWith('.png') ? 'image/png' : 'image/jpeg',
          'Content-Length': info.size,
          'Cache-Control': 'public, max-age=3600',
        });
        res.end(await readFile(target));
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      }
      return;
    }

    // ── PostgREST ──────────────────────────────────────────────────────────
    if (!url.pathname.startsWith('/rest/v1/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }

    const table = url.pathname.slice('/rest/v1/'.length);
    const select = params.get('select') ?? '*';
    const limit = Number(params.get('limit') ?? '500');
    // PostgREST escribe los filtros como `column=eq.valor`: se quita el
    // operador para quedarse con el valor.
    const eqValue = (raw) => (raw ? raw.replace(/^eq\./, '') : null);
    const categoryFilter = eqValue(params.get('category.slug'));
    const categoryIdFilter = eqValue(params.get('category_id'));
    const isPublic = eqValue(params.get('is_public'));
    const wantsCategory = select.includes('category:catalog_categories');
    const wantsFolder = select.includes('folder:design_folders');

    if (table === 'catalog_items') {
      let rows = items;
      if (isPublic === 'false') rows = [];
      if (categoryFilter) rows = rows.filter((r) => r._category?.slug === categoryFilter);
      if (categoryIdFilter) rows = rows.filter((r) => r.category_id === categoryIdFilter);
      const total = rows.length;
      const page = rows.slice(0, limit).map((row) => {
        const out = { ...row };
        delete out._category;
        delete out._folder;
        if (wantsCategory) out.category = row._category ? { slug: row._category.slug, name: row._category.name } : null;
        if (wantsFolder) out.folder = row._folder;
        return out;
      });
      sendJson(res, 200, page, { 'Content-Range': contentRange(total) });
      return;
    }

    if (table === 'catalog_categories') {
      const rows = categories
        .filter((c) => params.get('is_active') !== 'eq.false')
        .map((c) => {
          const { _count, ...rest } = c;
          return rest;
        });
      sendJson(res, 200, rows, { 'Content-Range': contentRange(rows.length) });
      return;
    }

    // Tabla que aún no existe en la base de datos: lista vacía, no error.
    if (table === 'payment_methods') {
      sendJson(res, 200, [], { 'Content-Range': contentRange(0) });
      return;
    }

    // Todo lo demás se reenvía a Supabase de verdad.
    if (!args.supabaseUrl) {
      sendJson(res, 200, [], { 'Content-Range': contentRange(0) });
      return;
    }
    try {
      const target = `${args.supabaseUrl}/rest/v1/${table}?${params.toString()}`;
      const headers = { apikey: args.supabaseKey };
      const auth = req.headers.authorization;
      if (auth) headers.authorization = auth;
      const upstream = await fetch(target, { headers });
      const body = await upstream.text();
      res.writeHead(upstream.status, {
        'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
        'Content-Range': upstream.headers.get('content-range') ?? contentRange(0),
        ...corsHeaders(),
      });
      res.end(body);
    } catch (error) {
      sendJson(res, 502, { message: `proxy falló: ${error.message}` });
    }
  });

  server.listen(args.port, () => {
    console.log(`\nEscuchando en http://localhost:${args.port}`);
    console.log(`  VITE_SUPABASE_URL=http://localhost:${args.port}`);
    console.log(`  VITE_CATALOG_ASSET_BASE=http://localhost:${args.port}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
