/**
 * Estructura de claves del catálogo en Cloudflare R2.
 *
 * La convención es la que el estudio usa al subir las imágenes a mano:
 *
 *   catalog/<catálogo>/<etiqueta>/<archivo>     mockup de venta (.jpg)
 *   catalog/<catálogo>/<etiqueta>/<archivo>     arte plano imprimible (.png)
 *
 * Ejemplo real: `catalog/navidad/santa-claus/navidad-26389.jpg` (la foto de
 * venta) y `catalog/navidad/santa-claus/navidad-26429.png` (el arte plano).
 *
 * Lo importante: **el mockup y el arte plano van en la MISMA carpeta**, uno
 * junto al otro. El estudio sube los dos ficheros del design a la carpeta de su
 * etiqueta y ya está: no hay que crear subcarpetas ni saber cuántas hay. El
 * nombre del directorio ES la etiqueta que ve el visitante, y la extensión
 * del archivo dice si es foto de venta (.jpg) o arte plano (.png).
 *
 * El mockup y el arte comparten el design, no el nombre: los empareja el id
 * final del archivo (`photo_2026-10-05_06-33-34_26389.jpg` y `26389.png` son
 * el mismo design). Por eso el slug se deriva del id y no del nombre base.
 *
 * La subcarpeta `art/` (que usó la primera generación) se sigue entendiendo,
 * pero ya no es la forma canónica: si un design tiene el arte en las dos
 * sitios, gana el que está plano.
 *
 * Las claves viejas (`catalog/na/...` y `catalog/art/...`) NO siguen la
 * convención y el parser las ignora a propósito: son las que hay que mover.
 */

/** Prefijo de la clave dentro del bucket. */
export const CATALOG_PREFIX = 'catalog';

/**
 * Subcarpeta del arte plano dentro de la carpeta de la etiqueta.
 *
 * Ya no se usa: el arte va plano, junto al mockup. Se conserva para
 * entender (y tolerar) lo que ya está subido.
 */
export const ARTWORK_SUBDIR = 'art';

/** Extensiones del mockup de venta. */
const MOCKUP_EXTENSIONS = new Set(['.jpg', '.jpeg', '.webp', '.avif']);

/** Extensiones del arte plano (PNG con transparencia). */
const ARTWORK_EXTENSIONS = new Set(['.png']);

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
 * Extensión en minúsculas, con punto. '' si el nombre no la tiene.
 *
 * @param {string} filename
 * @returns {string}
 */
export function extensionOf(filename) {
  const match = String(filename ?? '').match(/\.[a-z0-9]+$/i);
  return match ? match[0].toLowerCase() : '';
}

/**
 * Id del design a partir del nombre del archivo.
 *
 * El estudio nombra los mockups `photo_2026-10-05_06-33-34_26389.jpg` y el
 * arte plano `26389.png`: los dos acaban en el mismo número, que es el id
 * del design. Por eso se emparejan por id y no por nombre base.
 *
 * @param {string} filename
 * @returns {string | null} El id, o null si el nombre no acaba en un número.
 */
export function designIdFromFilename(filename) {
  const base = baseName(filename).replace(/\s\(\d+\)$/, '');
  const match = base.match(/(?:^|[_-])(\d+)$/);
  return match ? match[1] : null;
}

/**
 * Slug del design: `<catálogo>-<id>`.
 *
 * Es el identificador que usa `catalog_items.slug`, así que sale del mismo
 * catálogo que el directorio donde vive el design.
 *
 * @param {string} catalog Nombre del catálogo (`navidad`).
 * @param {string} filename Nombre del archivo (mockup o arte plano).
 * @returns {string}
 */
export function designSlug(catalog, filename) {
  const id = designIdFromFilename(filename);
  if (id) return `${catalog}-${id}`;
  const name = slugifyLabel(baseName(filename));
  return `${catalog}-${name || 'sin-id'}`;
}

/**
 * Analiza una clave de R2 y devuelve su descomposición.
 *
 * @param {string} key Clave relativa dentro del bucket (sin el dominio).
 * @returns {{catalog: string, label: string, kind: 'mockup'|'artwork', slug: string, filename: string, key: string, inSubfolder: boolean} | null}
 *   `null` si la clave no sigue la convención (o es de otra generación).
 */
export function parseCatalogKey(key) {
  const raw = String(key ?? '').replace(/^\/+/, '');
  const parts = raw.split('/').filter(Boolean);
  if (parts.length < 3) return null;
  if (parts[0] !== CATALOG_PREFIX) return null;

  // parts = ['catalog', <catálogo>, <etiqueta>, ...resto]
  const [, catalog, label, ...rest] = parts;

  // Forma canónica: el archivo va plano en la carpeta de la etiqueta.
  // Forma heredada: el arte plano iba en una subcarpeta `art/`.
  let filename;
  let inSubfolder = false;
  if (rest.length === 1) {
    filename = rest[0];
  } else if (rest.length === 2 && rest[0] === ARTWORK_SUBDIR) {
    filename = rest[1];
    inSubfolder = true;
  } else {
    return null;
  }
  if (!filename) return null;

  // La extensión dice qué es: la foto de venta es .jpg, el arte plano .png.
  const ext = extensionOf(filename);
  let kind;
  if (ARTWORK_EXTENSIONS.has(ext)) kind = 'artwork';
  else if (MOCKUP_EXTENSIONS.has(ext)) kind = 'mockup';
  else return null;

  return {
    catalog,
    label,
    kind,
    slug: designSlug(catalog, filename),
    filename,
    key: raw,
    inSubfolder,
  };
}

/**
 * Construye la clave de un asset a partir de sus partes.
 *
 * El arte plano va plano, junto al mockup: una sola carpeta por etiqueta.
 *
 * @param {{catalog: string, label: string, kind: 'mockup'|'artwork', filename: string}} parts
 * @returns {string}
 */
export function buildCatalogKey({ catalog, label, kind, filename }) {
  void kind;
  return `${CATALOG_PREFIX}/${catalog}/${label}/${filename}`;
}

/**
 * Agrupa los objetos de un listado de R2 por design.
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
    if (parsed.kind === 'artwork') {
      // Si el arte está en los dos sitios, gana el plano (el canónico).
      if (!entry.artworkKey || !parsed.inSubfolder) entry.artworkKey = parsed.key;
    } else {
      entry.mockupKey = parsed.key;
    }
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
