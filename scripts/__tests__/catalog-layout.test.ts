import { describe, it, expect } from 'vitest';
import {
  ARTWORK_SUBDIR,
  baseName,
  buildCatalogKey,
  designIdFromFilename,
  designSlug,
  extensionOf,
  groupListingByEtiqueta,
  legacyKeys,
  parseCatalogKey,
  slugifyLabel,
} from '../lib/catalog-layout.mjs';

/**
 * La convención de claves del catálogo en R2:
 *
 *   catalog/<catálogo>/<etiqueta>/<archivo>.jpg   mockup de venta
 *   catalog/<catálogo>/<etiqueta>/<archivo>.png   arte plano imprimible
 *
 * El mockup y el arte plano van en la MISMA carpeta: el estudio sube los dos
 * ficheros del design a la carpeta de su etiqueta y ya está.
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
      inSubfolder: false,
    });
  });

  it('descompone un arte plano que va junto al mockup', () => {
    const parsed = parseCatalogKey('catalog/navidad/santa-claus/navidad-26429.png');

    expect(parsed?.kind).toBe('artwork');
    expect(parsed?.label).toBe('santa-claus');
    expect(parsed?.slug).toBe('navidad-26429');
    expect(parsed?.inSubfolder).toBe(false);
  });

  it('entiende el arte plano de la subcarpeta art de la primera vez', () => {
    const parsed = parseCatalogKey(`catalog/navidad/santa-claus/${ARTWORK_SUBDIR}/navidad-26389.png`);

    expect(parsed?.kind).toBe('artwork');
    expect(parsed?.label).toBe('santa-claus');
    expect(parsed?.slug).toBe('navidad-26389');
    expect(parsed?.inSubfolder).toBe(true);
  });

  it('empareja mockup y arte plano aunque no se llamen igual', () => {
    // Así llegan del estudio: la foto se llama photo_..._26389.jpg y el arte
    // plano 26389.png. Son el mismo design.
    const mockup = parseCatalogKey('catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg');
    const artwork = parseCatalogKey('catalog/navidad/santa-claus/26389.png');

    expect(mockup?.slug).toBe('navidad-26389');
    expect(artwork?.slug).toBe('navidad-26389');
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

  it('ignora las extensiones que no son de un asset del catálogo', () => {
    expect(parseCatalogKey('catalog/navidad/santa-claus/informe.pdf')).toBeNull();
  });
});

describe('designIdFromFilename', () => {
  it('saca el id del final del nombre', () => {
    expect(designIdFromFilename('photo_2026-10-05_06-33-34_26389.jpg')).toBe('26389');
    expect(designIdFromFilename('26389.png')).toBe('26389');
    expect(designIdFromFilename('navidad-26429.png')).toBe('26429');
    expect(designIdFromFilename('photo_2026-11-11_11-37-45_27088 (1).jpg')).toBe('27088');
  });

  it('devuelve null cuando el nombre no acaba en número', () => {
    expect(designIdFromFilename('diseño especial.jpg')).toBeNull();
  });
});

describe('designSlug', () => {
  it('deriva el slug del catálogo y el id', () => {
    expect(designSlug('navidad', 'photo_2026-10-05_06-33-34_26389.jpg')).toBe('navidad-26389');
    expect(designSlug('navidad', '26389.png')).toBe('navidad-26389');
  });

  it('cae en el nombre si no hay id', () => {
    expect(designSlug('navidad', 'diseño especial.jpg')).toBe('navidad-diseno-especial');
  });
});

describe('buildCatalogKey', () => {
  it('construye las dos claves de un design en la misma carpeta', () => {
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
      filename: 'navidad-26429.png',
    });

    expect(mockup).toBe('catalog/navidad/santa-claus/navidad-26389.jpg');
    expect(artwork).toBe('catalog/navidad/santa-claus/navidad-26429.png');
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
      { key: 'catalog/navidad/santa-claus/navidad-26389.png' },
      { key: 'catalog/navidad/reno/navidad-26400.jpg' },
    ]);

    expect(grouped).toHaveLength(2);
    expect(grouped[0]).toEqual({
      catalog: 'navidad',
      label: 'santa-claus',
      slug: 'navidad-26389',
      mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
      artworkKey: 'catalog/navidad/santa-claus/navidad-26389.png',
    });
    // Un design sin arte plano sigue en el listado, con artworkKey null.
    expect(grouped[1].artworkKey).toBeNull();
  });

  it('empareja aunque el arte plano tenga otro nombre', () => {
    const grouped = groupListingByEtiqueta([
      { key: 'catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg' },
      { key: 'catalog/navidad/santa-claus/26389.png' },
    ]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].mockupKey).toBe(
      'catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg',
    );
    expect(grouped[0].artworkKey).toBe('catalog/navidad/santa-claus/26389.png');
  });

  it('si el arte está en los dos sitios, gana el que va plano', () => {
    const grouped = groupListingByEtiqueta([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
      { key: `catalog/navidad/santa-claus/${ARTWORK_SUBDIR}/navidad-26389.png` },
      { key: 'catalog/navidad/santa-claus/navidad-26389.png' },
    ]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].artworkKey).toBe('catalog/navidad/santa-claus/navidad-26389.png');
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

describe('extensionOf', () => {
  it('devuelve la extensión en minúsculas', () => {
    expect(extensionOf('navidad-26389.JPG')).toBe('.jpg');
    expect(extensionOf('navidad-26389.png')).toBe('.png');
    expect(extensionOf('navidad-26389')).toBe('');
  });
});
