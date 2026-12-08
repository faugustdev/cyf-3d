import { useTranslation } from 'react-i18next';
import { ArrowUp } from 'lucide-react';
import { MAQUETADOR_STEPS_ANCHOR } from './maquetadorSteps';

/**
 * Cierre de la página del maquetador.
 *
 * Repite el punto de entrada al recorrido: quien llega al final sin haber
 * dibujado nada tiene aquí el mismo botón que tenía arriba. Sin urgencia y
 * sin oferta: la herramienta se explica con lo que hace, no con un descuento.
 */
export function MaquetadorFooterCta() {
  const { t } = useTranslation('maquetador');

  return (
    <section className="w-full bg-card px-4 py-16 sm:py-20" aria-labelledby="maquetador-cta-title">
      <div className="mx-auto max-w-3xl text-center">
        <h2
          id="maquetador-cta-title"
          className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
        >
          {t('footer.title')}
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted-foreground">
          {t('footer.text')}
        </p>
        <a
          href={`#${MAQUETADOR_STEPS_ANCHOR}`}
          className="mt-8 inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-base font-semibold transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
        >
          {t('footer.cta')}
          <ArrowUp size={18} aria-hidden />
        </a>
      </div>
    </section>
  );
}
