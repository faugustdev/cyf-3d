#!/usr/bin/env node
/**
 * Siembra la tabla catalog_items a partir del manifiesto de ingesta.
 *
 * Requiere SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.
 * La service-role key salta las RLS, y eso es lo que hace posible la
 * escritura; nunca se lee de un fichero ni se commitea.
 *
 * Uso:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-catalog.mjs
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const MANIFEST_PATH = 'catalog-items.navidad.json';

/**
 * Convierte una entrada del manifiesto en la fila de `catalog_items`.
 *
 * Los campos comerciales (producto, precio y tallas) SOLO se incluyen si el
 * manifiesto los trae. El manifiesto es la fuente de verdad del DISEÑO
 * (nombre, mockup, arte plano, categoría, etiquetas); el precio y la talla
 * los aplica `scripts/apply-garment-pricing.mjs` a partir de la clasificación
 * de prendas. Si el manifiesto los trae en `null` —que es lo normal— no se
 * incluyen en la fila: en un upsert, una columna ausente no se toca, y así
 * reejecutar la siembra no borra los precios ya aplicados.
 *
 * La etiqueta (`label`) es el nombre de la carpeta del design en R2: la misma
 * regla, si el manifiesto no la trae no se escribe.
 */
export function toCatalogRow(entry, folderId, categoryIdBySlug) {
  const row = {
    folder_id: folderId,
    slug: entry.slug,
    title: entry.title,
    artwork_url: entry.artwork_url ?? null,
    mockup_url: entry.mockup_url,
    design_id: entry.design_id ?? null,
    category_id: entry.category ? (categoryIdBySlug.get(entry.category) ?? null) : null,
    tags: entry.tags ?? null,
    sort_order: entry.sort_order ?? 0,
    is_public: entry.is_public ?? true,
  };

  if (entry.product_id) row.product_id = entry.product_id;
  if (entry.price_cents) row.price_cents = entry.price_cents;
  if (entry.sizes && entry.sizes.length > 0) row.sizes = entry.sizes;
  if (entry.label) row.label = entry.label;

  return row;
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }

  const raw = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  if (!Array.isArray(raw) || raw.length === 0) {
    console.error(`El manifiesto ${MANIFEST_PATH} está vacío`);
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Carpeta pública de Navidad.
  const { data: folder, error: folderError } = await supabase
    .from('design_folders')
    .select('id')
    .eq('slug', 'navidad')
    .eq('is_public', true)
    .maybeSingle();
  if (folderError) throw folderError;
  if (!folder) {
    console.error('No hay carpeta pública con slug "navidad". Créala antes (Task 2, Step 4).');
    process.exit(1);
  }

  // Categorías del catálogo (taxonomía cerrada de 12 ranuras): se resuelven
  // por slug contra catalog_categories. Una categoría sin fila NO es un
  // fallo: el item se siembra con category_id NULL y se avisa, para que el
  // catálogo se pueda sembrar igual (spec §5.1.1).
  const { data: categories, error: categoriesError } = await supabase
    .from('catalog_categories')
    .select('id, slug');
  if (categoriesError) throw categoriesError;
  const categoryIdBySlug = new Map((categories ?? []).map((row) => [row.slug, row.id]));

  const unknownCategories = new Set(
    raw
      .map((entry) => entry.category)
      .filter(
        (slug) => typeof slug === 'string' && slug !== '' && !categoryIdBySlug.has(slug),
      ),
  );
  if (unknownCategories.size > 0) {
    console.warn(
      `Categorías sin fila en catalog_categories: ${[...unknownCategories].join(', ')}. ` +
        `Los items afectados se siembran con category_id NULL.`,
    );
  }

  // Upsert por slug: al reejecutarlo actualiza en vez de duplicar.
  // mockup_url / artwork_url guardan la CLAVE del bucket tal cual la trae el
  // manifiesto (`catalog/navidad/<etiqueta>/<fichero>`, `art/navidad/<etiqueta>/<fichero>`),
  // no una URL absoluta: el dominio se decide en el despliegue con
  // VITE_CATALOG_ASSET_BASE y la capa de datos lo resuelve.
  const rows = raw.map((entry) => toCatalogRow(entry, folder.id, categoryIdBySlug));

  const { error } = await supabase
    .from('catalog_items')
    .upsert(rows, { onConflict: 'slug' });
  if (error) throw error;

  console.log(`Seeded ${rows.length} catalog items.`);
}

// El script se puede importar desde los tests (para probar `toCatalogRow`).
// Importado así no debe sembrar nada: solo se siembra cuando es el entrypoint.
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
