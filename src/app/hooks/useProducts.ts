import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Database } from '../types/supabase';

/** Un producto de la tienda: lo que se vende y por cuánto. */
export interface StoreProduct {
  id: string;
  name: string;
  /** Slug de la categoría (`franelas`, `tazas`, `termos`). */
  category: string | null;
  /** Precio base en DÓLARES. OJO: `catalog_items.price_cents` va en centavos. */
  basePrice: number;
  description: string | null;
  imageUrl: string | null;
  isCustomizable: boolean;
  availability: 'available' | 'made_to_order' | 'out_of_stock' | 'discontinued';
  minOrderQty: number;
  leadTimeDays: number | null;
  printTechniques: string[];
  tags: string[];
}

type ProductRow = Database['public']['Tables']['products']['Row'];

/** Mapea una fila de `products` al tipo que consume la UI. */
function toStoreProduct(row: ProductRow): StoreProduct {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    basePrice: Number(row.base_price),
    description: row.description,
    imageUrl: row.image_url,
    isCustomizable: row.is_customizable !== false,
    availability: row.availability,
    minOrderQty: row.min_order_qty ?? 1,
    leadTimeDays: row.lead_time_days,
    printTechniques: row.print_techniques ?? [],
    tags: row.tags ?? [],
  };
}

/**
 * Lee los productos de la tienda.
 *
 * No rompe la página si la tabla está vacía o la consulta falla: devuelve
 * una lista vacía. Los precios son los que el negocio fijó; mientras no haya
 * productos, la web muestra «Consultar precio» en vez de un número.
 */
export function useProducts(): { products: StoreProduct[]; loading: boolean } {
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .order('name', { ascending: true });

        if (error) throw new Error(`useProducts failed: ${error.message}`);

        const rows: ProductRow[] = data ?? [];
        if (cancelled) return;
        setProducts(rows.map(toStoreProduct));
      } catch (e) {
        console.warn('[useProducts] no se pudieron leer los productos', e);
        if (!cancelled) setProducts([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return { products, loading };
}
