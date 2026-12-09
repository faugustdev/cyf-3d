/**
 * Etiquetas del catálogo leídas de R2.
 *
 * El estudio sube las imágenes a mano a `catalog/<catálogo>/<etiqueta>/`, y el
 * NOMBRE DE LA CARPETA es la etiqueta que ve el visitante. El bucket no se
 * puede listar desde el navegador (el dominio público de R2 no expone el
 * listado), así que el Worker `cyf-r2-labels` lo lee con un binding y lo
 * devuelve en JSON.
 *
 * La web usa ese JSON como fuente de la etiqueta y de las rutas de cada
 * design, con la base de datos como respaldo: si el Worker no está
 * configurado o no responde, el catálogo sigue funcionando con lo que hay en
 * `catalog_items.label`.
 */
import type { CatalogItem } from './catalog';

/** Prefijo de las claves dentro del bucket. */
const CATALOG_PREFIX = 'catalog';

/** Un design tal y como lo describe el bucket. */
export interface R2Design {
  /** Etiqueta: el nombre de la carpeta del design. */
  label: string;
  /** Ruta del mockup relativa a `catalog/`. */
  mockupUrl: string | null;
  /** Ruta del arte plano relativa a `catalog/`. */
  artworkUrl: string | null;
}

/** Diseño por slug. */
export type R2DesignMap = Map<string, R2Design>;

/** Entrada del árbol que devuelve el Worker. */
interface R2TreeEntry {
  slug?: string;
  label?: string;
  mockupKey?: string | null;
  artworkKey?: string | null;
}

/**
 * Quita el prefijo `catalog/` de una clave del bucket.
 *
 * La base de datos y `catalogAsset()` guardan la ruta RELATIVA a `catalog/`.
 *
 * @param key Clave completa dentro del bucket.
 * @returns La ruta relativa.
 */
export function toRelativeKey(key: string): string {
  const prefix = `${CATALOG_PREFIX}/`;
  return key.startsWith(prefix) ? key.slice(prefix.length) : key;
}

/**
 * Convierte la respuesta del Worker en un mapa slug -> design.
 *
 * @param payload Respuesta JSON del Worker.
 * @returns Los designs del bucket, indexados por slug.
 */
export function parseR2Listing(payload: unknown): R2DesignMap {
  const map: R2DesignMap = new Map();
  const body = payload as { tree?: R2TreeEntry[] } | null;
  const tree = Array.isArray(body?.tree) ? body.tree : [];
  for (const entry of tree) {
    if (!entry || typeof entry.slug !== 'string' || entry.slug.length === 0) continue;
    if (typeof entry.label !== 'string' || entry.label.length === 0) continue;
    map.set(entry.slug, {
      label: entry.label,
      mockupUrl: entry.mockupKey ? toRelativeKey(entry.mockupKey) : null,
      artworkUrl: entry.artworkKey ? toRelativeKey(entry.artworkKey) : null,
    });
  }
  return map;
}

/**
 * Aplica el listado de R2 sobre un item del catálogo.
 *
 * Lo que viene del bucket manda: la etiqueta es el nombre de la carpeta y las
 * rutas son las claves reales. Si el design no aparece en el bucket, el item
 * se queda como estaba (el respaldo de la base de datos).
 *
 * @param item Design tal y como viene de la base de datos.
 * @param designs Listado de R2, o null si no se pudo leer.
 * @returns El design con la etiqueta y las rutas de R2.
 */
export function applyR2Design(item: CatalogItem, designs: R2DesignMap | null): CatalogItem {
  if (!designs) return item;
  const design = designs.get(item.slug);
  if (!design) return item;
  return {
    ...item,
    label: design.label,
    mockupUrl: design.mockupUrl ?? item.mockupUrl,
    // Sin arte plano en el bucket, el design no tiene arte plano: el bucket
    // manda también en lo que falta.
    artworkUrl: design.artworkUrl,
  };
}
