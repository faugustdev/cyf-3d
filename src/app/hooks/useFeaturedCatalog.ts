import { useEffect, useMemo, useState } from 'react';
import { isCatalogConfigured } from '../lib/catalogAssets';
import { mergeBucketCatalog } from '../lib/bucketCatalog';
import { useR2Labels } from './useR2Labels';
import {
  listCatalogCategoryRefs,
  listCatalogItemsWithTotal,
  type CatalogCategory,
  type CatalogItem,
} from '../lib/catalog';

/** Estado del catálogo destacado de la home. */
export interface FeaturedCatalogState {
  /** Designs de la lista unida, recortados a `limit`. */
  items: CatalogItem[];
  /** Categorías activas con su contador sobre la lista unida. */
  categories: CatalogCategory[];
  /** Cards de la lista unida completa, no solo las de `items`. */
  total: number;
  loading: boolean;
  /** El listado del bucket no se pudo leer (sin Worker o caído). */
  error: boolean;
  /** Hay base de assets del catálogo configurada. */
  configured: boolean;
}

/** Designs por defecto de la tira de destacados. */
const DEFAULT_LIMIT = 12;

/** Filas de `catalog_items` que se leen para enriquecer el árbol. */
const ROWS_LIMIT = 500;

/**
 * Fuente única de datos del catálogo para la home.
 *
 * La lista sale del árbol del bucket (que sirve el Worker `cyf-r2-labels`) y
 * las filas de `catalog_items` solo la enriquecen con lo comercial. El hero,
 * la tira de destacados y los chips leen del mismo hook: así el recuento del
 * hero, el subtítulo de la sección y los chips no pueden discrepar entre sí.
 *
 * Sin base de assets, sin Worker o con el Worker caído, el catálogo no se puede
 * pintar y el hook devuelve `error` (o `configured: false`) con la lista vacía:
 * la home cae al estado degradado en vez de mostrar cards mudas.
 */
export function useFeaturedCatalog(limit: number = DEFAULT_LIMIT): FeaturedCatalogState {
  const catalogConfigured = isCatalogConfigured();
  const listing = useR2Labels();
  const [rows, setRows] = useState<CatalogItem[]>([]);
  const [categoryRefs, setCategoryRefs] = useState<Omit<CatalogCategory, 'count'>[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);

  const listingUnavailable = !listing.configured || listing.error;
  const unavailable = !catalogConfigured || listingUnavailable;

  // Las filas solo hacen falta cuando hay un árbol que enriquecer.
  useEffect(() => {
    if (!catalogConfigured || !listing.tree) return;
    let cancelled = false;
    setRowsLoading(true);
    (async () => {
      try {
        const [page, refs] = await Promise.all([
          listCatalogItemsWithTotal({ limit: ROWS_LIMIT, includeCategory: true }),
          listCatalogCategoryRefs(),
        ]);
        if (cancelled) return;
        setRows(page.items);
        setCategoryRefs(refs);
      } catch (e) {
        // Sin filas, la lista sale del bucket sin enriquecer (título derivado
        // y sin precio): se sigue vendiendo por WhatsApp en vez de enseñar un
        // error al visitante.
        console.error('[useFeaturedCatalog] no se pudieron leer las filas del catálogo', e);
        if (cancelled) return;
        setRows([]);
        setCategoryRefs([]);
      } finally {
        if (!cancelled) setRowsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [catalogConfigured, listing.tree]);

  const all = useMemo(
    () =>
      catalogConfigured && listing.tree ? mergeBucketCatalog(listing.tree, rows) : [],
    [catalogConfigured, listing.tree, rows],
  );

  // El contador sale de la lista unida: un chip que promete 83 y enseña 5 es
  // peor que no enseñar chip.
  const categories = useMemo(
    () =>
      categoryRefs.map((ref) => ({
        ...ref,
        count: all.filter((item) => item.categorySlug === ref.slug).length,
      })),
    [categoryRefs, all],
  );

  return {
    items: all.slice(0, limit),
    categories,
    total: all.length,
    loading: !unavailable && (listing.loading || rowsLoading),
    error: listingUnavailable,
    configured: catalogConfigured,
  };
}
