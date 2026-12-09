/**
 * Estructura de claves del catálogo en Cloudflare R2.
 *
 * La convención es la que el estudio va a usar al subir las imágenes a mano:
 *
 *   catalog/<catálogo>/<etiqueta>/<archivo>.jpg      mockup de venta
 *   catalog/<catálogo>/<etiqueta>/art/<archivo>.png   arte plano imprimible
 *
 * Ejemplo real: `catalog/navidad/santa-claus/navidad-26389.jpg` y
 * `catalog/navidad/santa-claus/art/navidad-26389.png`.
 *
 * El nombre del directorio de la etiqueta ES la etiqueta que ve el visitante
 * en la web: por eso el lector de R2 no necesita saber nada del negocio, solo
 * leer los nombres de los directorios.
 *
 * El mockup y el arte plano comparten el nombre base del archivo (`navidad-26389`),
 * que es el slug del design: así se emparejan sin ambigüedad y sin mirar el
 * contenido.
 *
 * Las claves viejas (`catalog/na/...` y `catalog/art/...`) NO siguen la
 * convención y el parser las ignora a propósito: son las que hay que mover.
 */

/** Prefijo de la clave dentro del bucket. */
export const CATALOG_PREFIX = 'catalog';

/** Subcarpeta del arte plano dentro de la carpeta de la etiqueta. */
export const ARTWORK_SUBDIR = 'art';

/**
 * Normaliza un nombre de etiqueta para usarlo como carpeta y como etiqueta
 * visible: minúsculas, sin acentos, sin signos, con guiones.
 *
 * 'Año Nuevo' → 'ano-nuevo'; 'Feliz Navidad!' → 'feliz-navidad'.
 *
 * @param {string} label
 * @returns {string}
 */
export function slugifyLabel(label) {
  return String(label ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Quita la extensión y deja el nombre base del archivo.
 *
 * @param {string} filename
 * @returns {string}
 */
export function baseName(filename) {
  return String(filename ?? '').replace(/\.[^.]+$/, '');
}

/**
 * Analiza una clave de R2 y devuelve su descomposición.
 *
 * @param {string} key Clave relativa dentro del bucket (sin el dominio).
 * @returns {{catalog: string, label: string, kind: 'mockup'|'artwork', slug: string, filename: string, key: string} | null}
 *   `null` si la clave no sigue la convención (o es de otra generación).
 */
export function parseCatalogKey(key) {
  const raw = String(key ?? '').replace(/^\/+/, '');
  const parts = raw.split('/').filter(Boolean);
  if (parts.length < 4) return null;
  if (parts[0] !== CATALOG_PREFIX) return null;

  // parts = ['catalog', <catálogo>, <etiqueta>, ...resto]
  const [, catalog, label, ...rest] = parts;
  const isArtwork = rest.length === 2 && rest[0] === ARTWORK_SUBDIR;
  if (!isArtwork && rest.length !== 1) return null;

  const filename = isArtwork ? rest[1] : rest[0];
  if (!filename) return null;

  return {
    catalog,
    label,
    kind: isArtwork ? 'artwork' : 'mockup',
    slug: baseName(filename),
    filename,
    key: raw,
  };
}

/**
 * Construye la clave de un asset a partir de sus partes.
 *
 * @param {{catalog: string, label: string, kind: 'mockup'|'artwork', filename: string}} parts
 * @returns {string}
 */
export function buildCatalogKey({ catalog, label, kind, filename }) {
  const base = `${CATALOG_PREFIX}/${catalog}/${label}`;
  return kind === 'artwork' ? `${base}/${ARTWORK_SUBDIR}/${filename}` : `${base}/${filename}`;
}

/**
 * Agrupa los objetos de un listado de R2 por etiqueta.
 *
 * El listado que devuelve el Worker (o la API S3) es una lista plana de
 * claves. Aquí se convierte en el árbol que consume la web:
 *
 *   [{ catalog, label, slug, mockupKey, artworkKey }]
 *
 * Un design sin arte plano sigue apareciendo: `artworkKey` es `null`.
 *
 * @param {{key: string}[]} objects Objetos del bucket (como los devuelve list()).
 * @returns {{catalog: string, label: string, slug: string, mockupKey: string, artworkKey: string | null}[]}
 */
export function groupListingByEtiqueta(objects) {
  /** @type {Map<string, {catalog: string, label: string, slug: string, mockupKey: string | null, artworkKey: string | null}>} */
  const bySlug = new Map();

  for (const object of objects ?? []) {
    const parsed = parseCatalogKey(object?.key);
    if (!parsed) continue;
    const id = `${parsed.catalog}/${parsed.label}/${parsed.slug}`;
    const entry = bySlug.get(id) ?? {
      catalog: parsed.catalog,
      label: parsed.label,
      slug: parsed.slug,
      mockupKey: null,
      artworkKey: null,
    };
    if (parsed.kind === 'artwork') entry.artworkKey = parsed.key;
    else entry.mockupKey = parsed.key;
    bySlug.set(id, entry);
  }

  return [...bySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}

/**
 * Cuenta las claves que NO siguen la convención nueva.
 *
 * Sirve para saber qué queda por mover: son las de las generaciones
 * anteriores (`catalog/na/...`, `catalog/art/...`).
 *
 * @param {{key: string}[]} objects
 * @returns {{key: string}[]}
 */
export function legacyKeys(objects) {
  return (objects ?? [])
    .map((object) => object?.key)
    .filter((key) => typeof key === 'string' && key.length > 0 && parseCatalogKey(key) === null);
}
