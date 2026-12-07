import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Database } from '../types/supabase';

/** Un método de pago configurable por el negocio. */
export interface PaymentMethod {
  id: string;
  slug: string;
  name: string;
  instructions: string | null;
  sortOrder: number;
}

type PaymentMethodRow = Database['public']['Tables']['payment_methods']['Row'];

/** Mapea una fila de `payment_methods` al tipo que consume la UI. */
function toPaymentMethod(row: PaymentMethodRow): PaymentMethod {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    instructions: row.instructions,
    sortOrder: row.sort_order,
  };
}

/**
 * Lee los métodos de pago activos, ordenados por `sort_order`.
 *
 * La banda de confianza de la home no puede romper la página: si la tabla
 * `payment_methods` todavía no existe (la migración es posterior a este
 * código) o la consulta falla, el hook devuelve una lista vacía en vez de
 * lanzar. La UI omite el bloque de pagos cuando no hay métodos.
 */
export function usePaymentMethods(): { methods: PaymentMethod[]; loading: boolean } {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { data, error } = await supabase
          .from('payment_methods')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true });

        if (error) throw new Error(`usePaymentMethods failed: ${error.message}`);

        const rows: PaymentMethodRow[] = data ?? [];
        if (cancelled) return;
        setMethods(rows.map(toPaymentMethod));
      } catch (e) {
        console.warn('[usePaymentMethods] no se pudieron leer los métodos de pago', e);
        if (!cancelled) setMethods([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return { methods, loading };
}
