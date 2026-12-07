import type { CatalogItem } from '../../lib/catalog';

export interface CatalogFiltersValue {
  collection: string;
  hasArtwork: boolean;
}

interface CatalogFiltersProps {
  items: CatalogItem[];
  value: CatalogFiltersValue;
  onChange: (next: CatalogFiltersValue) => void;
}

/**
 * Filtros del catálogo: colección y personalizables.
 *
 * La colección se deriva del slug (`navidad-XXXXX` → `navidad`) porque el
 * modelo de datos no expone un campo de colección.
 */
export function CatalogFilters({ items, value, onChange }: CatalogFiltersProps) {
  const collections = Array.from(new Set(items.map((i) => i.slug.split('-')[0] ?? 'navidad')));
  const withArtwork = items.filter((i) => Boolean(i.artworkUrl || i.designId)).length;

  return (
    <div className="flex flex-wrap items-center gap-3">
      {collections.map((collection) => (
        <button
          key={collection}
          onClick={() => onChange({ ...value, collection })}
          className={`rounded-full px-4 py-2 text-sm font-semibold capitalize transition-colors ${
            value.collection === collection
              ? 'text-primary-foreground'
              : 'border border-border text-foreground hover:bg-muted'
          }`}
          style={value.collection === collection ? { backgroundColor: 'var(--primary)' } : undefined}
        >
          {collection}
        </button>
      ))}
      <button
        onClick={() => onChange({ ...value, hasArtwork: !value.hasArtwork })}
        className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
          value.hasArtwork
            ? ''
            : 'border border-border text-foreground hover:bg-muted'
        }`}
        style={
          value.hasArtwork
            ? { backgroundColor: 'var(--electric-blue)', color: 'var(--dark-text)' }
            : undefined
        }
      >
        Personalizables ({withArtwork})
      </button>
    </div>
  );
}
