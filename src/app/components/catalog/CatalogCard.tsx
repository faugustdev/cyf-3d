import { Link } from 'react-router-dom';
import { Palette, ShoppingCart } from 'lucide-react';
import type { CatalogItem } from '../../lib/catalog';

interface CatalogCardProps {
  item: CatalogItem;
}

/**
 * Tarjeta de un diseño del catálogo.
 *
 * El mockup se recorta a 4:5 con object-center porque el diseño va en el
 * pecho de la prenda: un recorte anclado arriba lo decapitaría.
 */
export function CatalogCard({ item }: CatalogCardProps) {
  const hasPersonalization = Boolean(item.artworkUrl || item.designId);
  const hasPrice = typeof item.priceCents === 'number';

  return (
    <Link
      to={`/catalogo/${item.slug}`}
      className="group block bg-card rounded-2xl overflow-hidden border border-border shadow-lg transition-all duration-300 hover:-translate-y-2 hover:shadow-2xl"
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-muted">
        <img
          src={item.mockupUrl}
          alt={item.title}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
          onError={(e) => {
            // Una imagen de R2 rota muestra un bloque legible, no el glifo
            // de imagen rota del navegador.
            e.currentTarget.style.display = 'none';
            e.currentTarget.parentElement?.setAttribute('data-broken', 'true');
          }}
        />
        {hasPersonalization && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold bg-card/95 text-foreground shadow-sm">
            <Palette size={12} />
            Personalizable
          </span>
        )}
      </div>

      <div className="p-4">
        <h3 className="text-base font-bold text-foreground group-hover:underline underline-offset-2 line-clamp-1">
          {item.title}
        </h3>
        <div className="mt-2 flex items-center justify-between">
          {hasPrice ? (
            <span className="text-lg font-bold" style={{ color: 'var(--vibrant-orange)' }}>
              ${((item.priceCents ?? 0) / 100).toFixed(2)}
            </span>
          ) : (
            <span className="text-sm font-medium text-muted-foreground">Consultar precio</span>
          )}
          {item.productId && <ShoppingCart size={16} className="text-muted-foreground" aria-hidden />}
        </div>
      </div>
    </Link>
  );
}
