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
import { createClient } from '@supabase/supabase-js';

const MANIFEST_PATH = 'catalog-items.navidad.json';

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
  // mockup_url / artwork_url guardan la CLAVE RELATIVA (`na/<slug>.<ext>`),
  // no una URL absoluta: el dominio se decide en el despliegue con
  // VITE_CATALOG_ASSET_BASE y la capa de datos (Task 5) lo resuelve.
  const rows = raw.map((entry) => ({
    folder_id: folder.id,
    slug: entry.slug,
    title: entry.title,
    artwork_url: entry.artwork_url ?? null,
    mockup_url: entry.mockup_url,
    product_id: entry.product_id ?? null,
    design_id: entry.design_id ?? null,
    price_cents: entry.price_cents ?? null,
    category_id: entry.category ? (categoryIdBySlug.get(entry.category) ?? null) : null,
    tags: entry.tags ?? null,
    sizes: entry.sizes ?? null,
    sort_order: entry.sort_order ?? 0,
    is_public: entry.is_public ?? true,
  }));

  const { error } = await supabase
    .from('catalog_items')
    .upsert(rows, { onConflict: 'slug' });
  if (error) throw error;

  console.log(`Seeded ${rows.length} catalog items.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
