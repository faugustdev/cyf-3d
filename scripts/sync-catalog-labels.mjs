#!/usr/bin/env node
/**
 * Sincroniza el catálogo con la estructura de carpetas de R2.
 *
 * Las etiquetas de la web son los nombres de las carpetas del bucket:
 *
 *   catalog/<catálogo>/<etiqueta>/<archivo>.jpg   mockup de venta
 *   catalog/<catálogo>/<etiqueta>/<archivo>.png   arte plano imprimible
 *
 * El mockup y el arte plano van en la misma carpeta: el estudio sube los dos
 * ficheros del design a la carpeta de su etiqueta y ya está.
 *
 * Este script lee el listado del bucket y actualiza `catalog_items` con la
 * etiqueta de cada diseño y con sus rutas. Nadie escribe las etiquetas a
 * mano: se leen de los nombres de los directorios.
 *
 * De dónde sale el listado:
 *   --url <url>      respuesta del Worker `cyf-r2-labels` (o de cualquier
 *                    endpoint que devuelva el mismo JSON)
 *   --from-r2       listado directo con la API S3 de R2 (necesita
 *                    R2_ACCESS_KEY_ID y R2_SECRET_ACCESS_KEY en el entorno)
 *   --listing <f>   un JSON guardado en disco (para probar sin red)
 *
 * Uso:
 *   node scripts/sync-catalog-labels.mjs --url https://cyf-r2-labels.<sub>.workers.dev
 *   node scripts/sync-catalog-labels.mjs --from-r2 --dry-run
 *
 * Requiere SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createHmac, createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { groupListingByEtiqueta, legacyKeys } from './lib/catalog-layout.mjs';

const CATALOG_PREFIX = 'catalog';
const DEFAULT_REPORT_PATH = 'catalog-labels.navidad.json';

/**
 * Quita el prefijo `catalog/` de una clave: la base de datos guarda la ruta
 * RELATIVA a ese prefijo (el dominio lo pone `catalogAsset()`).
 *
 * @param {string} key
 * @returns {string}
 */
export function toRelativeKey(key) {
  const prefix = `${CATALOG_PREFIX}/`;
  return key.startsWith(prefix) ? key.slice(prefix.length) : key;
}

/**
 * Normaliza la respuesta del Worker (o de un guardado en disco) al listado
 * plano de claves.
 *
 * Acepta tres formas: el JSON del Worker ({ tree, legacy }), un array de
 * objetos con `key`, o un array de cadenas.
 *
 * @param {unknown} payload
 * @returns {{key: string}[]}
 */
export function normalizeListing(payload) {
  if (Array.isArray(payload)) {
    // Tres formas en un array: claves sueltas, objetos con `key` (el listado
    // del bucket) y entradas del manifiesto (con `mockup_url`/`artwork_url`).
    // Una entrada del manifiesto aporta dos claves: la del mockup y la del
    // arte plano, que van en carpetas distintas.
    return payload.flatMap((item) => {
      if (typeof item === 'string') return [{ key: item }];
      if (item?.mockup_url) {
        return [
          { key: `${CATALOG_PREFIX}/${item.mockup_url}` },
          ...(item.artwork_url ? [{ key: `${CATALOG_PREFIX}/${item.artwork_url}` }] : []),
        ];
      }
      return [{ key: String(item?.key ?? '') }];
    });
  }
  if (payload && typeof payload === 'object') {
    const body = payload;
    const tree = Array.isArray(body.tree) ? body.tree : [];
    const keys = [];
    for (const entry of tree) {
      if (entry?.mockupKey) keys.push({ key: entry.mockupKey });
      if (entry?.artworkKey) keys.push({ key: entry.artworkKey });
    }
    const legacy = Array.isArray(body.legacy) ? body.legacy : [];
    for (const key of legacy) keys.push({ key: String(key) });
    return keys;
  }
  throw new Error('El listado no tiene un formato reconocible.');
}

/**
 * Firma una petición S3 (SigV4). R2 usa la región "auto".
 *
 * @param {string} method
 * @param {string} url
 * @param {Record<string,string>} headers
 * @param {string} payload
 * @param {{accessKeyId: string, secretAccessKey: string, region: string}} creds
 * @returns {Record<string,string>} Cabeceras con la firma.
 */
export function signS3(method, url, headers, payload, creds) {
  const target = new URL(url);
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const signedHeaders = Object.keys(headers).map((h) => h.toLowerCase()).sort();
  const canonicalHeaders = signedHeaders.map((h) => `${h}:${headers[h]}`).join('\n') + '\n';
  const canonicalRequest = [
    method,
    target.pathname,
    target.searchParams.toString(),
    canonicalHeaders,
    ';'.join(signedHeaders),
    createHash('sha256').update(payload).digest('hex'),
  ].join('\n');

  const scope = `${dateStamp}/${creds.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    createHash('sha256').update(canonicalRequest).digest('hex'),
  ].join('\n');

  const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
  const kDate = hmac(`AWS4${creds.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, creds.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return {
    ...headers,
    authorization:
      `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, ` +
      `SignedHeaders=${';'.join(signedHeaders)}, Signature=${signature}`,
  };
}

/**
 * Lista las claves de un bucket con la API S3 de R2.
 *
 * @param {{bucket: string, prefix: string, accessKeyId: string, secretAccessKey: string, accountId: string}} options
 * @returns {Promise<{key: string}[]>}
 */
export async function listWithS3({ bucket, prefix, accessKeyId, secretAccessKey, accountId }) {
  const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
  const objects = [];
  let continuationToken;

  do {
    const params = new URLSearchParams({ 'list-type': '2', prefix, 'max-keys': '1000' });
    if (continuationToken) params.set('continuation-token', continuationToken);
    const url = `${endpoint}/${bucket}?${params.toString()}`;
    const headers = signS3(
      'GET',
      url,
      { host: new URL(url).host, 'x-amz-content-sha256': createHash('sha256').update('').digest('hex') },
      '',
      { accessKeyId, secretAccessKey, region: 'auto' },
    );
    const response = await fetch(url, { headers });
    if (!response.ok) {
      throw new Error(`La API S3 de R2 respondió ${response.status}: ${await response.text()}`);
    }
    const xml = await response.text();
    for (const match of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) objects.push({ key: match[1] });
    continuationToken = /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1];
  } while (continuationToken);

  return objects;
}

