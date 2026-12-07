import { CatalogCard } from './CatalogCard';
import { Skeleton } from '../ui/skeleton';
import type { CatalogItem } from '../../lib/catalog';

interface CatalogGridProps {
  items: CatalogItem[];
  loading: boolean;
}

/** Esqueleto de una tarjeta: mantiene la altura de la grilla mientras carga. */
function CardSkeleton() {
  return (
    <div className="bg-card rounded-2xl overflow-hidden border border-border shadow-lg">
      <Skeleton className="aspect-[4/5] w-full" />
      <div className="p-4 space-y-2">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/3" />
      </div>
    </div>
  );
}

/** Grilla responsive de diseños del catálogo. */
export function CatalogGrid({ items, loading }: CatalogGridProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
      {items.map((item) => (
        <CatalogCard key={item.id} item={item} />
      ))}
    </div>
  );
}
