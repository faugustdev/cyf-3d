import { useMemo } from 'react';
import { humanizeLabel } from '../../lib/catalogCode';
import type { CatalogCategory, CatalogItem } from '../../lib/catalog';

/**
 * Estado de los filtros del catálogo.
 *
 * `categorySlug` es el slug de la categoría real (`catalog_categories`), no el
 * prefijo del slug del design: el prefijo (`navidad-`) era un no-op que
 * dejaba la tira entera y producía un chip inútil.
 *
 * `label` es la etiqueta del design: el nombre de su carpeta en R2. Es otro
 * eje, no una categoría: las etiquetas grouping los diseños por tema
 * (Papá Noel, renos, frases...) y las categorías grouping por prenda.
 */
export interface CatalogFiltersValue {
  /** Slug de la categoría activa. Cadena vacía cuando no hay filtro. */
  categorySlug: string;
  /** Etiqueta activa. Cadena vacía cuando no hay filtro. */
  label: string;
  /** Solo designs con arte plano o diseño 3D guardado (personalizables). */
  hasArtwork: boolean;
}

interface CatalogFiltersProps {
  /** Categorías activas con su contador real de designs públicos. */
  categories: CatalogCategory[];
  /** Designs cargados: se usa para contar los personalizables y las etiquetas. */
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
 * Filtros del catálogo: categorías reales, etiquetas y personalizables.
 *
 * Los chips de categoría salen de `listCatalogCategories()` con su contador
 * real (`category.count`), que viene de la base de datos: el número del chip
 * y el número de designs que deja el filtro no pueden discrepar.
 *
 * Los chips de etiqueta salen de los designs cargados: la etiqueta es el
 * nombre de la carpeta del design en R2, así que el contador es el de verdad
 * para lo que hay en pantalla. No se pintan si ningún design tiene etiqueta.
 *
 * El chip «Personalizables» se conserva: filtra de verdad por `artworkUrl` o
 * `designId` y su contador se calcula sobre los designs cargados. Si no hay
 * ningún design personalizable, el chip no se pinta: un filtro que solo puede
 * devolver una lista vacía es ruido, no una opción.
 */
export function CatalogFilters({ categories, items, value, onChange }: CatalogFiltersProps) {
  const personalizableCount = items.filter((item) => Boolean(item.artworkUrl || item.designId)).length;

  // Etiquetas con su contador, de más a menos designs.
  const labelCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (!item.label) continue;
      counts.set(item.label, (counts.get(item.label) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [items]);

  return (
    <div className="flex flex-col gap-3">
      <div
        className="flex flex-wrap items-center gap-3"
        role="group"
        aria-label="Filtros del catálogo"
      >
        {categories.map((category) => {
          const active = value.categorySlug === category.slug;
          // Una categoría sin designs no puede filtrar nada: el chip se
          // deshabilita en vez de prometer una lista que saldría vacía.
          const empty = category.count === 0;
          return (
            <button
              key={category.id}
              type="button"
              aria-pressed={active}
              disabled={empty}
              onClick={() => onChange({ ...value, categorySlug: active ? '' : category.slug })}
              className={`${CHIP_BASE} disabled:cursor-not-allowed disabled:opacity-50 ${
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

      {labelCounts.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Etiquetas de los diseños"
        >
          {labelCounts.map(([label, count]) => {
            const active = value.label === label;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...value, label: active ? '' : label })}
                className={`${CHIP_BASE} px-3 py-1.5 text-xs ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border text-foreground hover:bg-muted'
                }`}
              >
                {humanizeLabel(label)}{' '}
                <span className={active ? 'opacity-80' : 'text-muted-foreground'}>({count})</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
