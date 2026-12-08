import { supabase } from '../supabase';
import type { Database } from '../../types/supabase';

/** Una cotización de cambio: cuántos bolívares vale una unidad de la moneda. */
export interface ExchangeRate {
  id: string;
  currencyType: string;
  /** Bolívares por unidad de `currencyType`. Para USD: 936,9604 = 1 USD en Bs. */
  rateValue: number;
  /** Fecha valor de la tasa (YYYY-MM-DD). */
  effectiveDate: string;
  updatedAt: string | null;
}

type ExchangeRateRow = Database['public']['Tables']['exchange_rates']['Row'];

/** La moneda que la web cotiza: los precios del catálogo están en USD. */
export const USD = 'USD';

/** Mapea una fila de `exchange_rates` al tipo que consume la UI. */
function toExchangeRate(row: ExchangeRateRow): ExchangeRate {
  return {
    id: row.id,
    currencyType: row.currency_type,
    rateValue: Number(row.rate_value),
    effectiveDate: row.effective_date,
    updatedAt: row.updated_at,
  };
}

/**
 * Lee la cotización más reciente de una moneda.
 *
 * Devuelve `null` si no hay ninguna fila o si la consulta falla: la web
 * muestra el precio en dólares y ya está, que es preferible a cotizar con
 * una tasa inventada.
 */
export async function fetchLatestExchangeRate(
  currencyType: string = USD,
): Promise<ExchangeRate | null> {
  const { data, error } = await supabase
    .from('exchange_rates')
    .select('*')
    .eq('currency_type', currencyType)
    .order('effective_date', { ascending: false })
    .limit(1);

  if (error) throw new Error(`No se pudo leer la tasa de cambio: ${error.message}`);

  const row = data?.[0] as ExchangeRateRow | undefined;
  return row ? toExchangeRate(row) : null;
}

/**
 * Guarda la cotización de un día.
 *
 * El `upsert` es idempotente por `(currency_type, effective_date)`: si el
 * estudio corrige la tasa de hoy, se sobrescribe en vez de duplicar.
 */
export async function upsertExchangeRate(input: {
  currencyType?: string;
  rateValue: number;
  effectiveDate: string;
}): Promise<ExchangeRate> {
  const currencyType = input.currencyType ?? USD;

  if (!Number.isFinite(input.rateValue) || input.rateValue <= 0) {
    throw new Error('La tasa de cambio tiene que ser un número mayor que cero.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveDate)) {
    throw new Error('La fecha de la tasa tiene que tener el formato YYYY-MM-DD.');
  }

  const { data, error } = await supabase
    .from('exchange_rates')
    .upsert(
      {
        currency_type: currencyType,
        rate_value: input.rateValue,
        effective_date: input.effectiveDate,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'currency_type,effective_date' },
    )
    .select('*')
    .single();

  if (error) throw new Error(`No se pudo guardar la tasa de cambio: ${error.message}`);
  return toExchangeRate(data as ExchangeRateRow);
}
