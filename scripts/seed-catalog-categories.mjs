#!/usr/bin/env node
/**
 * Siembra la tabla catalog_categories con la taxonomía cerrada de 12 ranuras.
 *
 * Requiere SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.
 * La service-role key salta las RLS, y eso es lo que hace posible la
 * escritura; nunca se lee de un fichero ni se commitea.
 *
 * La taxonomía se importa de `enrich-navidad.mjs`, que es su fuente de verdad:
 * el catálogo y el enriquecimiento con IA no pueden separarse.
 *
 * Uso:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-catalog-categories.mjs
 */
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { fileURLToPath } from 'node:url';
import { TAXONOMIA } from './enrich-navidad.mjs';

export function filasCategorias(taxonomia = TAXONOMIA) {
  return taxonomia.map((categoria) => ({
    slug: categoria.slug,
    name: categoria.name,
    sort_order: categoria.sort_order,
    is_active: true,
  }));
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const rows = filasCategorias();
  const { error } = await supabase.from('catalog_categories').upsert(rows, { onConflict: 'slug' });
  if (error) throw error;

  console.log(`Seeded ${rows.length} catalog categories.`);
}

// Solo se ejecuta cuando el fichero se invoca directamente: importarlo para
// reutilizar `filasCategorias` no debe tocar la base de datos.
const esEjecucionDirecta =
  process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (esEjecucionDirecta) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
