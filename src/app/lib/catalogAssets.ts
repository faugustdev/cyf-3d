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
 * El manifiesto guarda CLAVES RELATIVAS (`na/<slug>.jpg`), no URLs: el
 * dominio del bucket se decide en el despliegue, no se congela en los datos.
 */
const rawBase: string = import.meta.env.VITE_CATALOG_ASSET_BASE ?? '';

export const CATALOG_ASSET_BASE: string = rawBase.replace(/\/$/, '');

/** Indica si hay una base de assets del catálogo configurada. */
export function isCatalogConfigured(): boolean {
  return CATALOG_ASSET_BASE.length > 0;
}

/** Devuelve la URL absoluta de un asset del catálogo bajo /catalog/. */
export function catalogAsset(path: string): string {
  return `${CATALOG_ASSET_BASE}/catalog/${path}`;
}
