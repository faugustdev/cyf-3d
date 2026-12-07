import { describe, expect, it } from 'vitest';
import { HERO_ACTIONS, HERO_ROUTES } from './heroActions';

describe('CTA del hero', () => {
  it('el CTA primario lleva al catalogo', () => {
    expect(HERO_ACTIONS.primary.href).toBe('/catalogo');
  });
  it('el CTA secundario lleva al configurador 3D', () => {
    expect(HERO_ACTIONS.secondary.href).toBe('/configurator/franela-sencilla');
  });
  it('las rutas son las del router', () => {
    expect(HERO_ROUTES.catalog).toBe('/catalogo');
    expect(HERO_ROUTES.configurator).toBe('/configurator/franela-sencilla');
  });
});
