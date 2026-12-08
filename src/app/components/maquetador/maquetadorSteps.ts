/**
 * Los cuatro pasos del maquetador.
 *
 * El recorrido es UNO: la portada y los dos caminos explican, y a partir de
 * ahí un único desplazamiento va cambiando de paso. Cada paso tiene su
 * panel —la pieza real de la herramienta— y su texto.
 *
 * Los identificadores son los mismos que usan los `data-step` del DOM, así
 * que el riel de progreso y el IntersectionObserver hablan el mismo idioma.
 */
export type MaquetadorStepId = 'disenos' | 'prenda' | 'maqueta' | 'pide';

export interface MaquetadorStep {
  id: MaquetadorStepId;
  /** Clave del título en el namespace `maquetador`. */
  titleKey: string;
  /** Clave del texto en el namespace `maquetador`. */
  textKey: string;
}

export const MAQUETADOR_STEPS: MaquetadorStep[] = [
  { id: 'disenos', titleKey: 'steps.disenos.title', textKey: 'steps.disenos.text' },
  { id: 'prenda', titleKey: 'steps.prenda.title', textKey: 'steps.prenda.text' },
  { id: 'maqueta', titleKey: 'steps.maqueta.title', textKey: 'steps.maqueta.text' },
  { id: 'pide', titleKey: 'steps.pide.title', textKey: 'steps.pide.text' },
];

/** Anchor del bloque del stepper: la portada y el CTA final apuntan aquí. */
export const MAQUETADOR_STEPS_ANCHOR = 'como-funciona';
