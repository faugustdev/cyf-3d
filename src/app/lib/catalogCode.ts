/**
 * Código corto visible de un diseño del catálogo.
 *
 * El slug ya es único y estable (`navidad-26389`), así que el código se
 * deriva de él en vez de almacenarse: así no puede desincronizarse del slug.
 *
 * El código es `NA-<id>`: la coleta de Navidad conserva el id numérico de
 * Telegram al final del slug (`navidad-26389` -> `NA-26389`). Un slug sin id
 * numérico no tiene código propio y devuelve solo el prefijo (`NA`), nunca
 * un código inventado a partir de palabras.
 */
export function catalogCode(slug: string): string {
  const id = slug.split('-').pop() ?? '';
  return /^\d+$/.test(id) ? `NA-${id}` : 'NA';
}

/**
 * Precio de un diseño en dólares. `null` cuando el diseño no tiene precio.
 *
 * OJO CON LAS UNIDADES: `catalog_items.price_cents` está en CENTAVOS
 * (`1200` son $12,00), mientras que `products.base_price` está en DÓLARES.
 * Aquí se divide entre 100.
 *
 * `null` y no cero: un diseño sin precio no vale «$0,00», y la web lo
 * diferencia de uno que sí lo tiene.
 */
export function catalogPriceUsd(priceCents: number | null): number | null {
  if (priceCents === null || !Number.isFinite(priceCents) || priceCents <= 0) return null;
  return priceCents / 100;
}

/**
 * Etiqueta legible de un diseño.
 *
 * La etiqueta es el nombre de la carpeta del design en R2, y el nombre de una
 * carpeta no es un texto para el visitante: `santa-claus` se muestra como
 * «Santa Claus». La conversion es reversible solo por accidente (los guiones
 * son el separador), pero la web guarda el valor crudo en la base de datos y
 * solo lo presenta.
 *
 * @param label Etiqueta tal y como viene de la base de datos.
 * @returns La etiqueta para el visitante, o cadena vacía si no hay.
 */
export function humanizeLabel(label: string | null | undefined): string {
  if (!label) return '';
  return label
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
