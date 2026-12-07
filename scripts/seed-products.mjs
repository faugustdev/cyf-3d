#!/usr/bin/env node
/**
 * Siembra `product_categories` y `products` con los datos del negocio.
 *
 * Los precios NO se inventan: se leen de `scripts/seed-data/products.json`.
 * Ese fichero se crea con los precios en 0 a propósito: es un estado
 * deliberadamente inválido que hace fallar este script, para que nadie
 * publique «$0,00» por descuido. El negocio rellena `base_price` (y las
 * tallas, si las tiene) y vuelve a ejecutar la siembra.
 *
 * `products.category` es TEXT, no una FK: guarda el slug de la categoría
 * (`franelas`, `tazas`, `termos`). Por eso las filas de `product_categories`
 * que falten se siembran antes que los productos.
 *
 * Requiere SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.
 * La service-role key salta las RLS, y eso es lo que hace posible la
 * escritura; nunca se lee de un fichero ni se imprime.
 *
 * Uso:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-products.mjs
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

export const PRODUCTS_DATA_PATH = 'scripts/seed-data/products.json';

/**
 * Categorías de producto. Se siembran las que falten; las que ya existen se
 * reutilizan tal cual (no se sobrescriben).
 */
export const PRODUCT_CATEGORY_SEEDS = [
  { name: 'Franelas', slug: 'franelas', icon: '', sort_order: 0 },
  { name: 'Tazas', slug: 'tazas', icon: '', sort_order: 1 },
  { name: 'Termos', slug: 'termos', icon: '', sort_order: 2 },
];

/** Solo la franela tiene configurador 3D: taza y termo no son personalizables. */
const CUSTOMIZABLE_CATEGORY_SLUG = 'franelas';

/**
 * Valida y normaliza el fichero de datos del negocio.
 *
 * Falla (throw) si falta un precio: es preferible no sembrar antes que
 * publicar «$0,00». La lista de tallas puede ir vacía (la UI entonces no
 * muestra selector de talla).
 */