function parseArgs(argv) {
  const args = { url: '', listing: '', fromR2: false, dryRun: false, reportPath: DEFAULT_REPORT_PATH };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--url') args.url = argv[++i] ?? '';
    else if (a === '--listing') args.listing = argv[++i] ?? '';
    else if (a === '--from-r2') args.fromR2 = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--report') args.reportPath = argv[++i] ?? DEFAULT_REPORT_PATH;
    else throw new Error(`Argumento desconocido: ${a}`);
  }
  if (!args.url && !args.listing && !args.fromR2) {
    throw new Error('Falta de dónde sacar el listado: --url, --listing o --from-r2.');
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  let payload;
  if (args.listing) {
    payload = JSON.parse(await readFile(args.listing, 'utf8'));
  } else if (args.url) {
    const response = await fetch(args.url);
    if (!response.ok) throw new Error(`El endpoint respondió ${response.status}: ${await response.text()}`);
    payload = await response.json();
  } else {
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const bucket = process.env.R2_BUCKET ?? 'cyf-catalog';
    if (!accessKeyId || !secretAccessKey) {
      throw new Error(
        'Faltan R2_ACCESS_KEY_ID y R2_SECRET_ACCESS_KEY (secrets de R2, en el gestor).',
      );
    }
    payload = await listWithS3({ bucket, prefix: `${CATALOG_PREFIX}/`, accessKeyId, secretAccessKey, accountId });
  }

  const objects = normalizeListing(payload);
  const tree = groupListingByEtiqueta(objects);
  const legacy = legacyKeys(objects);

  console.log(`Claves leídas: ${objects.length}`);
  console.log(`Designs con carpeta nueva: ${tree.length}`);
  console.log(`Etiquetas: ${[...new Set(tree.map((e) => e.label))].sort().join(', ') || '(ninguna)'}`);
  if (legacy.length > 0) {
    console.log(`Claves fuera de la convención (hay que mover): ${legacy.length}`);
  }

  // El informe tiene la MISMA forma que la respuesta del Worker: así el
  // fichero sirve de entrada para el próximo `--listing`, y se puede comparar
  // con lo que devuelve el bucket sin formatos.
  const report = {
    generated_at: new Date().toISOString(),
    prefix: `${CATALOG_PREFIX}/`,
    count: objects.length,
    tree: tree.map((entry) => ({
      catalog: entry.catalog,
      label: entry.label,
      slug: entry.slug,
      mockupKey: entry.mockupKey,
      artworkKey: entry.artworkKey,
    })),
    legacy,
  };
  await writeFile(args.reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`Escrito ${args.reportPath}`);

  if (args.dryRun) {
    console.log('Dry run: no se toca la base de datos.');
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // El slug del design es el nombre base del archivo, así que el emparejamiento
  // es directo: no hay que adivinar a qué design pertenece cada imagen.
  let updated = 0;
  const missing = [];
  const unknown = [];
  for (const entry of tree) {
    const { data, error } = await supabase
      .from('catalog_items')
      .update({
        label: entry.label,
        mockup_url: entry.mockupKey ? toRelativeKey(entry.mockupKey) : undefined,
        // Sin arte plano en el bucket, el design no tiene arte plano: la base
        // de datos refleja el bucket, no al revés.
        artwork_url: entry.artworkKey ? toRelativeKey(entry.artworkKey) : null,
      })
      .eq('slug', entry.slug)
      .select('slug');
    if (error) throw error;
    if (!data || data.length === 0) {
      // El bucket tiene una imagen que la base de datos no conoce: se avisa,
      // no se inventa una fila. Puede ser un design nuevo sin sembrar.
      unknown.push(entry.slug);
      continue;
    }
    if (!entry.mockupKey) missing.push(entry.slug);
    else updated += 1;
  }

  console.log(`Designs actualizados: ${updated}`);
  if (missing.length > 0) {
    console.log(`Sin mockup en el bucket (solo arte plano): ${missing.join(', ')}`);
  }
  if (unknown.length > 0) {
    console.log(`En el bucket pero no en la base de datos: ${unknown.join(', ')}`);
  }

  // Diseños en la base de datos que no tienen carpeta en el bucket: se avisa,
  // no se borran. Puede ser que el estudio aún no los haya subido.
  const { data: rows, error: rowsError } = await supabase
    .from('catalog_items')
    .select('slug')
    .is('label', null);
  if (rowsError) throw rowsError;
  if (rows && rows.length > 0) {
    console.log(`Sin etiqueta (aún no están en el bucket): ${rows.length}`);
  }
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
