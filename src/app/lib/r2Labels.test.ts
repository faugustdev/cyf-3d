import { describe, it, expect, vi } from 'vitest';

/**
 * El árbol del bucket llega del Worker `cyf-r2-labels` y es la fuente de la
 * lista pública del catálogo: cada entrada es un design con su etiqueta (el
 * nombre de la carpeta) y sus claves (la foto de venta y el arte plano).
 *
 * Aquí solo se valida y se normaliza lo que llega; unirlo con la base de datos
 * es trabajo de `bucketCatalog.ts`.
 */

/** Respuesta del Worker con un design que tiene foto y arte plano. */
const ARBOL = {
  tree: [
    {
      catalog: 'navidad',
      label: 'santa-claus',
      slug: 'navidad-26389',
      mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
      artworkKey: 'art/navidad/santa-claus/navidad-26389.png',
    },
  ],
};

/** Importa el módulo desde cero: el resto de tests comparte el mismo módulo. */
async function importR2Labels() {
  vi.resetModules();
  return import('./r2Labels');
}

describe('parseBucketListing', () => {
  it('convierte el árbol del Worker en una lista de designs', async () => {
    const { parseBucketListing } = await importR2Labels();

    expect(parseBucketListing(ARBOL)).toEqual([
      {
        catalog: 'navidad',
        label: 'santa-claus',
        slug: 'navidad-26389',
        mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
        artworkKey: 'art/navidad/santa-claus/navidad-26389.png',
      },
    ]);
  });

  it('descarta las entradas sin slug o sin etiqueta', async () => {
    const { parseBucketListing } = await importR2Labels();

    expect(
      parseBucketListing({
        tree: [
          { slug: 'navidad-26389' },
          { label: 'santa-claus' },
          { slug: '', label: 'santa-claus' },
          null,
        ],
      }),
    ).toEqual([]);
  });

  it('un arte sin foto se queda en la lista, con mockupKey null', async () => {
    const { parseBucketListing } = await importR2Labels();

    const designs = parseBucketListing({
      tree: [
        {
          catalog: 'navidad',
          label: 'grinch',
          slug: 'navidad-01',
          mockupKey: null,
          artworkKey: 'art/navidad/grinch/grinch 9-01.png',
        },
      ],
    });

    expect(designs[0]?.mockupKey).toBeNull();
    expect(designs[0]?.artworkKey).toBe('art/navidad/grinch/grinch 9-01.png');
  });

  it('las claves que faltan son null y el catálogo vacío es cadena vacía', async () => {
    const { parseBucketListing } = await importR2Labels();

    expect(parseBucketListing({ tree: [{ slug: 'navidad-1', label: 'grinch' }] })).toEqual([
      { catalog: '', label: 'grinch', slug: 'navidad-1', mockupKey: null, artworkKey: null },
    ]);
  });

  it('lanza si la respuesta no es un listado', async () => {
    const { parseBucketListing } = await importR2Labels();

    expect(() => parseBucketListing(null)).toThrow(/listado/i);
    expect(() => parseBucketListing({})).toThrow(/listado/i);
    expect(() => parseBucketListing({ tree: 'nope' })).toThrow(/listado/i);
  });
});
