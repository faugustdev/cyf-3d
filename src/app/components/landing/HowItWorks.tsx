import { useTranslation } from 'react-i18next';

/** Un paso del proceso, de «Elige tu diseño» a «Lo imprimimos y te llega». */
interface HowStep {
  /** Posición del paso en el proceso (1, 2, 3). */
  position: number;
  titleKey: string;
  textKey: string;
}

const STEPS: HowStep[] = [
  { position: 1, titleKey: 'how.step1Title', textKey: 'how.step1Text' },
  { position: 2, titleKey: 'how.step2Title', textKey: 'how.step2Text' },
  { position: 3, titleKey: 'how.step3Title', textKey: 'how.step3Text' },
];

/**
 * Sección «¿Cómo funciona?».
 *
 * Tres pasos en rejilla: se apilan en móvil y pasan a tres columnas en `md`.
 * El número grande es decorativo —la lista ordenada ya comunica la posición a
 * un lector de pantalla—, así que se marca como `aria-hidden` para no repetir
 * el «1 de 3» que el navegador ya anuncia.
 *
 * La entrada de cada paso reutiliza el `fadeInUp` ya definido en `theme.css` y
 * solo se aplica con `motion-safe`: si el visitante pide menos movimiento, la
 * sección aparece estática.
 */
export function HowItWorks() {
  const { t } = useTranslation('landing');

  return (
    <section
      className="w-full bg-background px-4 py-12 sm:py-16"
      aria-labelledby="how-it-works-title"
    >
      <div className="mx-auto max-w-7xl">
        <h2
          id="how-it-works-title"
          className="text-center text-3xl font-bold text-foreground sm:text-4xl"
        >
          {t('how.title')}
        </h2>

        <ol className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {STEPS.map((step) => (
            <li
              key={step.position}
              className="rounded-2xl border border-border bg-card p-6 shadow-sm motion-safe:animate-[fadeInUp_0.5s_ease-out]"
              style={{ animationDelay: `${(step.position - 1) * 120}ms` }}
            >
              <span
                aria-hidden
                className="text-4xl font-bold"
                style={{ color: 'var(--vibrant-orange)' }}
              >
                {step.position}
              </span>
              <h3 className="mt-3 text-lg font-bold text-foreground">{t(step.titleKey)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                {t(step.textKey)}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
