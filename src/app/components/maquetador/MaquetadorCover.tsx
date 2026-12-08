import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { useFeaturedCatalog } from '../../hooks/useFeaturedCatalog';
import { MAQUETADOR_STEPS_ANCHOR } from './maquetadorSteps';
import { Skeleton } from '../ui/skeleton';

/** Diseños que descarga la portada: solo hace falta el primero. */
const COVER_ITEM_LIMIT = 1;

/**
 * Portada del maquetador.
 *
 * Deliberadamente tranquila: una foto real del producto, un titular que dice
 * lo que hace la herramienta y dos salidas. Sin cuenta atrás, sin descuento,
 * sin «no te lo vas a creer» — el maquetador se explica solo cuando lo usas.
 *
 * El botón principal baja al recorrido de los cuatro pasos (un ancla real,
 * que funciona también sin JavaScript). El secundario lleva al catálogo.
 */
export function MaquetadorCover() {
  const { t } = useTranslation('maquetador');
  const { items, loading } = useFeaturedCatalog(COVER_ITEM_LIMIT);

  const featured = items[0];

  return (
    <section
      className="w-full bg-background px-4 pb-16 pt-10 sm:pb-20 sm:pt-14"
      aria-labelledby="maquetador-cover-title"
    >
      <div className="mx-auto grid max-w-7xl items-center gap-10 lg:grid-cols-12 lg:gap-14">
        <div className="lg:col-span-7">
          <p
            className="flex items-center gap-3 text-sm font-semibold text-muted-foreground"
          >
            <span
              aria-hidden
              className="h-px w-10"
              style={{ backgroundColor: 'var(--vibrant-orange)' }}
            />
            {t('cover.eyebrow')}
          </p>

          <h1
            id="maquetador-cover-title"
            className="mt-5 text-[clamp(2.5rem,7vw,4.25rem)] font-extrabold leading-[1.05] tracking-tight text-foreground"
          >
            {t('cover.title')}
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
            {t('cover.subtitle')}
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a
              href={`#${MAQUETADOR_STEPS_ANCHOR}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-base font-semibold transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
            >
              {t('cover.ctaPrimary')}
              <ArrowDown size={18} aria-hidden />
            </a>
            <Link
              to="/catalogo"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 py-3.5 text-base font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {t('cover.ctaSecondary')}
              <ArrowRight size={18} aria-hidden />
            </Link>
          </div>

          <p className="mt-10 border-t border-border pt-5 text-sm font-medium text-muted-foreground">
            {t('cover.fact')}
          </p>
        </div>

        <div className="lg:col-span-5">
          <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-xl">
            {loading ? (
              <Skeleton className="aspect-[4/5] w-full rounded-none" />
            ) : featured ? (
              <img
                src={featured.mockupUrl}
                alt={featured.title}
                className="aspect-[4/5] w-full object-cover object-center"
                decoding="async"
              />
            ) : (
              <div
                className="aspect-[4/5] w-full"
                style={{ backgroundColor: 'var(--muted)' }}
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
