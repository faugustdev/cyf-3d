import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, PackageOpen } from 'lucide-react';
import { useFeaturedCatalog } from '../../hooks/useFeaturedCatalog';
import { CatalogCard } from '../catalog/CatalogCard';
import { CategoryChips } from './CategoryChips';
import { Skeleton } from '../ui/skeleton';

/**
 * Designs que se pintan en la tira de destacados (8-12 según §6.2 de la spec).
 */
const STRIP_SIZE = 12;

/**
 * Ventana de designs que se descargan del catálogo.
 *
 * Es la ventana COMPLETA (el catálogo público cabe en 500 filas) y no solo 12:
 * los chips filtran en el cliente, así que con una ventana de 12 un chip de
 * una categoría pequeña se quedaría sin resultados —una tira vacía— aunque la
 * categoría tuviera designs. Con la ventana completa, cualquier categoría con
 * designs devuelve los suyos.
 */
const CATALOG_WINDOW = 500;

/** Esqueleto de la tira mientras llegan los designs. */
function FeaturedSkeleton() {
  return (
    <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, index) => (
        <div key={index} className="overflow-hidden rounded-2xl border border-border bg-card">
          <Skeleton className="aspect-[4/5] w-full rounded-none" />
          <div className="space-y-2 p-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Sección «Elige tu diseño».
 *
 * Reúne la tira de designs destacados, los chips de categoría y el enlace al
 * catálogo completo. Los datos salen de `useFeaturedCatalog`: el título, el
 * recuento del subtítulo y los contadores de los chips salen siempre del mismo
 * sitio y no pueden discrepar entre sí.
 *
 * El filtro por categoría es estado local de la sección: los chips recortan la
 * tira, no cambian lo que hay en el catálogo. El chip lleva el recuento REAL
 * de su categoría (puede ser 24 aunque la tira enseñe 12): el resto se ve en el
 * catálogo, al que lleva el CTA «Ver todos los diseños».
 *
 * Sin catálogo configurado, sin designs publicados o con el backend caído, la
 * sección enseña un estado vacío con su CTA: nunca una rejilla vacía sin
 * explicación (§7 de la spec).
 */
export function FeaturedDesigns() {
  const { t } = useTranslation('landing');
  const { items, categories, total, loading, error, configured } = useFeaturedCatalog(CATALOG_WINDOW);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const visibleItems = useMemo(() => {
    if (activeCategory === null) return items.slice(0, STRIP_SIZE);
    return items.filter((item) => item.categorySlug === activeCategory).slice(0, STRIP_SIZE);
  }, [items, activeCategory]);

  // El catálogo no está disponible si falta la base de assets, si el listado
  // del bucket no se pudo leer o si no hay designs publicados: en los tres
  // casos se enseña el estado vacío, no una tira de cards mudas.
  const catalogUnavailable = !configured || error;
  const hasCatalog = !catalogUnavailable && items.length > 0;
  const showEmptyState = !loading && (!hasCatalog || visibleItems.length === 0);

  return (
    <section
      id="disenos"
      className="w-full bg-background px-4 py-12 sm:py-16"
      aria-labelledby="featured-designs-title"
    >
      <div className="mx-auto max-w-7xl">
        <h2
          id="featured-designs-title"
          className="text-center text-3xl font-bold text-foreground sm:text-4xl"
        >
          {t('designs.title')}
        </h2>

        <p className="mx-auto mt-3 max-w-2xl text-center text-base text-muted-foreground sm:text-lg">
          {total > 0 ? t('designs.subtitleCount', { count: total }) : t('designs.subtitle')}
        </p>

        {loading ? (
          <FeaturedSkeleton />
        ) : showEmptyState ? (
          <div className="mx-auto mt-10 max-w-xl rounded-2xl border border-border bg-card px-6 py-12 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
              <PackageOpen size={24} style={{ color: 'var(--primary)' }} aria-hidden />
            </div>
            <h3 className="mt-5 text-xl font-bold text-foreground">
              {catalogUnavailable ? t('designs.unavailableTitle') : t('designs.emptyTitle')}
            </h3>
            <p className="mt-2 text-sm text-muted-foreground sm:text-base">
              {catalogUnavailable ? t('designs.unavailableText') : t('designs.emptyText')}
            </p>
            <Link
              to="/configurator/franela-sencilla"
              className="mt-6 inline-flex items-center gap-2 rounded-xl px-6 py-3 font-semibold transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
            >
              {t('designs.emptyCta')}
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-8">
              <CategoryChips
                categories={categories}
                activeSlug={activeCategory}
                onSelect={setActiveCategory}
              />
            </div>

            <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {visibleItems.map((item, index) => (
                <div
                  key={item.id}
                  className="h-full motion-safe:animate-[fadeInUp_0.5s_ease-out]"
                  style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
                >
                  <CatalogCard item={item} />
                </div>
              ))}
            </div>

            <div className="mt-12 text-center">
              <Link
                to="/catalogo"
                className="inline-flex items-center gap-2 rounded-full border border-border px-6 py-3 font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                {t('designs.ctaAll')}
                <ArrowRight size={18} aria-hidden />
              </Link>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
