import { useMemo, useState } from 'react';
import { useFeaturedCatalog } from '../hooks/useFeaturedCatalog';
import { isCatalogConfigured } from '../lib/catalogAssets';
import { CatalogGrid } from '../components/catalog/CatalogGrid';
import { CatalogEmpty } from '../components/catalog/CatalogEmpty';
import { CatalogFilters, type CatalogFiltersValue } from '../components/catalog/CatalogFilters';
import { useCompanyInfo } from '../hooks/useCompanyInfo';

/**
 * Designs que la página carga de una vez.
 *
 * Es el mismo techo que la capa de datos (`listCatalogItemsWithTotal`): con
 * los 292 designs públicos de la colección, la página los ve todos y el
 * filtrado en el cliente es exacto.
 */
const CATALOG_LIMIT = 500;

/** Filtros sin aplicar: sin categoría, sin etiqueta y sin personalizables. */
const NO_FILTERS: CatalogFiltersValue = { categorySlug: '', label: '', hasArtwork: false };

/**
 * Página pública del catálogo.
 *
 * Carga los ítems publicados y las categorías reales en una sola consulta y
 * filtra en el cliente. Si no hay assets configurados, si la tabla está vacía,
 * si el filtro activo no deja resultados o si el backend falla, muestra el
 * estado vacío explicativo con un CTA de WhatsApp: la web es estática y no
 * puede romperse porque Supabase esté caído.
 *
 * Sin VITE_CATALOG_ASSET_BASE no se renderizan ni la retícula ni los
 * filtros: los mockups no se pueden cargar y el visitante vería tarjetas
 * grises mudas en vez de una explicación.
 */
export function CatalogPage() {
  const { info } = useCompanyInfo();
  const [filters, setFilters] = useState<CatalogFiltersValue>(NO_FILTERS);
  // Items, categorías y contadores salen del mismo hook: el número del chip
  // y el número de designs que deja el filtro no pueden discrepar.
  const { items, categories, loading, error } = useFeaturedCatalog(CATALOG_LIMIT);

  const whatsappUrl = useMemo(() => {
    const message = encodeURIComponent(
      '¡Hola! 👋 Quiero ver el catálogo de diseños de Navidad de CYF Custom.'
    );
    return `https://wa.me/${info.phone}?text=${message}`;
  }, [info.phone]);

  // El filtro es por categoría real (`categorySlug` de `catalog_categories`).
  // El prefijo del slug (`navidad-`) desapareció: todos los designs lo
  // comparten, así que nunca filtraba nada.
  const visibleItems = useMemo(
    () =>
      items.filter((item) => {
        if (filters.categorySlug && item.categorySlug !== filters.categorySlug) return false;
        // La etiqueta es el nombre de la carpeta del design en R2: se compara
        // tal cual, sin normalizar, porque es lo que hay en la base de datos.
        if (filters.label && item.label !== filters.label) return false;
        if (filters.hasArtwork && !item.artworkUrl && !item.designId) return false;
        return true;
      }),
    [items, filters],
  );

  const catalogConfigured = isCatalogConfigured();

  // El motivo del estado vacío: sin assets configurados no hay nada que
  // mostrar (ni imágenes ni filtros), y un filtro que no deja resultados no
  // es lo mismo que un catálogo sin designs.
  const emptyReason = !catalogConfigured
    ? 'not-configured'
    : error
      ? 'error'
      : items.length > 0 && visibleItems.length === 0
        ? 'no-results'
        : 'no-items';

  return (
    <div className="bg-background font-urbanist text-foreground">
      <section className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8 sm:mb-12">
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold">
              Catálogo de{' '}
              <span style={{ color: 'var(--vibrant-orange)' }}>Navidad</span>
            </h1>
            <p className="mt-3 max-w-2xl text-base sm:text-lg text-muted-foreground font-medium">
              Diseños listos para estampar en franelas, camisetas y más. Elige el que te guste y
              personalízalo en nuestro estudio 3D.
            </p>
          </div>

          {catalogConfigured && items.length > 0 && (
            <div className="mb-8">
              <CatalogFilters
                categories={categories}
                items={items}
                value={filters}
                onChange={setFilters}
              />
            </div>
          )}

          {!catalogConfigured ? (
            <CatalogEmpty reason="not-configured" whatsappUrl={whatsappUrl} />
          ) : loading ? (
            <CatalogGrid items={[]} loading />
          ) : error || visibleItems.length === 0 ? (
            <CatalogEmpty
              reason={emptyReason}
              whatsappUrl={whatsappUrl}
              onResetFilters={() => setFilters(NO_FILTERS)}
            />
          ) : (
            <CatalogGrid items={visibleItems} loading={false} />
          )}
        </div>
      </section>
    </div>
  );
}
