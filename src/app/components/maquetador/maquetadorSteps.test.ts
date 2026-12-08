import { describe, it, expect } from 'vitest';
import maquetador from '../../../i18n/locales/es/maquetador.json';
import {
  MAQUETADOR_STEPS,
  MAQUETADOR_STEPS_ANCHOR,
  type MaquetadorStepId,
} from './maquetadorSteps';

/** Lee una clave con puntos en el namespace del maquetador. */
function leer(clave: string): unknown {
  return clave.split('.').reduce<unknown>((valor, parte) => {
    if (valor && typeof valor === 'object' && parte in (valor as Record<string, unknown>)) {
      return (valor as Record<string, unknown>)[parte];
    }
    return undefined;
  }, maquetador);
}

describe('recorrido del maquetador', () => {
  it('son cuatro pasos con identificador único', () => {
    expect(MAQUETADOR_STEPS).toHaveLength(4);
    const ids = MAQUETADOR_STEPS.map((paso) => paso.id);
    expect(new Set(ids).size).toBe(4);
  });

  it('cada paso tiene su título y su texto en el namespace', () => {
    for (const paso of MAQUETADOR_STEPS) {
      expect(typeof leer(paso.titleKey)).toBe('string');
      expect(typeof leer(paso.textKey)).toBe('string');
    }
  });

  it('el texto de cada paso no está vacío', () => {
    for (const paso of MAQUETADOR_STEPS) {
      expect(String(leer(paso.textKey)).trim().length).toBeGreaterThan(20);
    }
  });

  it('los identificadores son los que usa el DOM para|data-step|', () => {
    const esperados: MaquetadorStepId[] = ['disenos', 'prenda', 'maqueta', 'pide'];
    expect(MAQUETADOR_STEPS.map((paso) => paso.id)).toEqual(esperados);
  });

  it('el ancla del recorrido es la que enlaza la portada y el cierre', () => {
    expect(MAQUETADOR_STEPS_ANCHOR).toBe('como-funciona');
  });
});
