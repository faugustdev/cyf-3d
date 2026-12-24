/**
 * El listado del bucket de R2, tal y como lo sirve el Worker `cyf-r2-labels`.
 *
 * El Worker lista el bucket con su binding de R2 (el dominio público de R2 no
 * expone el listado) y devuelve el árbol por design: `catalog/<catálogo>/
 * <etiqueta>/` son las fotos de venta y `art/<catálogo>/<etiqueta>/` el arte
 * plano. La etiqueta que ve el visitante ES el nombre de la carpeta.
 *
 * Aquí solo se valida y se normaliza lo que llega. Unirlo con la base de datos
 * para construir la lista pública es trabajo de `bucketCatalog.ts`.
 */

/** Un design tal y como lo describe el bucket. */
export interface BucketDesign {
  /** Catálogo del design (`navidad`). */
  catalog: string;
  /** Etiqueta: el nombre de la carpeta donde vive la foto. */
  label: string;
  /** Slug del design (`navidad-26389`). */
  slug: string;
  /**
   * Clave de la foto de venta, o null si el bucket no la tiene.
   *
   * `null` es el caso de un arte plano cuya foto de venta no está en el
   * bucket: ese design no llega a la lista pública, pero sí tiene que llegar
   * aquí para que los avisos del Worker lo expliquen.
   */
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
