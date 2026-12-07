import { formatMoney } from './money';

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
 * Etiqueta de precio de una card. `null` cuando el diseño no tiene precio.
 *
 * OJO CON LAS UNIDADES: `catalog_items.price_cents` está en CENTAVOS
 * (`2000` son $20,00), mientras que `products.base_price` está en DÓLARES.
 * Aquí se divide entre 100 antes de formatear.
 *
 * `formatMoney` formatea en es-VE, donde el dólar se escribe «USD 20,00»;
 * la card usa el símbolo corto: «Desde $20,00».
 */
export function catalogPriceLabel(priceCents: number | null): string | null {
  if (priceCents === null || !Number.isFinite(priceCents) || priceCents <= 0) return null;
  const amount = formatMoney(priceCents / 100, 'USD').replace(/^USD\s*/, '$');
  return `Desde ${amount}`;
}
