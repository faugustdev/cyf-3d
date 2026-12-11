/**
 * Estructura de claves del catálogo en Cloudflare R2.
 *
 * El bucket tiene dos raíces, con la MISMA carpeta de etiqueta en las dos:
 *
 *   catalog/<catálogo>/<etiqueta>/<fichero>   foto de venta (el mockup)
 *   art/<catálogo>/<etiqueta>/<fichero>       arte plano imprimible
 *
 * Ejemplo real: `catalog/navidad/santa-claus/navidad-26389.jpg` (la foto de
 * venta) y `art/navidad/santa-claus/navidad-26389.png` (el arte plano).
 *
 * Lo importante:
 *
 * - **La carpeta es la etiqueta.** El nombre del directorio ES la etiqueta que
 *   ve el visitante en la web, y es el mismo en las dos raíces: por eso la
 *   carpeta del arte se llama igual que la de las fotos.
 * - **La raíz dice el tipo de fichero, no la extensión.** Lo que está en
 *   `catalog/` es una foto de venta; lo que está en `art/` es arte plano. Una
 *   foto de venta puede ser un PNG sin que nada se rompa.
 * - **El emparejamiento es por design, no por nombre exacto.** El estudio no
 *   tiene un slug estable y nombra los ficheros como puede: `photo_…_26389.jpg`
 *   y `26389.png` son el mismo design porque acaban en el mismo id.
 *
 * El estudio sube todo a mano (nadie escribe en el bucket por código) y el
 * sistema solo lee. Las claves que no siguen la convención —las de las
 * generaciones anteriores (`catalog/na/…`, `catalog/art/…`), el arte en una
 * subcarpeta `art/` dentro de la etiqueta, los ficheros ocultos de macOS y lo
 * que no es una imagen— las ignora el parser a propósito: `legacyKeys()` las
 * devuelve para que se sepa qué queda por mover (o por borrar a mano).
 *
 * Este fichero es el único sitio que conoce la convención: lo usan la ingesta,
 * el sincronizador y el Worker `cyf-r2-labels`.
 */

/** Raíz del bucket con las fotos de venta (los mockups). */
export const CATALOG_ROOT = 'catalog';

/** Raíz del bucket con el arte plano imprimible. */
export const ART_ROOT = 'art';

/**
 * Extensiones de foto de venta.
 *
 * La raíz es la que dice el tipo de fichero; esto solo sirve para elegir
 * cuando en `catalog/` hay dos ficheros del mismo design.
 */
const PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.webp', '.avif']);

/**
 * Extensiones que un navegador puede mostrar.
 *
 * No deciden el tipo de fichero (eso lo hace la raíz): solo descartan lo que
 * desde luego no es una imagen —un PSD subido por error, un fichero sin
 * extensión—, que pasa a `legacy` para que se vea que sobra.
 */
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif']);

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
 * Quita la extensión y deja el nombre base del fichero.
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
 * Id del design a partir del nombre del fichero.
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
 * catálogo que el directorio donde vive el design. Si el nombre no acaba en
 * número, se usa el nombre normalizado.
 *
 * @param {string} catalog Nombre del catálogo (`navidad`).
 * @param {string} filename Nombre del fichero (foto de venta o arte plano).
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
 * Solo la forma canónica: `<raíz>/<catálogo>/<etiqueta>/<fichero>`.
 *
 * @param {string} key Clave relativa dentro del bucket (sin el dominio).
 * @returns {{root: string, catalog: string, label: string, kind: 'mockup'|'artwork', slug: string, filename: string, key: string} | null}
 *   `null` si la clave no sigue la convención (o es de otra generación).
 */
export function parseCatalogKey(key) {
  const raw = String(key ?? '').replace(/^\/+/, '');
  const parts = raw.split('/').filter(Boolean);
  if (parts.length !== 4) return null;

  const [root, catalog, label, filename] = parts;
  if (root !== CATALOG_ROOT && root !== ART_ROOT) return null;

  // Los ocultos de macOS (`.DS_Store`, el doble `._foto.jpg` de una subida) y
  // lo que no es una imagen se quedan fuera: no son designs. `legacyKeys()` los
  // devuelve para que se vea qué sobra en el bucket.
  if (filename.startsWith('.') || !IMAGE_EXTENSIONS.has(extensionOf(filename))) {
    return null;
  }

  // La raíz dice el tipo de fichero: la extensión no importa.
  return {
    root,
    catalog,
    label,
    kind: root === ART_ROOT ? 'artwork' : 'mockup',
    slug: designSlug(catalog, filename),
    filename,
    key: raw,
  };
}

/**
 * Construye la clave de un asset a partir de sus partes.
 *
 * @param {{root: string, catalog: string, label: string, filename: string}} parts
 * @returns {string}
 */
