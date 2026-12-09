import { Link } from 'react-router-dom';
import { Palette, ShoppingCart } from 'lucide-react';
import { catalogCode, catalogPriceUsd, humanizeLabel } from '../../lib/catalogCode';
import { PriceTag } from '../PriceTag';
import type { CatalogItem } from '../../lib/catalog';

interface CatalogCardProps {
  item: CatalogItem;
}

/**
 * Tarjeta de un diseño del catálogo.
 *
 * El mockup se recorta a 4:5 con object-center porque el diseño va en el
 * pecho de la prenda: un recorte anclado arriba lo decapitaría.
 *
 * La tarjeta es un `<article>` y el nombre del diseño es el enlace (§8 de la
 * spec): el `<Link>` se estira sobre la tarjeta con `after:inset-0`, así toda
 * la card es pulsable y sigue habiendo un único enlace navegable por teclado.
 *
 * El precio sale de `catalog_items.price_cents`, que es lo que fijó el
 * negocio: si el diseño no tiene precio, no se pinta nada — nunca «$0,00» ni
 * «Consultar precio». El código corto (`NA-26389`) se deriva del slug, nunca
 * se inventa.
 */
export function CatalogCard({ item }: CatalogCardProps) {
  const hasPersonalization = Boolean(item.artworkUrl || item.designId);
  const code = catalogCode(item.slug);
  const priceUsd = catalogPriceUsd(item.priceCents);

  return (
    <article className="group relative block h-full bg-card rounded-2xl overflow-hidden border border-border shadow-lg transition-all duration-300 hover:-translate-y-2 hover:shadow-2xl">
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
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 text-base font-bold text-foreground line-clamp-1 group-hover:underline underline-offset-2">
            <Link
              to={`/catalogo/${item.slug}`}
              className="after:absolute after:inset-0 after:content-[''] rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              {item.title}
            </Link>
          </h3>
          <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] leading-4 text-muted-foreground">
            {code}
          </span>
        </div>

        {item.label && (
          <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {humanizeLabel(item.label)}
          </p>
        )}

        <div className="mt-2 flex items-start justify-between gap-2">
          {priceUsd !== null && (
            <PriceTag amountUsd={priceUsd} size="md" showRateDate={false} />
          )}
          {item.productId && <ShoppingCart size={16} className="text-muted-foreground" aria-hidden />}
        </div>
      </div>
    </article>
  );
}
