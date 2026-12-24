import { bucketAsset } from './catalogAssets';
import { humanizeLabel } from './catalogCode';
import type { CatalogItem } from './catalog';
import type { BucketDesign } from './r2Labels';

/**
 * La lista pública del catálogo.
 *
 * El bucket decide qué designs existen; `catalog_items` solo los enriquece con
 * lo comercial (título, precio, tallas, categoría). Las reglas:
 *
 *   - Un design sin foto de venta en el bucket no se enseña: un arte plano sin
 *     foto no es una card.
 *   - Un design con fichero y con fila se ve con los datos de la fila, pero la
 *     etiqueta y las rutas son las del bucket.
 *   - Un design con fichero y sin fila se ve con un título derivado y sin
 *     precio: la ficha dirá «Consultar precio».
 *   - Una fila sin fichero no se enseña.
 *
 * Nada de esto escribe: ni en el bucket ni en la base de datos.
 */

/** Un design del bucket que tiene foto de venta: los únicos que llegan a la web. */
export type BucketDesignConFoto = BucketDesign & { mockupKey: string };

/** ¿Tiene foto de venta en el bucket? */
function tieneFoto(entry: BucketDesign): entry is BucketDesignConFoto {
  return entry.mockupKey !== null;
}

/**
 * Título de un design que no tiene fila en la base de datos: «Grinch 10».
 *
 * El nombre del fichero no sirve como título (`10.png`), así que se usa la
 * etiqueta legible y el id que sale del slug. Un slug que no acaba en número
 * no inventa id: se queda solo con la etiqueta.
 *
 * @param entry Design del bucket.
 * @returns El título derivado.
 */
export function derivedTitle(entry: BucketDesign): string {
  const base = humanizeLabel(entry.label);
  if (!base) return entry.slug;
  const id = entry.slug.split('-').pop() ?? '';
  return /^\d+$/.test(id) ? `${base} ${id}` : base;
}

/**
 * Convierte un design del bucket en el ítem que consume la web.
 *
 * @param entry Design del bucket, con foto garantizada por el tipo.
 * @param row Fila de `catalog_items` con ese slug, o null si no existe.
 * @returns El ítem, con las rutas del bucket ya resueltas a URL absoluta.
 */
export function bucketDesignToItem(
  entry: BucketDesignConFoto,
  row: CatalogItem | null,
): CatalogItem {
  const mockupUrl = bucketAsset(entry.mockupKey);
  // Sin arte plano en el bucket, el design no tiene arte plano: manda el
  // bucket también en lo que falta.
  const artworkUrl = entry.artworkKey ? bucketAsset(entry.artworkKey) : null;

  if (row) {
    return { ...row, label: entry.label, mockupUrl, artworkUrl };
  }

  return {
    // Sin fila no hay id de base de datos: se deriva del slug, que es único.
    id: `r2:${entry.slug}`,
    slug: entry.slug,
    title: derivedTitle(entry),
    artworkUrl,
    mockupUrl,
    productId: null,
    designId: null,
    priceCents: null,
    sizes: null,
    // Sin fila no hay orden de negocio: va al final de la lista.
    sortOrder: Number.MAX_SAFE_INTEGER,
    label: entry.label,
    categorySlug: undefined,
    categoryName: undefined,
  };
}

/**
 * Enriquece un design del bucket con la fila que devuelve `readRow`.
 *
 * La fila solo enriquece: si la lectura falla (base de datos caída), el design
 * se devuelve con lo que dice el bucket —título derivado y sin precio— en vez
 * de desaparecer de la página que lo estaba mostrando.
 *
 * @param entry Design del bucket, con foto garantizada por el tipo.
 * @param readRow Lectura de la fila de ese design.
 * @returns El ítem, enriquecido si la fila se pudo leer.
 */
export async function enrichBucketDesign(
  entry: BucketDesignConFoto,
  readRow: () => Promise<CatalogItem | null>,
): Promise<CatalogItem> {
  let row: CatalogItem | null = null;
  try {
    row = await readRow();
  } catch (error) {
    console.error(`[catálogo] no se pudo leer la fila de ${entry.slug}`, error);
  }
  return bucketDesignToItem(entry, row);
}

/**
 * Busca en el árbol el design con foto de ese slug.
 *
 * @param tree Árbol del bucket, o null si no se pudo leer.
 * @param slug Slug del design.
 * @returns La entrada con foto, o null si no está o no tiene foto.
 */
export function findBucketDesign(
  tree: BucketDesign[] | null,
  slug: string,
): BucketDesignConFoto | null {
  if (!tree) return null;
  const entry = tree.find((candidate) => candidate.slug === slug);
  return entry && tieneFoto(entry) ? entry : null;
}

/**
 * Construye la lista pública: los designs del bucket, enriquecidos con las
 * filas que casen por slug.
 *
 * El orden es el del negocio para los que tienen fila (`sort_order`, y el slug
 * como desempate) y, detrás, los que solo existen en el bucket, por slug.
 *
 * @param tree Árbol del bucket.
 * @param rows Filas públicas de `catalog_items`.
 * @returns Los ítems que la web puede pintar.
 */
export function mergeBucketCatalog(
  tree: BucketDesign[],
  rows: CatalogItem[],
): CatalogItem[] {
  const rowsBySlug = new Map(rows.map((row) => [row.slug, row]));
  const conFila: CatalogItem[] = [];
  const sinFila: CatalogItem[] = [];

  for (const entry of tree) {
    if (!tieneFoto(entry)) continue;
    const row = rowsBySlug.get(entry.slug) ?? null;
    const item = bucketDesignToItem(entry, row);
    (row ? conFila : sinFila).push(item);
  }

  conFila.sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
  sinFila.sort((a, b) => a.slug.localeCompare(b.slug));

  return [...conFila, ...sinFila];
}
