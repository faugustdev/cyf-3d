import { useTranslation } from 'react-i18next';
import { ArrowDown } from 'lucide-react';
import { useFeaturedCatalog } from '../../hooks/useFeaturedCatalog';
import { Skeleton } from '../ui/skeleton';

/** Dos designs: uno para cada camino. */
const PATHS_ITEM_LIMIT = 2;

/**
 * Los dos caminos de entrada.
 *
 * La misma herramienta se llega por los dos lados — primero la prenda o
 * primero el diseño — y la diferencia solo es por dónde se empieza. Las dos
 * puertas llevan a su paso del recorrido, así que nadie elige un camino
 * muerto: elige por dónde entrar y sigue.
 */
export function MaquetadorPaths() {
  const { t } = useTranslation('maquetador');
  const { items, loading } = useFeaturedCatalog(PATHS_ITEM_LIMIT);

  const [porPrenda, porDiseno] = items;

  return (
    <section
      className="w-full bg-card px-4 py-16 sm:py-20"
      aria-labelledby="maquetador-paths-title"
    >
      <div className="mx-auto max-w-7xl">
        <h2
          id="maquetador-paths-title"
          className="text-center text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
        >
          {t('paths.title')}
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-base text-muted-foreground">
          {t('paths.subtitle')}
        </p>

        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <article className="group flex flex-col overflow-hidden rounded-3xl border border-border bg-background">
            <div className="overflow-hidden">
              {loading ? (
                <Skeleton className="aspect-[16/10] w-full rounded-none" />
              ) : porPrenda ? (
                <img
                  src={porPrenda.mockupUrl}
                  alt={porPrenda.title}
                  className="aspect-[16/10] w-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.03]"
                  decoding="async"
                />
              ) : (
                <div className="aspect-[16/10] w-full" style={{ backgroundColor: 'var(--muted)' }} />
              )}
            </div>
            <div className="flex flex-1 flex-col p-7">
              <h3 className="text-xl font-bold text-foreground sm:text-2xl">
                {t('paths.garmentTitle')}
              </h3>
              <p className="mt-3 flex-1 text-base leading-relaxed text-muted-foreground">
                {t('paths.garmentText')}
              </p>
              <a
                href="#paso-prenda"
                className="mt-7 inline-flex w-fit items-center gap-2 rounded-xl px-5 py-3 font-semibold transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
              >
                {t('paths.garmentCta')}
                <ArrowDown size={18} aria-hidden />
              </a>
            </div>
          </article>

          <article className="group flex flex-col overflow-hidden rounded-3xl border border-border bg-background">
            <div className="overflow-hidden">
              {loading ? (
                <Skeleton className="aspect-[16/10] w-full rounded-none" />
              ) : porDiseno ? (
                <img
                  src={porDiseno.mockupUrl}
                  alt={porDiseno.title}
                  className="aspect-[16/10] w-full scale-[1.45] object-cover object-[center_28%] transition-transform duration-500 group-hover:scale-[1.55]"
                  decoding="async"
                />
              ) : (
                <div className="aspect-[16/10] w-full" style={{ backgroundColor: 'var(--muted)' }} />
              )}
            </div>
            <div className="flex flex-1 flex-col p-7">
              <h3 className="text-xl font-bold text-foreground sm:text-2xl">
                {t('paths.designTitle')}
              </h3>
              <p className="mt-3 flex-1 text-base leading-relaxed text-muted-foreground">
                {t('paths.designText')}
              </p>
              <a
                href="#paso-disenos"
                className="mt-7 inline-flex w-fit items-center gap-2 rounded-xl px-5 py-3 font-semibold transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
              >
                {t('paths.designCta')}
                <ArrowDown size={18} aria-hidden />
              </a>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
