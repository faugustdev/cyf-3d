import { useEffect, useState } from 'react';
import { fetchLatestExchangeRate, USD, type ExchangeRate } from '../lib/api/exchangeRatesApi';

/**
 * Días que una tasa se considera vigente.
 *
 * La tasa del BCV solo se publica en días hábiles, así que el fin de semana
 * la del viernes sigue siendo la buena. Pasados estos días, el precio en
 * bolívares es una cotización vieja: se sigue mostrando, pero con la fecha
 * a la vista, para que el cliente vea de cuándo es.
 */
export const MAX_RATE_AGE_DAYS = 4;

/** Estado de la cotización del día. */
export interface ExchangeRateState {
  /** Bolívares por dólar, o `null` si no hay tasa. */
  rate: number | null;
  /** Fecha valor de la tasa (YYYY-MM-DD), o `null` si no hay tasa. */
  effectiveDate: string | null;
  /** La tasa es más vieja que `MAX_RATE_AGE_DAYS`. */
  isStale: boolean;
  loading: boolean;
}

/** Días transcurridos entre la fecha valor de la tasa y hoy. */
export function daysSince(effectiveDate: string, today: Date = new Date()): number {
  const [anio, mes, dia] = effectiveDate.split('-').map(Number);
  if (!anio || !mes || !dia) return Number.POSITIVE_INFINITY;

  // La fecha se compara a medianoche en hora local: `new Date('YYYY-MM-DD')`
  // se interpretaría como UTC y podría "salir" un día.
  const fecha = new Date(anio, mes - 1, dia);
  const hoy = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((hoy.getTime() - fecha.getTime()) / 86_400_000);
}

/**
 * Lee la cotización del día.
 *
 * No rompe la página si la tabla no existe o la consulta falla: devuelve
 * `rate: null` y la UI se queda solo con el precio en dólares.
 */
export function useExchangeRate(currencyType: string = USD): ExchangeRateState {
  const [rate, setRate] = useState<ExchangeRate | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const found = await fetchLatestExchangeRate(currencyType);
        if (!cancelled) setRate(found);
      } catch (e) {
        console.warn('[useExchangeRate] no se pudo leer la tasa de cambio', e);
        if (!cancelled) setRate(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currencyType]);

  const effectiveDate = rate?.effectiveDate ?? null;
  const isStale = effectiveDate !== null && daysSince(effectiveDate) > MAX_RATE_AGE_DAYS;

  return {
    rate: rate?.rateValue ?? null,
    effectiveDate,
    isStale,
    loading,
  };
}
