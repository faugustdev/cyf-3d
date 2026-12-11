/**
 * Base URL de los assets del catálogo (mockups de Navidad) alojados en R2.
 *
 * A diferencia de los assets de campaña (public/campaign/), el catálogo NO
 * tiene fallback al bundle: los 292 mockups que se suben a R2 pesan 59,0 MB
 * (61.842.402 bytes; mediana 196 KB, máximo 390 KB) y la carpeta de origen,
 * con 350 ficheros de los que 58 son duplicados, suma 69,8 MB
 * (73.211.007 bytes). Meterlos en el bundle los copiaría a cada build de
 * Vercel. El precedente del repo es explícito — public/ está reservado a
 * assets pequeños y public/modelos/* está en .gitignore precisamente porque
 * un symlink ahí rompió el build de Vercel (commit 8aef136).
 *
 * Si VITE_CATALOG_ASSET_BASE no está definido, isCatalogConfigured()
 * devuelve false y el catálogo muestra un estado vacío explicativo en lugar
 * de imágenes rotas.
 *
 * El manifiesto y la base de datos guardan CLAVES del bucket relativas a su
 * raíz (`catalog/…` las fotos de venta, `art/…` el arte plano), no URLs: el
 * dominio del bucket se decide en el despliegue, no se congela en los datos.
 */

/**
 * Versión del conjunto de assets. Vacía = sin parámetro de versión.
 *
 * No es decoración: Cloudflare cachea en el edge los objetos de R2 tal y como
 * los devolvió R2 la PRIMERA vez, cabeceras incluidas. Si la política CORS
 * del bucket se crea o cambia después de que un asset entre en caché, esa
 * copia sigue sirviendo las cabeceras viejas — sin `Access-Control-Allow-Origin`.
 * El lienzo de Fabric y las texturas 3D cargan con `crossOrigin='anonymous'`,
 * así que el navegador rechaza esas imágenes y el lienzo se queda en blanco.
 *
 * Cambiar la versión cambia la URL y, con ella, la entrada de caché: es la
 * forma de purgar sin depender del panel de Cloudflare (el token de la
 * cuenta solo tiene permisos de R2, no de zona, así que no puede llamar a
 * la API de purge). Subir un asset corregido bajo la misma clave exige
 * subir también la versión; con los assets inmutables, una versión por
 * despliegue basta.
 */
const rawVersion: string = import.meta.env.VITE_CATALOG_ASSET_VERSION ?? '';

const rawBase: string = import.meta.env.VITE_CATALOG_ASSET_BASE ?? '';

export const CATALOG_ASSET_BASE: string = rawBase.replace(/\/$/, '');

/** Versión normalizada del conjunto de assets ('' si no hay). */
export const CATALOG_ASSET_VERSION: string = rawVersion.trim();

/** Indica si hay una base de assets del catálogo configurada. */
export function isCatalogConfigured(): boolean {
  return CATALOG_ASSET_BASE.length > 0;
}

/**
 * Raíces del bucket que reconoce el resolutor: las fotos de venta y el arte
 * plano.
 *
 * Una clave que no empieza por ninguna de las dos es de antes, cuando las
 * rutas eran relativas a `catalog/`: se le antepone esa raíz. Así, hasta que
 * la base de datos se resincronice, ninguna imagen se queda sin servir.
 */
const BUCKET_ROOTS = ['catalog/', 'art/'];

/**
 * Devuelve la URL absoluta de una clave del bucket.
 *
 * Es el único sitio que compone una URL de asset: la capa de datos y el
 * listado de R2 pasan por aquí, así que la web siempre recibe URLs absolutas.
 *
 * @param key Clave del bucket, relativa a su raíz.
 * @returns La URL absoluta, con la versión de assets si está configurada.
 */
export function bucketAsset(key: string): string {
  const clean = key.replace(/^\/+/, '');
  const path = BUCKET_ROOTS.some((root) => clean.startsWith(root)) ? clean : `catalog/${clean}`;
  const url = `${CATALOG_ASSET_BASE}/${path}`;
  if (!CATALOG_ASSET_VERSION) return url;
  return `${url}?v=${encodeURIComponent(CATALOG_ASSET_VERSION)}`;
}
