import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HERO_ROUTES } from './heroActions';

/**
 * Banda de cierre de la portada.
 *
 * Repite el CTA principal del hero al final de la página, para quien llega
 * al final sin haber pulsado nada. El destino sale de `heroActions.ts` —la
 * misma fuente de verdad que el hero— y el enlace es real: un CTA sin
 * destino es un CTA decorativo, que es el bug que motivó este trabajo.
 */
export function FinalCta() {
  const { t } = useTranslation('landing');

  return (
    <section className="w-full bg-card px-4 py-14 sm:py-20" aria-labelledby="final-cta-title">
      <div className="mx-auto max-w-3xl text-center">
        <h2 id="final-cta-title" className="text-3xl font-bold text-foreground sm:text-4xl">
          {t('finalCta.title')}
        </h2>

        <p className="mt-3 text-base text-muted-foreground sm:text-lg">{t('finalCta.text')}</p>

        <div className="mt-8">
          <Link
            to={HERO_ROUTES.catalog}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--vibrant-orange)] px-7 py-3.5 text-base font-bold text-[var(--dark-text)] transition-transform hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t('finalCta.button')}
          </Link>
        </div>
      </div>
    </section>
  );
}
