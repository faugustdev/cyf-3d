import { describe, it, expect } from 'vitest';
import {
  ARTWORK_SUBDIR,
  baseName,
  buildCatalogKey,
  groupListingByEtiqueta,
  legacyKeys,
  parseCatalogKey,
  slugifyLabel,
} from '../lib/catalog-layout.mjs';

/**
 * La convención de claves del catálogo en R2:
 *
 *   catalog/<catálogo>/<etiqueta>/<archivo>.jpg      mockup
 *   catalog/<catálogo>/<etiqueta>/art/<archivo>.png   arte plano
 *
 * De ella depende que la web lea las etiquetas del bucket sin que nadie las
 * escriba a mano, así que el parser es lo primero que hay que tener probado.
 */
describe('parseCatalogKey', () => {
  it('descompone un mockup', () => {
    const parsed = parseCatalogKey('catalog/navidad/santa-claus/navidad-26389.jpg');

    expect(parsed).toEqual({
      catalog: 'navidad',
      label: 'santa-claus',
      kind: 'mockup',
      slug: 'navidad-26389',
      filename: 'navidad-26389.jpg',
      key: 'catalog/navidad/santa-claus/navidad-26389.jpg',
    });
  });

  it('descompone un arte plano (subcarpeta art)', () => {
    const parsed = parseCatalogKey('catalog/navidad/santa-claus/art/navidad-26389.png');

    expect(parsed?.kind).toBe('artwork');
    expect(parsed?.label).toBe('santa-claus');
    expect(parsed?.slug).toBe('navidad-26389');
  });

  it('ignora las claves de la generación anterior', () => {
    // Las que hay que mover: no siguen la convención.
    expect(parseCatalogKey('catalog/na/navidad-26389.jpg')).toBeNull();
    expect(parseCatalogKey('catalog/art/navidad-26389.png')).toBeNull();
  });

  it('ignora lo que no es del catálogo', () => {
    expect(parseCatalogKey('public/campaign/hero.jpg')).toBeNull();
    expect(parseCatalogKey('catalog/navidad/santa-claus')).toBeNull();
    expect(parseCatalogKey('')).toBeNull();
  });
});

describe('buildCatalogKey', () => {
  it('construye las dos claves de un design', () => {
    const mockup = buildCatalogKey({
      catalog: 'navidad',
      label: 'santa-claus',
      kind: 'mockup',
      filename: 'navidad-26389.jpg',
    });
    const artwork = buildCatalogKey({
      catalog: 'navidad',
      label: 'santa-claus',
      kind: 'artwork',
      filename: 'navidad-26389.png',
    });

    expect(mockup).toBe('catalog/navidad/santa-claus/navidad-26389.jpg');
    expect(artwork).toBe(`catalog/navidad/santa-claus/${ARTWORK_SUBDIR}/navidad-26389.png`);
  });

  it('la clave construida vuelve al mismo sitio al analizarla', () => {
    const key = buildCatalogKey({
      catalog: 'navidad',
      label: 'santa-claus',
      kind: 'artwork',
      filename: 'navidad-26389.png',
    });

    expect(parseCatalogKey(key)?.slug).toBe('navidad-26389');
  });
});

describe('groupListingByEtiqueta', () => {
  it('agrupa por etiqueta y empareja mockup con arte plano', () => {
    const grouped = groupListingByEtiqueta([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
      { key: 'catalog/navidad/santa-claus/art/navidad-26389.png' },
      { key: 'catalog/navidad/reno/navidad-26400.jpg' },
    ]);

    expect(grouped).toHaveLength(2);
    expect(grouped[0]).toEqual({
      catalog: 'navidad',
      label: 'santa-claus',
      slug: 'navidad-26389',
      mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
      artworkKey: 'catalog/navidad/santa-claus/art/navidad-26389.png',
    });
    // Un design sin arte plano sigue en el listado, con artworkKey null.
    expect(grouped[1].artworkKey).toBeNull();
  });

  it('descarta las claves que no siguen la convención', () => {
    expect(
      groupListingByEtiqueta([
        { key: 'catalog/na/navidad-26389.jpg' },
        { key: 'catalog/art/navidad-26389.png' },
      ]),
    ).toEqual([]);
  });
});

describe('legacyKeys', () => {
  it('lista lo que falta por mover', () => {
    const legacy = legacyKeys([
      { key: 'catalog/na/navidad-26389.jpg' },
      { key: 'catalog/navidad/santa-claus/navidad-26400.jpg' },
    ]);

    expect(legacy).toEqual(['catalog/na/navidad-26389.jpg']);
  });
});

describe('slugifyLabel', () => {
  it('convierte un nombre visible en nombre de carpeta', () => {
    expect(slugifyLabel('Año Nuevo')).toBe('ano-nuevo');
    expect(slugifyLabel('Feliz Navidad!')).toBe('feliz-navidad');
    expect(slugifyLabel('  Santa Claus  ')).toBe('santa-claus');
  });
});

describe('baseName', () => {
  it('quita la extensión', () => {
    expect(baseName('navidad-26389.jpg')).toBe('navidad-26389');
    expect(baseName('navidad-26389.png')).toBe('navidad-26389');
  });
});
