import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useFeaturedCatalog } from '../../../hooks/useFeaturedCatalog';
import { maquetadorAtom } from '../../../store/maquetadorAtoms';
import { CategoryChips } from '../../landing/CategoryChips';
import { Skeleton } from '../../ui/skeleton';

/**
 * Diseños que se pintan en el panel.
 *
 * El panel vive en una columna pegajosa: si dejara los 292, la columna
 * tendría un scroll propio dentro del scroll de la página. Se teach 12 y el
 * catálogo completo se abre aparte.
 */
const PANEL_SIZE = 12;

/** Ventana de designs que se descargan: la completa, para que los chips no vacíen. */
const CATALOG_WINDOW = 500;

/**
 * Paso 1 — elegir diseño.
 *
 * El diseño elegido es el que acaba en la maqueta, así que la selección es
 * real: el panel marca el elegido y el resto del recorrido lo usa.
 */
export function MaquetadorDesignsPanel() {
  const { t } = useTranslation('maquetador');
  const { items, categories, total, loading, error, configured } =
    useFeaturedCatalog(CATALOG_WINDOW);
  const [maquetador, setMaquetador] = useAtom(maquetadorAtom);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const visibleItems = useMemo(() => {
    if (activeCategory === null) return items.slice(0, PANEL_SIZE);
    return items.filter((item) => item.categorySlug === activeCategory).slice(0, PANEL_SIZE);
  }, [items, activeCategory]);

  const catalogUnavailable = !configured || error;
  const hasCatalog = !catalogUnavailable && items.length > 0;
  const showEmptyState = !loading && (!hasCatalog || visibleItems.length === 0);

  function elegir(item: (typeof items)[number]) {
    setMaquetador((prev) => ({
      ...prev,
      design: {
        id: item.id,
        slug: item.slug,
        title: item.title,
        mockupUrl: item.mockupUrl,
        artworkUrl: item.artworkUrl,
        categoryName: item.categoryName ?? null,
      },
    }));
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-bold text-foreground">{t('designs.title')}</h3>
        {total > 0 && (
          <span className="text-sm font-medium text-muted-foreground">{total}</span>
        )}
      </div>

      {loading ? (
        <div className="mt-5 grid grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="aspect-[4/5] w-full rounded-2xl" />
          ))}
        </div>
      ) : showEmptyState ? (
        <div className="mt-6 rounded-2xl border border-border p-6 text-center">
          <p className="text-sm text-muted-foreground">
            {catalogUnavailable ? t('designs.unavailable') : t('designs.empty')}
          </p>
          <Link
            to="/catalogo"
            className="mt-4 inline-flex items-center rounded-xl px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            style={{ backgroundColor: 'var(--primary)' }}
          >
            {t('designs.emptyCta')}
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-5">
            <CategoryChips
              categories={categories}
              activeSlug={activeCategory}
              onSelect={setActiveCategory}
            />
          </div>

          <ul className="mt-5 grid grid-cols-3 gap-3">
            {visibleItems.map((item) => {
              const selected = maquetador.design?.id === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => elegir(item)}
                    className="group block w-full overflow-hidden rounded-2xl border-2 bg-card text-left transition-all hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    style={{
                      borderColor: selected ? 'var(--primary)' : 'var(--border)',
                    }}
                  >
                    <span className="relative block">
                      <img
                        src={item.mockupUrl}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        className="aspect-[4/5] w-full object-cover object-center"
                      />
                      {selected && (
                        <span
                          aria-hidden
                          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: 'var(--primary)' }}
                        >
                          <Check size={16} />
                        </span>
                      )}
                    </span>
                    <span className="block px-3 py-2 text-xs font-semibold leading-snug text-foreground">
                      {item.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <Link
            to="/catalogo"
            className="mt-5 inline-flex w-fit items-center rounded-lg text-sm font-semibold text-foreground underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {t('designs.emptyCta')}
          </Link>
        </>
      )}
    </div>
  );
}
