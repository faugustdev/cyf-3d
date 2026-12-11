import { describe, it, expect } from 'vitest';
import { normalizeListing } from '../sync-catalog-labels.mjs';

/**
 * El sincronizador acepta el listado del bucket en tres formas: el árbol del
 * Worker, un listado S3 (claves u objetos con `key`) y el manifiesto. En las
 * tres, una clave es la del bucket tal cual, relativa a su raíz (`catalog/…`
 * para las fotos, `art/…` para el arte plano): no se le antepone nada.
 */
describe('normalizeListing', () => {
  it('acepta el árbol del Worker', () => {
    const listing = normalizeListing({
      tree: [
        {
          catalog: 'navidad',
          label: 'santa-claus',
          slug: 'navidad-26389',
          mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
          artworkKey: 'art/navidad/santa-claus/navidad-26389.png',
        },
      ],
    });

    expect(listing).toEqual([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
      { key: 'art/navidad/santa-claus/navidad-26389.png' },
    ]);
  });

  it('acepta una entrada del manifiesto sin anteponer catalog/', () => {
    const listing = normalizeListing([
      {
        slug: 'navidad-26389',
        mockup_url: 'catalog/navidad/santa-claus/navidad-26389.jpg',
        artwork_url: 'art/navidad/santa-claus/navidad-26389.png',
      },
    ]);

    expect(listing.map((o) => o.key)).toEqual([
      'catalog/navidad/santa-claus/navidad-26389.jpg',
      'art/navidad/santa-claus/navidad-26389.png',
    ]);
  });

  it('acepta un array de cadenas', () => {
    expect(normalizeListing(['catalog/navidad/santa-claus/navidad-26389.jpg'])).toEqual([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
    ]);
  });

  it('acepta un listado de objetos con key', () => {
    expect(
      normalizeListing([{ key: 'art/navidad/santa-claus/navidad-26389.png' }]),
    ).toEqual([{ key: 'art/navidad/santa-claus/navidad-26389.png' }]);
  });
});
