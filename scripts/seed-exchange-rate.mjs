#!/usr/bin/env node
/**
 * Guarda la tasa de cambio del BCV que la web muestra junto a los precios.
 *
 * Los precios del catálogo están en dólares y el cliente paga en bolívares.
 * La tasa vive en `exchange_rates`, una fila por día: la web lee la más
 * reciente para cotizar.
 *
 * La tasa NO se inventa ni se descarga de un tercero aquí: la pasa el
 * negocio con `--rate`. Un número sin confirmar es peor que no tener tasa,
 * porque produce una cotización falsa en la web.
 *
 * Requiere SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.
 *
 * Uso:
 *   node scripts/seed-exchange-rate.mjs --rate 936.9604 [--date 2026-12-08]
 */
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const CURRENCY = 'USD';

/** Fecha de hoy en formato YYYY-MM-DD, en hora local. */
function hoy() {
  const ahora = new Date();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

function leerOpciones(argv) {
  const opciones = { rate: null, date: hoy() };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--rate') opciones.rate = Number(argv[++i]);
    else if (arg === '--date') opciones.date = argv[++i];
    else throw new Error(`Opción desconocida: ${arg}`);
  }
  if (opciones.rate === null || !Number.isFinite(opciones.rate) || opciones.rate <= 0) {
    throw new Error(
      'Falta la tasa del BCV. Pásala con --rate (por ejemplo --rate 936.9604).',
    );
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opciones.date)) {
    throw new Error('La fecha tiene que tener el formato YYYY-MM-DD (--date).');
  }
  return opciones;
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno');
  }

  const opciones = leerOpciones(process.argv.slice(2));

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Idempotente por (moneda, fecha): corregir la tasa de hoy sobrescribe.
  const { data, error } = await supabase
    .from('exchange_rates')
    .upsert(
      {
        currency_type: CURRENCY,
        rate_value: opciones.rate,
        effective_date: opciones.date,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'currency_type,effective_date' },
    )
    .select('*')
    .single();

  if (error) throw error;

  console.log(
    `Tasa guardada: 1 ${CURRENCY} = ${data.rate_value} Bs. (fecha valor ${data.effective_date})`,
  );
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
