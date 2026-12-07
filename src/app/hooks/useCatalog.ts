import { useEffect, useState } from 'react';
import { listCatalogItems, type CatalogItem } from '../lib/catalog';

interface UseCatalogResult {
  items: CatalogItem[];
  loading: boolean;
  error: string | null;
}

/**
 * Carga los ítems publicados del catálogo.
 *
 * El catálogo degrada en vez de romperse: si el backend no responde la página
 * muestra un estado explicativo con un CTA de contacto, porque la web es
 * estática y debe seguir funcionando aunque Supabase esté caído.
 */
export function useCatalog(options: { collection?: string } = {}): UseCatalogResult {
  const { collection } = options;
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const rows = await listCatalogItems({ collection });
        if (!cancelled) setItems(rows);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [collection]);

  return { items, loading, error };
}
