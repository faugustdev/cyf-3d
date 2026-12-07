import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Sparkles, Truck } from 'lucide-react';
import type { SyntheticEvent } from 'react';
import { useFeaturedCatalog } from '../../hooks/useFeaturedCatalog';
import { HERO_ACTIONS, HERO_ROUTES } from './heroActions';
import { Skeleton } from '../ui/skeleton';

/**
 * Diseños que descarga el hero.
 *
 * El hero solo necesita el primero por `sort_order`; el total del catálogo no
 * sale de estas filas sino del recuento exacto de la consulta, así que pedir
 * una sola fila no cambia el número del CTA.
 */
const HERO_ITEM_LIMIT = 1;

/** Imagen de repuesto cuando el mockup del catálogo no carga. */
const FALLBACK_IMAGE = '/placeholder.jpg';

/**
 * Plazo de entrega, en días, de la línea de promesa.
 *
 * El negocio TODAVÍA NO CONFIRMA el plazo (spec §12): mientras sea `null` el
 * hero pinta `hero.promise` («Envíos a toda Venezuela») sin plazo, porque un
 * SLA inventado es una promesa falsa. El hueco queda listo: cuando el negocio
 * dé el número, basta con ponerlo aquí y el hero pasa a pintar
 * `hero.promiseWithDays`.
 */
const DELIVERY_DAYS: number | null = null;

/**
 * Hero de la portada.
 *
 * Sustituye al hero viejo, que tenía dos `<button>` sin `onClick` (CTA
 * muertos) y una foto de stock de Unsplash que no decía qué se vende. Ahora:
 *
 * - Los dos CTA son enlaces reales de `react-router-dom` y sus rutas salen de
 *   `heroActions.ts`, que es la fuente de verdad (y la que fija el test).
 * - El CTA primario lleva el recuento REAL del catálogo («Explorar los 292
 *   diseños»): el número viene de los datos, nunca escrito a mano.
 * - El visual es el mockup real del catálogo, no una foto de stock. Si el
 *   catálogo no está disponible, el bloque visual no se pinta y el CTA
 *   primario pasa a «Diseñar en 3D desde cero»: el hero nunca desaparece
 *   (§7 de la spec) y nunca queda pelado.
 */
export function HeroSection() {
  const { t } = useTranslation('landing');
  const { items, total, loading, error, configured } = useFeaturedCatalog(HERO_ITEM_LIMIT);

  // El catálogo no sirve para el hero si falta la base de assets, si la
  // consulta falló o si, ya cargada, no hay designs publicados. En los tres
  // casos el CTA primario pasa al configurador 3D.
  const catalogUnavailable = !configured || error || (!loading && items.length === 0);

  // `items[0]` es el primer design por `sort_order`. Su `mockupUrl` ya es la
  // URL ABSOLUTA del mockup (la capa de datos la resuelve con `catalogAsset`),
  // así que aquí no se vuelve a pasar por `catalogAsset`.
  const featured = catalogUnavailable ? undefined : items[0];

  // El esqueleto del visual solo se pinta mientras se consulta el catálogo:
  // si los assets no están configurados, ya se sabe que no habrá visual.
  const showSkeleton = loading && !catalogUnavailable;

  // Destino del CTA primario: el catálogo mientras se puede, el configurador
  // 3D cuando no hay catálogo.
  const primaryHref = catalogUnavailable ? HERO_ROUTES.configurator : HERO_ACTIONS.primary.href;

  /**
   * Etiqueta del CTA primario. El recuento es el REAL: `total` viene del
   * catálogo, así que el texto cambia con el catálogo. Sin catálogo, el CTA
   * es el de diseñar en 3D desde cero.
   */
  function primaryLabel(): string {
    if (catalogUnavailable) return t('designs.emptyCta');
    if (total > 0) return t(HERO_ACTIONS.primary.countLabelKey, { count: total });
    return t(HERO_ACTIONS.primary.labelKey);
  }

  // La promesa solo lleva plazo cuando el negocio lo ha confirmado.
  const promiseLabel =
    DELIVERY_DAYS !== null ? t('hero.promiseWithDays', { days: DELIVERY_DAYS }) : t('hero.promise');

  /**
   * Si el mockup de R2 no carga, se enseña el placeholder del repo en vez
   * del glifo de imagen rota del navegador (§7 de la spec).
   */
  function handleImageError(event: SyntheticEvent<HTMLImageElement>): void {
    const image = event.currentTarget;
    if (image.src.endsWith(FALLBACK_IMAGE)) return;
    image.src = FALLBACK_IMAGE;
  }

  return (
    <section className="w-full bg-background px-4 py-12 sm:py-16 lg:py-20" aria-labelledby="hero-title">
      <div className="mx-auto max-w-7xl">
        <div
          className={`grid items-center gap-10 md:gap-12 ${
            featured || showSkeleton ? 'md:grid-cols-2' : ''
          }`}
        >
          {/* Copy */}
          <div
            className={`space-y-5 motion-safe:animate-[fadeInUp_0.5s_ease-out] ${
              featured || showSkeleton ? 'text-center md:text-left' : 'mx-auto max-w-2xl text-center'
            }`}
          >
            <p
              className="inline-flex items-center gap-2 rounded-full bg-accent/30 px-4 py-2 text-sm font-medium sm:text-base"
              style={{ color: 'var(--vibrant-orange)' }}
            >
              <Sparkles size={18} aria-hidden />
              {t('hero.eyebrow')}
            </p>

            <h1
              id="hero-title"
              className="text-3xl font-bold leading-tight text-foreground sm:text-4xl lg:text-5xl"
            >
              {t('hero.title')}
            </h1>

            <p className="text-base text-muted-foreground sm:text-lg">{t('hero.subtitle')}</p>

            <p className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <Truck size={18} aria-hidden style={{ color: 'var(--electric-blue)' }} />
              {promiseLabel}
            </p>

            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-center md:justify-start">
              <Link
                to={primaryHref}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--vibrant-orange)] px-6 py-3.5 text-base font-bold text-[var(--dark-text)] transition-transform hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                {primaryLabel()}
              </Link>

              {/* Sin catálogo el secundario apuntaría al mismo sitio que el
                  primario: se omite en vez de duplicar el enlace. */}
              {!catalogUnavailable && (
                <Link
                  to={HERO_ACTIONS.secondary.href}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-6 py-3.5 text-base font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  {t(HERO_ACTIONS.secondary.labelKey)}
                </Link>
              )}
            </div>
          </div>

          {/* Visual: el mockup real del catálogo, nunca una foto de stock */}
          {(featured || showSkeleton) && (
            <div
              className="motion-safe:animate-[fadeInUp_0.5s_ease-out]"
              style={{ animationDelay: '120ms' }}
            >
              {featured ? (
                <figure className="overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
                  <img
                    src={featured.mockupUrl}
                    alt={featured.title}
                    className="h-[240px] w-full object-cover object-center sm:h-[340px] lg:h-[420px]"
                    onError={handleImageError}
                  />
                  <figcaption className="px-4 py-3 text-sm text-muted-foreground">
                    {featured.title}
                  </figcaption>
                </figure>
              ) : (
                <Skeleton className="h-[240px] w-full rounded-2xl sm:h-[340px] lg:h-[420px]" />
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
