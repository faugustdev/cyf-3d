import type { CatalogCategory } from '../../lib/catalog';

export interface CategoryChipsProps {
  /** Categorías activas del catálogo con su contador real de designs públicos. */
  categories: CatalogCategory[];
  /** Slug de la categoría activa; `null` cuando no hay filtro. */
  activeSlug: string | null;
  /** Callback al pulsar un chip: recibe el slug o `null` para quitar el filtro. */
  onSelect: (slug: string | null) => void;
}

/**
 * Fila de chips de categoría del catálogo.
 *
 * El contador es el REAL (`catalog_categories` cuenta los designs públicos de
 * cada categoría), no el número de designs que casan con el filtro activo: un
 * chip que promete 24 y enseña 1 es peor que no enseñar chip.
 *
 * Sin categorías no se pinta nada: una fila de chips vacía es ruido visual.
 *
 * El chip activo se marca con `aria-pressed` y al pulsarlo de nuevo se
 * desactiva (vuelve a verse la tira completa). Un chip sin designs se
 * deshabilita: no puede filtrar nada y solo convertiría la tira en un hueco.
 */
export function CategoryChips({ categories, activeSlug, onSelect }: CategoryChipsProps) {
  if (categories.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {categories.map((category) => {
        const isActive = category.slug === activeSlug;
        const isEmpty = category.count === 0;

        return (
          <button
            key={category.id}
            type="button"
            aria-pressed={isActive}
            disabled={isEmpty}
            onClick={() => onSelect(isActive ? null : category.slug)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 ${
              isActive
                ? 'border-transparent text-primary-foreground'
                : 'border-border text-foreground hover:bg-muted'
            }`}
            style={isActive ? { backgroundColor: 'var(--primary)' } : undefined}
          >
            <span>{category.name}</span>
            <span className="text-xs font-medium opacity-75">({category.count})</span>
          </button>
        );
      })}
    </div>
  );
}