export function buildCatalogKey({ root, catalog, label, filename }) {
  if (root !== CATALOG_ROOT && root !== ART_ROOT) {
    throw new Error(`Raíz desconocida "${root}": debe ser "${CATALOG_ROOT}" o "${ART_ROOT}".`);
  }
  return `${root}/${catalog}/${label}/${filename}`;
}

/**
 * Elige la foto de venta cuando en `catalog/` hay dos ficheros del mismo
 * design.
 *
 * Gana la foto (jpg/jpeg/webp/avif): es el caso del arte plano que quedó
 * subido en la raíz de las fotos, que no debe desplazar a la JPG. Si las dos
 * son fotos (o ninguna), gana la primera en orden alfabético, para que el
 * resultado no dependa del orden del listado.
 *
 * @param {string | null} actual
 * @param {string} candidato
 * @returns {string}
 */
function elegirFotoDeVenta(actual, candidato) {
  if (!actual) return candidato;
  const actualEsFoto = PHOTO_EXTENSIONS.has(extensionOf(actual));
  const candidatoEsFoto = PHOTO_EXTENSIONS.has(extensionOf(candidato));
  if (actualEsFoto !== candidatoEsFoto) return actualEsFoto ? actual : candidato;
  return actual < candidato ? actual : candidato;
}

/**
 * Agrupa los objetos de un listado de R2 por design.
 *
 * El listado que devuelve el Worker (o la API S3) es una lista plana de
 * claves. Aquí se convierte en el árbol que consume la web:
 *
 *   [{ catalog, label, slug, mockupKey, artworkKey }]
 *
 * La foto y el arte se emparejan por design (`<catálogo>/<slug>`), cruzando
 * las dos raíces. **La etiqueta manda la foto**: es la que se ve en la card.
 * Un design sin arte plano sigue apareciendo, con `artworkKey: null`.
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
    const id = `${parsed.catalog}/${parsed.slug}`;
    const entry = bySlug.get(id) ?? {
      catalog: parsed.catalog,
      label: parsed.label,
      slug: parsed.slug,
      mockupKey: null,
      artworkKey: null,
    };
    if (parsed.kind === 'artwork') {
      entry.artworkKey = parsed.key;
    } else {
      entry.mockupKey = elegirFotoDeVenta(entry.mockupKey, parsed.key);
      entry.label = parseCatalogKey(entry.mockupKey).label;
    }
    bySlug.set(id, entry);
  }

  return [...bySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}

/**
 * Lo que no cuadra en el bucket.
 *
 * Son avisos, no errores: la web funciona igual. Los imprime el
 * sincronizador para que el estudio vea qué corregir al subir.
 *
 *   - `arte-sin-foto`:      un arte plano cuyo design no tiene foto de venta.
 *   - `doble-foto`:         dos ficheros del mismo design en la raíz de las fotos.
 *   - `nombre-distinto`:    el arte y su foto se llaman distinto (emparejan por id).
 *   - `etiqueta-distinta`:  el arte está en otra carpeta de etiqueta que su foto.
 *
 * @param {{key: string}[]} objects
 * @returns {{code: 'arte-sin-foto'|'doble-foto'|'nombre-distinto'|'etiqueta-distinta', key: string, slug: string}[]}
 */
export function listingWarnings(objects) {
  const avisos = [];
  const parsedObjects = (objects ?? []).map((object) => parseCatalogKey(object?.key)).filter(Boolean);

  // Una sola foto de venta por design: se cuentan antes de agrupar.
  const fotosPorDesign = new Map();
  for (const parsed of parsedObjects) {
    if (parsed.kind !== 'mockup') continue;
    const id = `${parsed.catalog}/${parsed.slug}`;
    fotosPorDesign.set(id, [...(fotosPorDesign.get(id) ?? []), parsed]);
  }
  for (const fotos of fotosPorDesign.values()) {
    if (fotos.length < 2) continue;
    for (const foto of fotos) {
      avisos.push({ code: 'doble-foto', key: foto.key, slug: foto.slug });
    }
  }

  for (const entry of groupListingByEtiqueta(objects ?? [])) {
    if (entry.artworkKey && !entry.mockupKey) {
      avisos.push({ code: 'arte-sin-foto', key: entry.artworkKey, slug: entry.slug });
      continue;
    }
    if (!entry.artworkKey) continue;
    const foto = parseCatalogKey(entry.mockupKey);
    const arte = parseCatalogKey(entry.artworkKey);
    if (foto.label !== arte.label) {
      avisos.push({ code: 'etiqueta-distinta', key: entry.artworkKey, slug: entry.slug });
    }
    // Se compara el nombre del fichero, sin la raíz: la foto y el arte viven
    // en raíces distintas, así que las claves completas siempre son distintas.
    if (baseName(foto.filename) !== baseName(arte.filename)) {
      avisos.push({ code: 'nombre-distinto', key: entry.artworkKey, slug: entry.slug });
    }
  }

  return avisos;
}

/**
 * Cuenta las claves que NO siguen la convención.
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