export function parseProductSeeds(json, source = PRODUCTS_DATA_PATH) {
  let raw;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    throw new Error(
      `${source} no es un JSON válido: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.products) || raw.products.length === 0) {
    throw new Error(`${source} no contiene la lista "products" del negocio.`);
  }

  const products = raw.products.map((product, index) => {
    const name = typeof product?.name === 'string' ? product.name.trim() : '';
    if (!name) {
      throw new Error(`${source}: el producto ${index + 1} no tiene "name".`);
    }

    const category = typeof product?.category === 'string' ? product.category.trim() : '';
    if (!category) {
      throw new Error(
        `${source}: el producto "${name}" no tiene "category" (el slug de su categoría).`,
      );
    }

    const basePrice = Number(product?.base_price);
    if (!Number.isFinite(basePrice) || basePrice <= 0) {
      throw new Error(
        `El producto "${name}" tiene base_price ${JSON.stringify(product?.base_price ?? null)}. ` +
          `Faltan los precios del negocio: rellena base_price en ${source} antes de sembrar.`,
      );
    }

    const minOrderQty = Number(product?.min_order_qty);
    const leadTimeDays = Number(product?.lead_time_days);

    return {
      name,
      category,
      base_price: basePrice,
      description: typeof product?.description === 'string' ? product.description.trim() : '',
      print_techniques: Array.isArray(product?.print_techniques) ? product.print_techniques : [],
      tags: Array.isArray(product?.tags) ? product.tags : [],
      min_order_qty: Number.isFinite(minOrderQty) && minOrderQty > 0 ? minOrderQty : 1,
      lead_time_days: Number.isFinite(leadTimeDays) ? leadTimeDays : null,
    };
  });

  const sizes = Array.isArray(raw.sizes)
    ? raw.sizes.filter((size) => typeof size === 'string' && size.trim() !== '')
    : [];

  return { products, sizes };
}

/**
 * Lee el fichero de datos del negocio. Falla si no existe: no se siembra a
 * ciegas ni se publica un catálogo sin los precios que el negocio fijó.
 */
export async function readProductSeeds(filePath = PRODUCTS_DATA_PATH) {
  let json;
  try {
    json = await readFile(filePath, 'utf8');
  } catch (error) {
    const code = error && typeof error === 'object' ? error.code : undefined;
    if (code === 'ENOENT') {
      throw new Error(
        `No se encuentra el fichero de datos ${filePath}. Faltan los precios del negocio: ` +
          `créalo con los precios reales antes de sembrar.`,
      );
    }
    throw new Error(
      `No se pudo leer ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return parseProductSeeds(json, filePath);
}

/** Convierte un producto del fichero de datos en la fila de `products`. */
export function toProductRow(product) {
  return {
    name: product.name,
    // OJO: `products.base_price` está en DÓLARES (spec §5.1.4). Los centavos
    // son solo de `catalog_items.price_cents`.
    base_price: product.base_price,
    // TEXT, no FK: el slug de la categoría de `product_categories`.
    category: product.category,
    description: product.description || null,
    image_url: null,
    // Solo la franela es personalizable en 3D (spec §5.1.2).
    is_customizable: product.category === CUSTOMIZABLE_CATEGORY_SLUG,
    // Nadie lee `products.model_3d_url`: el modelo 3D vive en
    // `product_models.model_url`.
    model_3d_url: null,
    availability: 'available',
    min_order_qty: product.min_order_qty,
    lead_time_days: product.lead_time_days,
    print_techniques: product.print_techniques,
    tags: product.tags,
  };
}

/** Siembra las categorías de producto que falten y reutiliza las que ya están. */
async function seedProductCategories(supabase) {
  const slugs = PRODUCT_CATEGORY_SEEDS.map((category) => category.slug);
  const { data: existing, error: existingError } = await supabase
    .from('product_categories')
    .select('slug')
    .in('slug', slugs);
  if (existingError) throw existingError;

  const existingSlugs = new Set((existing ?? []).map((row) => row.slug));
  const missing = PRODUCT_CATEGORY_SEEDS.filter((category) => !existingSlugs.has(category.slug));

  if (missing.length === 0) {
    console.log(`product_categories: las ${slugs.length} categorías ya existen.`);
    return;
  }

  const { error } = await supabase.from('product_categories').insert(missing);
  if (error) throw error;
  console.log(
    `product_categories: sembradas ${missing.length} (${missing.map((c) => c.slug).join(', ')}).`,
  );
}

/**
 * Siembra los productos. `products` no tiene `slug` ni unicidad en `name`,
 * así que no hay upsert posible: se busca por nombre y se actualiza, o se
 * inserta.
 */
async function seedProducts(supabase, products) {
  for (const product of products) {
    const row = toProductRow(product);

    const { data: existing, error: lookupError } = await supabase
      .from('products')
      .select('id')
      .eq('name', row.name)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (existing) {
      const { error } = await supabase.from('products').update(row).eq('id', existing.id);
      if (error) throw error;
      console.log(`products: actualizada "${row.name}".`);
      continue;
    }

    const { error } = await supabase.from('products').insert(row);
    if (error) throw error;
    console.log(`products: insertada "${row.name}".`);
  }
}

/**
 * Aplica la lista de tallas del negocio a los items de catálogo de la
 * franela. Sin tallas (`sizes` vacío) la columna queda en NULL: la UI no
 * muestra un selector vacío.
 */
async function applySizes(supabase, products, sizes) {
  const franela = products.find((product) => product.category === CUSTOMIZABLE_CATEGORY_SLUG);
  if (!franela) return;

  const { data: productRow, error: lookupError } = await supabase
    .from('products')
    .select('id')
    .eq('name', franela.name)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!productRow) return;

  const value = sizes.length > 0 ? sizes : null;
  const { data: updated, error: updateError } = await supabase
    .from('catalog_items')
    .update({ sizes: value })
    .eq('product_id', productRow.id)
    .select('id');
  if (updateError) throw updateError;

  const count = updated?.length ?? 0;
  if (count === 0) {
    console.warn(
      `Tallas: ningún item de catálogo está enlazado al producto "${franela.name}" ` +
        `(product_id). Las tallas no se aplicaron.`,
    );
    return;
  }
  console.log(
    `Tallas: ${count} items de catálogo actualizados ` +
      `(${sizes.length > 0 ? sizes.join(', ') : 'sin tallas → NULL'}).`,
  );
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }

  // Los datos se validan ANTES de tocar la base: si faltan los precios, no
  // se siembra nada (ni una categoría, ni un producto).
  const { products, sizes } = await readProductSeeds();

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  await seedProductCategories(supabase);
  await seedProducts(supabase, products);
  await applySizes(supabase, products, sizes);

  console.log(`Seeded ${products.length} products.`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
