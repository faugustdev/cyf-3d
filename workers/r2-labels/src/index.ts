/**
 * Worker que lee la estructura del catálogo en R2 y la devuelve como JSON.
 *
 * Es el "script en Cloudflare" que pedía el proyecto: el listado del bucket
 * (que el dominio público de R2 no permite) sale de aquí, con un binding de
 * R2, sin credenciales en el navegador y sin que nadie escriba las etiquetas a
 * mano.
 *
 *   GET /   → { count, tree, warnings, legacy }
 *
 * Lista las dos raíces del bucket: `catalog/<catálogo>/<etiqueta>/` (las
 * fotos de venta) y `art/<catálogo>/<etiqueta>/` (el arte plano). `tree` es el
 * árbol por design: [{ catalog, label, slug, mockupKey, artworkKey }]. La
 * etiqueta es el nombre de la carpeta donde vive la foto del design, así que
 * el estudio reordena las carpetas del panel y la web lo ve al instante.
 * `warnings` son avisos de lo que no cuadra (un arte sin foto, dos fotos del
 * mismo design...) y `legacy` las claves que NO siguen la convención y hay
 * que mover (las de generaciones anteriores).
 *
 * El Worker es de solo lectura: no escribe nada en el bucket ni en la base de
 * datos. Quien aplica el árbol a `catalog_items` es `scripts/sync-catalog-labels.mjs`,
 * que sí tiene la clave de servicio de Supabase (esa clave no sale de la
 * máquina del estudio). La web también puede leer este JSON directamente
 * (`VITE_R2_LABELS_URL`), sin pasar por la base de datos.
 *
 * Despliegue (necesita un token de Cloudflare con permiso para crear Workers
 * en la cuenta y `Zone > Workers Routes > Write` en `cyfcustom.site`; el token
 * de la cuenta solo tiene R2 y no puede desplegar):
 *   wrangler deploy --config workers/r2-labels/wrangler.toml
 * Queda en `https://catalogo.cyfcustom.site`.
 */
import {
  groupListingByEtiqueta,
  legacyKeys,
  listingWarnings,
} from '../../../scripts/lib/catalog-layout.mjs';

interface Env {
  /** Bucket del catálogo: `cyf-catalog`. */
  CATALOG: R2Bucket;
}

/**
 * Caché del borde, tal y como la expone el runtime de Cloudflare.
 *
 * Se declara aquí porque este fichero no entra en el `tsconfig` del proyecto
 * (que solo mira `src/`): sin la declaración, `caches` no existiría para quien
 * lo lea. En Node —que es donde corren los tests— no hay `caches`, y el Worker
 * tiene que funcionar igual sin ella.
 */
declare const caches:
  | {
      default: {
        match(request: Request): Promise<Response | undefined>;
        put(request: Request, response: Response): Promise<void>;
      };
    }
  | undefined;

/** Segundos que el borde guarda el listado del bucket. */
const CACHE_TTL_SECONDS = 60;

/**
 * Cabecera de la respuesta que se guarda en el borde.
 *
 * Un cambio en el bucket tarda hasta este tiempo en verse, y a cambio cada
 * visitante no paga un listado completo de R2.
 */
const CACHE_CONTROL = `public, max-age=${CACHE_TTL_SECONDS}`;

/** Objetos por página del listado de R2. */
const LIST_PAGE = 1000;

/** Las dos raíces del bucket: las fotos de venta y el arte plano. */
const ROOTS = ['catalog/', 'art/'];

/**
 * Lista todas las claves de un prefijo, página a página.
 *
 * @param bucket Bucket de R2.
 * @param prefix Prefijo de las claves.
 * @returns Las claves del prefijo.
 */
async function listAll(bucket: R2Bucket, prefix: string): Promise<R2Object[]> {
  const objects: R2Object[] = [];
  let cursor: string | undefined;

  do {
    const page = await bucket.list({ prefix, cursor, limit: LIST_PAGE });
    objects.push(...page.objects);
    cursor = page.truncated ? page.nextCursor : undefined;
  } while (cursor);

  return objects;
}

/**
 * Lista el bucket entero: las dos raíces del catálogo.
 *
 * @param bucket Bucket de R2.
 * @returns Todos los objetos del catálogo.
 */
async function listAllRoots(bucket: R2Bucket): Promise<R2Object[]> {
  const objects: R2Object[] = [];
  for (const prefix of ROOTS) {
    objects.push(...(await listAll(bucket, prefix)));
  }
  return objects;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // El listado no cambia entre peticiones seguidas y es el mismo para todo el
    // mundo: se guarda en el borde y se devuelve sin tocar el bucket.
    //
    // Solo se cachea un GET: `cache.put` rechaza cualquier otro método, y este
    // Worker también responde a HEAD. Y la caché solo funciona si el Worker
    // está en un dominio propio o una ruta: en `*.workers.dev` las operaciones
    // de la Cache API no tienen efecto (el listado se calcula cada vez, que es
    // correcto pero no ahorra nada).
    const cacheable = request.method === 'GET';
    const cache = cacheable && typeof caches !== 'undefined' ? caches.default : undefined;
    const cached = cache ? await cache.match(request) : undefined;
    if (cached) return cached;

    const objects = await listAllRoots(env.CATALOG);

    const body = {
      count: objects.length,
      tree: groupListingByEtiqueta(objects),
      warnings: listingWarnings(objects),
      legacy: legacyKeys(objects),
    };

    const response = new Response(JSON.stringify(body, null, 2), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        // Los datos son públicos (los assets del bucket lo son): se puede leer
        // desde la web en Vercel o desde cualquier otra página.
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, HEAD',
        'cache-control': CACHE_CONTROL,
      },
    });

    if (cache) {
      try {
        // Se guarda una copia: el cuerpo de una Response solo se puede leer una vez.
        await cache.put(request, response.clone());
      } catch (error) {
        // Guardar en caché nunca puede tumbar una respuesta válida.
        console.error('[cyf-r2-labels] no se pudo guardar el listado en caché', error);
      }
    }

    return response;
  },
};
