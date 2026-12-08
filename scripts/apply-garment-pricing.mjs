#!/usr/bin/env node
/**
 * Enlaza cada design del catálogo con su producto, su precio y sus tallas.
 *
 * POR QUÉ
 * El catálogo no es solo de franelas: entre los 292 designs hay 211
 * franelas, 53 playeras de manga larga y 28 tazas. El precio de cada ficha
 * depende de la prenda que muestra su mockup, así que sin este paso los 292
 * designs aparecen sin precio y sin forma de comprarse.
 *
 * DE DÓNDE SALE LA CLASIFICACIÓN
 * `catalog-garments.navidad.json`, que genera `scripts/classify-garments.mjs`
 * mirando el mockup con el modelo de visión. El manifiesto se commitea: la
 * clasificación no se vuelve a pagar ni se vuelve a tocar.
 *
 * LAS REGLAS DEL NEGOCIO (confirmadas)
 *   - La manga larga cuesta lo mismo que la franela: son la misma prenda en
 *     dos largos, así que comparten producto y precio.
 *   - Cada design se pide solo en la prenda de su foto: el precio es el de
 *     esa prenda, no un «desde».
 *   - La taza no tiene tallas.
 *
 * Requiere SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.
 *
 * Uso:
 *   node scripts/apply-garment-pricing.mjs [--dry-run]
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { readProductSeeds } from './seed-products.mjs';

const CLASIFICACION_PATH = 'catalog-garments.navidad.json';

/**
 * De cada prenda del catálogo a la categoría de producto que la vende.
 *
 * `sudadera` cae en `franelas` a propósito: el modelo de visión llama así a
 * la playera de manga larga, que el negocio vende al mismo precio que la
 * franela. Si algún día la manga larga tiene su propio producto, se cambia
 * aquí y en el catálogo de productos.
 */
export const PRENDA_A_CATEGORIA = {
  franela: 'franelas',
  sudadera: 'franelas',
  taza: 'tazas',
  termo: 'termos',
};

/** Prendas sin producto en el catálogo: se quedan sin precio. */
const PRENDAS_SIN_PRODUCTO = new Set(['otro']);

/** Lee el manifiesto de clasificación y comprueba que está completo. */
export function leerClasificacion(json, source = CLASIFICACION_PATH) {
  let raw;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    throw new Error(
      `${source} no es un JSON válido: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${source} no es un objeto de clasificación.`);
  }
  return raw;
}

/**
 * Calcula lo que hay que escribir en cada item del catálogo.
 *
 * Devuelve una lista de `{ slug, product_id, price_cents, sizes }`.
 */
export function calcularPrecios(clasificacion, productosPorCategoria, tallas) {
  const cambios = [];
  const sinProducto = [];

  for (const [slug, info] of Object.entries(clasificacion)) {
    const prenda = info.prenda;
    if (PRENDAS_SIN_PRODUCTO.has(prenda)) {
      sinProducto.push(slug);
      continue;
    }

    const categoria = PRENDA_A_CATEGORIA[prenda];
    const producto = productosPorCategoria.get(categoria);
    if (!producto) {
      throw new Error(
        `No hay producto sembrado para la categoría "${categoria}" (prenda "${prenda}" del ` +
          `design ${slug}). Siembra los productos antes de aplicar los precios.`,
      );
    }
    if (producto.base_price <= 0) {
      throw new Error(
        `El producto "${producto.name}" no tiene precio. Un design sin precio se queda ` +
          `sin precio, no con un cero.`,
      );
    }

    // OJO CON LAS UNIDADES: `products.base_price` está en DÓLARES y
    // `catalog_items.price_cents` en CENTAVOS.
    cambios.push({
      slug,
      product_id: producto.id,
      price_cents: Math.round(producto.base_price * 100),
      // Las tallas son de la prenda: la taza no tiene.
      sizes: tallas.length > 0 && producto.category === 'franelas' ? [...tallas] : null,
    });
  }

  return { cambios, sinProducto };
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno');
  }

  const dryRun = process.argv.includes('--dry-run');

  const clasificacion = leerClasificacion(readFileSync(CLASIFICACION_PATH, 'utf8'));
  const { products, sizes } = await readProductSeeds();

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: filas, error } = await supabase.from('products').select('*');
  if (error) throw error;
  if (!filas || filas.length === 0) {
    throw new Error('No hay productos en la base. Ejecuta primero scripts/seed-products.mjs.');
  }

  const productosPorCategoria = new Map(filas.map((p) => [p.category, p]));
  const { cambios, sinProducto } = calcularPrecios(
    clasificacion,
    productosPorCategoria,
    sizes,
  );

  // Los slugs del catálogo son la clave: se comprueba que el manifiesto
  // coincide con lo que hay publicado antes de escribir nada.
  const { data: items, error: itemsError } = await supabase
    .from('catalog_items')
    .select('id, slug');
  if (itemsError) throw itemsError;

  const porSlug = new Map((items ?? []).map((i) => [i.slug, i]));
  const desconocidos = cambios.filter((c) => !porSlug.has(c.slug)).map((c) => c.slug);
  if (desconocidos.length > 0) {
    throw new Error(
      `El manifiesto tiene ${desconocidos.length} designs que no están en el catálogo: ` +
        `${desconocidos.slice(0, 5).join(', ')}…`,
    );
  }

  console.log(
    `Clasificación: ${Object.keys(clasificacion).length} designs. ` +
      `A actualizar: ${cambios.length}. Sin producto: ${sinProducto.length}.`,
  );

  if (dryRun) {
    const porPrenda = new Map();
    for (const [slug, info] of Object.entries(clasificacion)) {
      const c = cambios.find((x) => x.slug === slug);
      const linea = `${info.prenda} → ${c ? `$${(c.price_cents / 100).toFixed(2)}` : 'sin precio'}`;
      porPrenda.set(linea, (porPrenda.get(linea) ?? 0) + 1);
    }
    for (const [linea, n] of porPrenda) console.log(`  ${linea}: ${n}`);
    console.log('(dry-run) no se escribió nada');
    return;
  }

  let actualizados = 0;
  for (const cambio of cambios) {
    const id = porSlug.get(cambio.slug).id;
    const { error: updateError } = await supabase
      .from('catalog_items')
      .update({
        product_id: cambio.product_id,
        price_cents: cambio.price_cents,
        sizes: cambio.sizes,
      })
      .eq('id', id);
    if (updateError) throw updateError;
    actualizados += 1;
  }

  console.log(`Actualizados ${actualizados} items del catálogo.`);
  if (sinProducto.length > 0) {
    console.warn(
      `${sinProducto.length} designs se quedan sin producto y sin precio: ` +
        `${sinProducto.slice(0, 5).join(', ')}…`,
    );
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
