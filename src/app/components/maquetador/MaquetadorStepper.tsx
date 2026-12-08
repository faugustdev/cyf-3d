import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAQUETADOR_STEPS, MAQUETADOR_STEPS_ANCHOR, type MaquetadorStepId } from './maquetadorSteps';
import { useIsDesktop } from './useIsDesktop';
import { MaquetadorDesignsPanel } from './panels/MaquetadorDesignsPanel';
import { MaquetadorGarmentPanel } from './panels/MaquetadorGarmentPanel';
import { MaquetadorCanvasPanel } from './panels/MaquetadorCanvasPanel';
import { MaquetadorOrderPanel } from './panels/MaquetadorOrderPanel';

/**
 * Recorrido del maquetador en cuatro pasos, en una sola página.
 *
 * En escritorio el panel vive en una columna pegajosa y el texto se
 * desplaza: al bajar, el paso activo cambia. En móvil no hay columna
 * pegajosa —sería una caja estrecha— y cada paso lleva su panel debajo.
 *
 * El paso activo lo decide un `IntersectionObserver` sobre una banda fina en
 * el centro de la pantalla: es el punto que el visitante está leyendo, no el
 * que ha entrado en pantalla por arriba. No hay scroll-jacking: el scroll es
 * el de siempre, solo cambia qué panel se ve.
 *
 * En escritorio se monta SOLO el panel activo. El lienzo de Fabric se
 * recrearía al cambiar de paso, pero la maqueta no se pierde: vive en
 * `layersAtom`, que es de donde el editor la reconstruye.
 */
export function MaquetadorStepper() {
  const { t } = useTranslation('maquetador');
  const isDesktop = useIsDesktop();
  const [activeId, setActiveId] = useState<MaquetadorStepId>('disenos');
  const articlesRef = useRef<Partial<Record<MaquetadorStepId, HTMLElement | null>>>({});

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = entry.target.getAttribute('data-step') as MaquetadorStepId | null;
          if (id) setActiveId(id);
        }
      },
      // Una banda de un 5% de alto, justo sobre el centro de la pantalla.
      { rootMargin: '-45% 0px -50% 0px', threshold: 0 },
    );

    for (const step of MAQUETADOR_STEPS) {
      const element = articlesRef.current[step.id];
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);

  const scrollToStep = useCallback((id: MaquetadorStepId) => {
    const element = articlesRef.current[id];
    if (!element) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);

  const renderPanel = (id: MaquetadorStepId) => {
    switch (id) {
      case 'disenos':
        return <MaquetadorDesignsPanel />;
      case 'prenda':
        return <MaquetadorGarmentPanel />;
      case 'maqueta':
        return <MaquetadorCanvasPanel />;
      case 'pide':
        return <MaquetadorOrderPanel />;
    }
  };

  return (
    <section
      id={MAQUETADOR_STEPS_ANCHOR}
      className="w-full bg-background px-4 py-16 sm:py-20"
      aria-labelledby="maquetador-steps-title"
    >
      <div className="mx-auto max-w-7xl">
        <h2
          id="maquetador-steps-title"
          className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
        >
          {t('steps.title')}
        </h2>
        <p className="mt-3 text-base text-muted-foreground">{t('steps.subtitle')}</p>

        <div className="mt-12 lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:gap-16">
          {/* Columna del texto: el riel de progreso y los cuatro pasos. */}
          <div>
            {/* El riel es pegajoso: necesita fondo propio, o el texto del
                paso se ve por detrás al desplazarse. */}
            <nav
              aria-label={t('steps.railLabel')}
              className="bg-background py-2 lg:sticky lg:top-24 lg:z-10"
            >
              <ol className="flex flex-wrap gap-2 lg:mb-8 lg:flex-col lg:gap-1.5">
                {MAQUETADOR_STEPS.map((step, index) => {
                  const activo = activeId === step.id;
                  return (
                    <li key={step.id}>
                      <button
                        type="button"
                        aria-current={activo ? 'step' : undefined}
                        onClick={() => scrollToStep(step.id)}
                        className="flex items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        style={{ color: activo ? 'var(--foreground)' : 'var(--muted-foreground)' }}
                      >
                        <span
                          aria-hidden
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors"
                          style={{
                            backgroundColor: activo ? 'var(--primary)' : 'var(--muted)',
                            color: activo ? 'var(--primary-foreground)' : 'var(--muted-foreground)',
                          }}
                        >
                          {index + 1}
                        </span>
                        <span className="whitespace-nowrap">{t(step.titleKey)}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            {MAQUETADOR_STEPS.map((step) => (
              <article
                key={step.id}
                id={`paso-${step.id}`}
                data-step={step.id}
                ref={(element) => {
                  articlesRef.current[step.id] = element;
                }}
                className="scroll-mt-28 border-t border-border py-12 first:border-t-0 first:pt-0 lg:min-h-[70vh] lg:py-20"
              >
                <h3 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  {t(step.titleKey)}
                </h3>
                <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
                  {t(step.textKey)}
                </p>
                {!isDesktop && (
                  <div className="mt-7 rounded-3xl border border-border bg-card p-5">
                    {renderPanel(step.id)}
                  </div>
                )}
              </article>
            ))}

            {/* Holgura al final de la columna del texto: sin ella, el panel
                pegajoso se queda sin recorrido en el último paso y sube con
                el texto, dejando el paso a medias. */}
            <div aria-hidden className="hidden lg:block lg:h-[45vh]" />
          </div>

          {/* Panel pegajoso: en escritorio muestra el paso activo. */}
          {isDesktop && (
            <div className="hidden lg:block lg:sticky lg:top-24 lg:h-[calc(100vh-8rem)] lg:self-start">
              <div
                key={activeId}
                className="h-full overflow-hidden rounded-3xl border border-border bg-card p-7 shadow-sm motion-safe:animate-[fadeInUp_0.35s_ease-out]"
              >
                {renderPanel(activeId)}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
