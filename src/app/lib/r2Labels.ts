/**
 * Etiquetas del catálogo leídas de R2.
 *
 * El estudio sube las imágenes a mano a `catalog/<catálogo>/<etiqueta>/` (las
 * fotos de venta) y a `art/<catálogo>/<etiqueta>/` (el arte plano), y el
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
import { bucketAsset } from './catalogAssets';
import type { CatalogItem } from './catalog';

/** Un design tal y como lo describe el bucket. */
export interface R2Design {
  /** Etiqueta: el nombre de la carpeta de la foto del design. */
  label: string;
  /** Clave de la foto de venta, relativa a la raíz del bucket (`catalog/…`). */
  mockupKey: string | null;
  /** Clave del arte plano, relativa a la raíz del bucket (`art/…`). */
  artworkKey: string | null;
}

/** Diseños por slug. */
export type R2DesignMap = Map<string, R2Design>;

/** Entrada del árbol que devuelve el Worker. */
interface R2TreeEntry {
  slug?: string;
  label?: string;
  mockupKey?: string | null;
  artworkKey?: string | null;
}

/**
 * Convierte la respuesta del Worker en un mapa slug -> design.
 *
 * Las claves del Worker son las del bucket, tal cual: no se les quita ni se
 * les pone nada.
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
      mockupKey: entry.mockupKey ?? null,
      artworkKey: entry.artworkKey ?? null,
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
 * Las claves del bucket se resuelven aquí: la web espera URLs absolutas, no
 * rutas relativas.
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
    mockupUrl: design.mockupKey ? bucketAsset(design.mockupKey) : item.mockupUrl,
    // Sin arte plano en el bucket, el design no tiene arte plano: el bucket
    // manda también en lo que falta.
    artworkUrl: design.artworkKey ? bucketAsset(design.artworkKey) : null,
  };
}

/**
 * Un design tal y como lo describe el bucket, con todo lo que hace falta para
 * construir su ficha: el catálogo, la etiqueta (el nombre de su carpeta), el
 * slug y las dos claves.
 *
 * `mockupKey` puede ser null: es el caso de un arte plano cuya foto de venta
 * no está en el bucket. Ese design no llega a la lista pública, pero sí tiene
 * que llegar aquí para que los avisos del Worker lo expliquen.
 */
export interface BucketDesign {
  /** Catálogo del design (`navidad`). */
  catalog: string;
  /** Etiqueta: el nombre de la carpeta donde vive la foto. */
  label: string;
  /** Slug del design (`navidad-26389`). */
  slug: string;
  /** Clave de la foto de venta, o null si el bucket no la tiene. */
  mockupKey: string | null;
  /** Clave del arte plano, o null si el bucket no lo tiene. */
  artworkKey: string | null;
}

/** Entrada del árbol del Worker, tal cual llega y sin validar. */
interface BucketTreeEntry {
  catalog?: unknown;
  label?: unknown;
  slug?: unknown;
  mockupKey?: unknown;
  artworkKey?: unknown;
}

/** Una cadena no vacía, o null. */
function textoOpcional(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * Convierte la respuesta del Worker en la lista de designs del bucket.
 *
 * Es la fuente de la lista pública del catálogo. Si la respuesta no trae un
 * `tree` que sea un array, no es un listado y se lanza: quien llame tiene que
 * tratarlo como un fallo, no como un catálogo vacío.
 *
 * @param payload Respuesta JSON del Worker.
 * @returns Los designs del bucket, en el orden del árbol.
 */
export function parseBucketListing(payload: unknown): BucketDesign[] {
  const body = payload as { tree?: unknown } | null;
  if (!body || !Array.isArray(body.tree)) {
    throw new Error('La respuesta del Worker no es un listado de R2.');
  }

  const designs: BucketDesign[] = [];
  for (const entry of body.tree as BucketTreeEntry[]) {
    if (!entry || typeof entry !== 'object') continue;
    const slug = textoOpcional(entry.slug);
    const label = textoOpcional(entry.label);
    if (!slug || !label) continue;
    designs.push({
      catalog: textoOpcional(entry.catalog) ?? '',
      label,
      slug,
      mockupKey: textoOpcional(entry.mockupKey),
      artworkKey: textoOpcional(entry.artworkKey),
    });
  }

  return designs;
}
