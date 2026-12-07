#!/usr/bin/env node
/**
 * Siembra `payment_methods`: Pago Móvil, Zelle, Binance Pay y Efectivo.
 *
 * Los datos concretos de cada método (banco, teléfono, RIF, titular, correo)
 * los da el negocio en `scripts/seed-data/payment-methods.json`: no se
 * inventan. Si ese fichero no existe, el script falla con un error explícito
 * y no siembra, porque un método de pago sin datos es peor que no tener el
 * método.
 *
 * Requiere SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.
 * La service-role key salta las RLS, y eso es lo que hace posible la
 * escritura; nunca se lee de un fichero ni se imprime.
 *
 * Uso:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-payment-methods.mjs
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

export const PAYMENT_METHODS_DATA_PATH = 'scripts/seed-data/payment-methods.json';

/**
 * Catálogo de métodos de pago. El orden del array es el `sort_order` (0..3).
 * Equivalente a la tabla PAGOS de Mora2, con `instructions` en vez de `datos`.
 */
export const PAYMENT_METHOD_SEEDS = [
  { slug: 'pago_movil', name: 'Pago Móvil' },
  { slug: 'zelle', name: 'Zelle' },
  { slug: 'binance', name: 'Binance Pay' },
  { slug: 'efectivo', name: 'Efectivo' },
];

/**
 * Valida el fichero de datos del negocio.
 *
 * Devuelve las instrucciones por slug. Un método sin instrucciones no es un
 * error (puede que el negocio lo complete después), pero el script avisa.
 */
export function parsePaymentMethods(json, source = PAYMENT_METHODS_DATA_PATH) {
  let raw;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    throw new Error(
      `${source} no es un JSON válido: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (!raw || typeof raw !== 'object' || !raw.instructions || typeof raw.instructions !== 'object') {
    throw new Error(`${source} no contiene el objeto "instructions" con los datos de cada método.`);
  }

  const instructions = {};
  for (const [slug, value] of Object.entries(raw.instructions)) {
    if (typeof value !== 'string') {
      throw new Error(`${source}: las instrucciones de "${slug}" no son un texto.`);
    }
    instructions[slug] = value.trim();
  }
  return instructions;
}

/**
 * Lee el fichero de datos del negocio. Falla si no existe: no se siembra con
 * métodos de pago sin datos.
 */
export async function readPaymentMethods(filePath = PAYMENT_METHODS_DATA_PATH) {
  let json;
  try {
    json = await readFile(filePath, 'utf8');
  } catch (error) {
    const code = error && typeof error === 'object' ? error.code : undefined;
    if (code === 'ENOENT') {
      throw new Error(
        `No se encuentra el fichero de datos ${filePath}. Faltan los datos de los métodos ` +
          `de pago: créalo con los datos del negocio antes de sembrar.`,
      );
    }
    throw new Error(
      `No se pudo leer ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return parsePaymentMethods(json, filePath);
}

/** Convierte el catálogo de métodos en las filas de `payment_methods`. */
export function toPaymentMethodRows(instructions) {
  return PAYMENT_METHOD_SEEDS.map((method, index) => ({
    slug: method.slug,
    name: method.name,
    instructions: instructions[method.slug] ? instructions[method.slug] : null,
    sort_order: index,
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

  // Los datos se validan ANTES de tocar la base: sin fichero, no se siembra.
  const instructions = await readPaymentMethods();

  const rows = toPaymentMethodRows(instructions);
  const pending = rows.filter((row) => !row.instructions);
  if (pending.length > 0) {
    console.warn(
      `Métodos de pago sin datos del negocio: ${pending.map((row) => row.slug).join(', ')}. ` +
        `Se siembran con instructions NULL.`,
    );
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // `payment_methods.slug` es UNIQUE: el upsert es idempotente por slug.
  const { error } = await supabase
    .from('payment_methods')
    .upsert(rows, { onConflict: 'slug' });
  if (error) throw error;

  console.log(`Seeded ${rows.length} payment methods.`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
