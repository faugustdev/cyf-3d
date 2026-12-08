import type { CatalogCategory, CatalogItem } from '../../lib/catalog';

/**
 * Estado de los filtros del catálogo.
 *
 * `categorySlug` es el slug de la categoría real (`catalog_categories`), no
 * el prefijo del slug del design: el prefijo (`navidad-`) era un no-op que
 * dejaba la tira entera y producía un chip inútil.
 */
export interface CatalogFiltersValue {
  /** Slug de la categoría activa. Cadena vacía cuando no hay filtro. */
  categorySlug: string;
  /** Solo designs con arte plano o diseño 3D guardado (personalizables). */
  hasArtwork: boolean;
}

interface CatalogFiltersProps {
  /** Categorías activas con su contador real de designs públicos. */
  categories: CatalogCategory[];
  /** Designs cargados: solo se usa para contar los personalizables. */
  items: CatalogItem[];
  /** Filtros aplicados. */
  value: CatalogFiltersValue;
  /** Aplica el siguiente estado de filtros. */
  onChange: (next: CatalogFiltersValue) => void;
}

/**
 * Base de los chips: mismo radio, tipografía y foco visible para todos.
 *
 * El anillo de foco usa `--ring` (Tailwind `ring-ring`) porque el tema lo
 * define, así el foco se ve en claro y en oscuro sin cambiar el color a mano.
 */
const CHIP_BASE =
  'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/**
 * Filtros del catálogo: categorías reales y personalizables.
 *
 * Los chips de categoría salen de `listCatalogCategories()` con su contador
 * real (`category.count`), que viene de la base de datos: el número del chip
 * y el número de designs que deja el filtro no pueden discrepar.
 *
 * El chip «Personalizables» se conserva: filtra de verdad por `artworkUrl` o
 * `designId` y su contador se calcula sobre los designs cargados. Si no hay
 * ningún design personalizable, el chip no se pinta: un filtro que solo puede
 * devolver una lista vacía es ruido, no una opción.
 */
export function CatalogFilters({ categories, items, value, onChange }: CatalogFiltersProps) {
  const personalizableCount = items.filter((item) => Boolean(item.artworkUrl || item.designId)).length;

  return (
    <div
      className="flex flex-wrap items-center gap-3"
      role="group"
      aria-label="Filtros del catálogo"
    >
      {categories.map((category) => {
        const active = value.categorySlug === category.slug;
        return (
          <button
            key={category.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange({ ...value, categorySlug: active ? '' : category.slug })}
            className={`${CHIP_BASE} ${
              active
                ? 'bg-primary text-primary-foreground'
                : 'border border-border text-foreground hover:bg-muted'
            }`}
          >
            {category.name}{' '}
            <span className={active ? 'opacity-80' : 'text-muted-foreground'}>
              ({category.count})
            </span>
          </button>
        );
      })}
      {personalizableCount > 0 && (
        <button
          type="button"
          aria-pressed={value.hasArtwork}
          onClick={() => onChange({ ...value, hasArtwork: !value.hasArtwork })}
          className={`${CHIP_BASE} ${
            value.hasArtwork ? '' : 'border border-border text-foreground hover:bg-muted'
          }`}
          style={
            value.hasArtwork
              ? { backgroundColor: 'var(--electric-blue)', color: 'var(--dark-text)' }
              : undefined
          }
        >
          Personalizables{' '}
          <span className={value.hasArtwork ? 'opacity-80' : 'text-muted-foreground'}>
            ({personalizableCount})
          </span>
        </button>
      )}
    </div>
  );
}
