import { describe, expect, it } from 'vitest';
import { catalogCode, catalogPriceUsd } from './catalogCode';

describe('catalogCode', () => {
  it('deriva el codigo corto del slug de navidad', () => {
    expect(catalogCode('navidad-26389')).toBe('NA-26389');
  });
  it('no rompe con un slug sin prefijo numerico', () => {
    expect(catalogCode('navidad')).toBe('NA');
  });
});

describe('catalogPriceUsd', () => {
  it('convierte los centavos a dolares', () => {
    expect(catalogPriceUsd(2000)).toBe(20);
  });
  it('devuelve null cuando no hay precio, no un cero', () => {
    expect(catalogPriceUsd(null)).toBeNull();
  });
  it('devuelve null cuando el precio es cero', () => {
    expect(catalogPriceUsd(0)).toBeNull();
  });
});
