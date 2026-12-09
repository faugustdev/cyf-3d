import { useEffect, useMemo, useState } from 'react';
import { isCatalogConfigured } from '../lib/catalogAssets';
import { applyR2Design } from '../lib/r2Labels';
import { useR2Labels } from './useR2Labels';
import {
  listCatalogCategories,
  listCatalogItemsWithTotal,
  type CatalogCategory,
  type CatalogItem,
} from '../lib/catalog';

/** Estado del catálogo destacado de la home. */
export interface FeaturedCatalogState {
  /** Tira de designs destacados (los primeros por `sort_order`). */
  items: CatalogItem[];
  /** Categorías activas con su contador de designs públicos. */
  categories: CatalogCategory[];
  /** Total de designs públicos del catálogo, no solo los de la tira. */
  total: number;
  loading: boolean;
  error: boolean;
  /** Hay base de assets del catálogo configurada. */
  configured: boolean;
}

/** designs por defecto de la tira de destacados. */
const DEFAULT_LIMIT = 12;

/**
 * Fuente única de datos del catálogo para la home.
 *
 * El hero, la tira de destacados y los chips de categoría leen del mismo
 * hook: así el recuento del hero, el subtítulo de la sección y los chips no
 * pueden discrepar entre sí.
 *
 * Las dos consultas (ítems y categorías) salen de un único `useEffect`: si
 *-salieran de dos- la home pediría el catálogo dos veces y los contadores
 * podrían no cuadrar.
 *
 * Aplica el mismo guardián que `CatalogPage`: sin `VITE_CATALOG_ASSET_BASE`
 * no hay imágenes que enseñar, así que `configured` es `false` y los ítems
 * vuelven vacíos para que la home caiga al estado degradado en vez de
 * mostrar cards mudas.
 */
export function useFeaturedCatalog(limit: number = DEFAULT_LIMIT): FeaturedCatalogState {
  const [rawItems, setRawItems] = useState<CatalogItem[]>([]);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [configured, setConfigured] = useState(isCatalogConfigured());
  const { designs } = useR2Labels();

  // La etiqueta de cada design sale del bucket: el nombre de su carpeta ES la
  // etiqueta. Cuando el Worker está desplegado, manda R2; si no, la base de
  // datos (que el sincronizador mantiene al día con el mismo listado).
  const items = useMemo(
    () => rawItems.map((item) => applyR2Design(item, designs)),
    [rawItems, designs],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);

    (async () => {
      if (!isCatalogConfigured()) {
        if (!cancelled) {
          setRawItems([]);
          setCategories([]);
          setTotal(0);
          setConfigured(false);
          setLoading(false);
        }
        return;
      }

      try {
        const [page, catalogCategories] = await Promise.all([
          listCatalogItemsWithTotal({ limit, includeCategory: true }),
          listCatalogCategories(),
        ]);

        if (cancelled) return;
        setRawItems(page.items);
        setCategories(catalogCategories);
        setTotal(page.total);
        setConfigured(true);
      } catch (e) {
        console.error('[useFeaturedCatalog] no se pudo cargar el catálogo', e);
        if (!cancelled) {
          setRawItems([]);
          setCategories([]);
          setTotal(0);
          setError(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [limit]);

  return { items, categories, total, loading, error, configured };
}
