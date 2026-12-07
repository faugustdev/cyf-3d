import { describe, expect, it } from 'vitest';
import { catalogCode, catalogPriceLabel } from './catalogCode';

describe('catalogCode', () => {
  it('deriva el codigo corto del slug de navidad', () => {
    expect(catalogCode('navidad-26389')).toBe('NA-26389');
  });
  it('no rompe con un slug sin prefijo numerico', () => {
    expect(catalogCode('navidad')).toBe('NA');
  });
});

describe('catalogPriceLabel', () => {
  it('formatea los centavos como dolares', () => {
    expect(catalogPriceLabel(2000)).toBe('Desde $20,00');
  });
  it('devuelve null cuando no hay precio, no un cero', () => {
    expect(catalogPriceLabel(null)).toBeNull();
  });
});
