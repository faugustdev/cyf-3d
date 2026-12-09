import { describe, it, expect } from 'vitest';
import { applyR2Design, parseR2Listing, toRelativeKey } from './r2Labels';
import type { CatalogItem } from './catalog';

/**
 * La etiqueta de cada design sale del bucket: el nombre de la carpeta ES la
 * etiqueta. La web lee ese listado del Worker `cyf-r2-labels` y lo aplica
 * encima de lo que trae la base de datos.
 */

/** Design de ejemplo, tal y como lo devuelve la base de datos. */
const DESIGN: CatalogItem = {
  id: 'e1',
  slug: 'navidad-26389',
  title: 'Grinch con vestido',
  artworkUrl: null,
  mockupUrl: 'navidad/grinch/navidad-26389.jpg',
  productId: null,
  designId: null,
  priceCents: 1200,
  sizes: ['M'],
  sortOrder: 0,
  label: 'grinch',
};

describe('toRelativeKey', () => {
  it('quita el prefijo catalog/', () => {
    expect(toRelativeKey('catalog/navidad/santa-claus/navidad-26389.jpg')).toBe(
      'navidad/santa-claus/navidad-26389.jpg',
    );
  });

  it('deja intacta una clave que no lo tiene', () => {
    expect(toRelativeKey('navidad/santa-claus/navidad-26389.jpg')).toBe(
      'navidad/santa-claus/navidad-26389.jpg',
    );
  });
});

describe('parseR2Listing', () => {
  it('convierte el árbol del Worker en designs indexados por slug', () => {
    const designs = parseR2Listing({
      tree: [
        {
          catalog: 'navidad',
          label: 'santa-claus',
          slug: 'navidad-26389',
          mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
          artworkKey: 'catalog/navidad/santa-claus/navidad-26389.png',
        },
      ],
    });

    expect(designs.get('navidad-26389')).toEqual({
      label: 'santa-claus',
      mockupUrl: 'navidad/santa-claus/navidad-26389.jpg',
      artworkUrl: 'navidad/santa-claus/navidad-26389.png',
    });
  });

  it('ignora lo que no tiene etiqueta o slug', () => {
    const designs = parseR2Listing({
      tree: [
        { slug: 'navidad-26389' },
        { label: 'santa-claus' },
        { slug: '', label: 'santa-claus' },
      ],
    });

    expect(designs.size).toBe(0);
  });

  it('aguanta una respuesta que no es un listado', () => {
    expect(parseR2Listing(null).size).toBe(0);
    expect(parseR2Listing({}).size).toBe(0);
    expect(parseR2Listing({ tree: 'nope' }).size).toBe(0);
  });
});

describe('applyR2Design', () => {
  it('manda la etiqueta y las rutas del bucket', () => {
    const designs = parseR2Listing({
      tree: [
        {
          slug: 'navidad-26389',
          label: 'santa-claus',
          mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
          artworkKey: 'catalog/navidad/santa-claus/navidad-26389.png',
        },
      ],
    });

    const applied = applyR2Design(DESIGN, designs);

    expect(applied.label).toBe('santa-claus');
    expect(applied.mockupUrl).toBe('navidad/santa-claus/navidad-26389.jpg');
    expect(applied.artworkUrl).toBe('navidad/santa-claus/navidad-26389.png');
    // El resto del design no se toca.
    expect(applied.title).toBe('Grinch con vestido');
    expect(applied.priceCents).toBe(1200);
  });

  it('un design que no está en el bucket se queda como estaba', () => {
    const designs = parseR2Listing({ tree: [] });

    expect(applyR2Design(DESIGN, designs)).toEqual(DESIGN);
  });

  it('sin listado de R2, el design se queda como estaba', () => {
    expect(applyR2Design(DESIGN, null)).toEqual(DESIGN);
  });

  it('si el bucket no tiene arte plano, el design no lo tiene', () => {
    const designs = parseR2Listing({
      tree: [
        {
          slug: 'navidad-26389',
          label: 'santa-claus',
          mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
          artworkKey: null,
        },
      ],
    });

    expect(applyR2Design({ ...DESIGN, artworkUrl: 'navidad/grinch/art/navidad-26389.png' }, designs).artworkUrl)
      .toBeNull();
  });
});
