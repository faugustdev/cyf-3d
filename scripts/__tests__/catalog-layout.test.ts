import { describe, it, expect } from 'vitest';
import {
  ART_ROOT,
  CATALOG_ROOT,
  baseName,
  buildCatalogKey,
  designIdFromFilename,
  designSlug,
  extensionOf,
  groupListingByEtiqueta,
  legacyKeys,
  listingWarnings,
  parseCatalogKey,
  slugifyLabel,
} from '../lib/catalog-layout.mjs';

/**
 * La convención de claves del catálogo en R2:
 *
 *   catalog/<catálogo>/<etiqueta>/<fichero>   foto de venta (mockup)
 *   art/<catálogo>/<etiqueta>/<fichero>       arte plano imprimible
 *
 * La carpeta es la etiqueta, la raíz dice el tipo de fichero (no la extensión:
 * una foto de venta puede ser PNG) y el emparejamiento es por el id del design.
 * De ella depende que la web lea las etiquetas del bucket sin que nadie las
 * escriba a mano, así que el parser es lo primero que hay que tener probado.
 */
describe('parseCatalogKey', () => {
  it('descompone una foto de venta', () => {
    expect(parseCatalogKey('catalog/navidad/santa-claus/navidad-26389.jpg')).toEqual({
      root: CATALOG_ROOT,
      catalog: 'navidad',
      label: 'santa-claus',
      kind: 'mockup',
      slug: 'navidad-26389',
      filename: 'navidad-26389.jpg',
      key: 'catalog/navidad/santa-claus/navidad-26389.jpg',
    });
  });

  it('descompone un arte plano', () => {
    const parsed = parseCatalogKey('art/navidad/santa-claus/navidad-26389.png');

    expect(parsed?.root).toBe(ART_ROOT);
    expect(parsed?.kind).toBe('artwork');
    expect(parsed?.label).toBe('santa-claus');
    expect(parsed?.slug).toBe('navidad-26389');
  });

  it('la raíz decide el tipo de fichero, no la extensión', () => {
    // Una foto de venta puede ser un PNG: en catalog/ es una foto de venta.
    expect(parseCatalogKey('catalog/navidad/santa-claus/navidad-26389.png')?.kind).toBe('mockup');
    // Y un JPG en art/ es arte plano.
    expect(parseCatalogKey('art/navidad/santa-claus/navidad-26389.jpg')?.kind).toBe('artwork');
  });

  it('da el mismo slug a la foto y al arte aunque no se llamen igual', () => {
    // Así los entrega el estudio: la foto photo_…_26389.jpg y el arte 26389.png.
    expect(
      parseCatalogKey('catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg')?.slug,
    ).toBe('navidad-26389');
    expect(parseCatalogKey('art/navidad/santa-claus/26389.png')?.slug).toBe('navidad-26389');
  });

  it('ignora las claves que no siguen la convención', () => {
    // Las generaciones anteriores.
    expect(parseCatalogKey('catalog/na/navidad-26389.jpg')).toBeNull();
    expect(parseCatalogKey('catalog/art/navidad-26389.png')).toBeNull();
    // El arte en una subcarpeta art/ dentro de la etiqueta ya no es la forma
    // canónica.
    expect(parseCatalogKey('catalog/navidad/santa-claus/art/navidad-26389.png')).toBeNull();
    expect(parseCatalogKey('catalog/navidad/santa-claus')).toBeNull();
    expect(parseCatalogKey('public/campaign/hero.jpg')).toBeNull();
    expect(parseCatalogKey('')).toBeNull();
  });

  it('deja fuera los ficheros ocultos de macOS', () => {
    // El estudio sube desde macOS: un `.DS_Store` o el doble `._foto.jpg` que
    // se colara en la subida no son un design ni una foto de venta.
    expect(parseCatalogKey('catalog/navidad/santa-claus/.DS_Store')).toBeNull();
    expect(parseCatalogKey('catalog/navidad/star-wars/._navidad-26429.jpg')).toBeNull();
    expect(parseCatalogKey('art/navidad/santa-claus/._navidad-26389.png')).toBeNull();
  });

  it('deja fuera lo que desde luego no es una imagen', () => {
    // La raíz sigue decidiendo el tipo; la extensión solo descarta lo que un
    // navegador no puede mostrar (un PSD, un fichero sin extensión).
    expect(parseCatalogKey('catalog/navidad/santa-claus/navidad-26389.psd')).toBeNull();
    expect(parseCatalogKey('catalog/navidad/santa-claus/navidad-26389')).toBeNull();
    // Y no estorba con las mayúsculas ni con un PNG en la raíz de las fotos.
    expect(parseCatalogKey('catalog/navidad/santa-claus/navidad-26389.JPG')).not.toBeNull();
    expect(parseCatalogKey('catalog/navidad/santa-claus/navidad-26389.png')).not.toBeNull();
  });

  it('tolera la barra inicial', () => {
    expect(parseCatalogKey('/catalog/navidad/santa-claus/navidad-26389.jpg')?.key).toBe(
      'catalog/navidad/santa-claus/navidad-26389.jpg',
    );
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
  it('construye las dos claves de un design, cada una en su raíz', () => {
    const mockup = buildCatalogKey({
      root: CATALOG_ROOT,
      catalog: 'navidad',
      label: 'santa-claus',
      filename: 'navidad-26389.jpg',
    });
    const artwork = buildCatalogKey({
      root: ART_ROOT,
      catalog: 'navidad',
      label: 'santa-claus',
      filename: 'navidad-26389.png',
    });

    expect(mockup).toBe('catalog/navidad/santa-claus/navidad-26389.jpg');
    expect(artwork).toBe('art/navidad/santa-claus/navidad-26389.png');
  });

  it('rechaza una raíz que no es del catálogo', () => {
    expect(() =>
      buildCatalogKey({ root: 'photos', catalog: 'navidad', label: 'santa-claus', filename: 'x.jpg' }),
    ).toThrow(/Raíz desconocida/);
  });

  it('la clave construida vuelve al mismo sitio al analizarla', () => {
    const key = buildCatalogKey({
      root: ART_ROOT,
      catalog: 'navidad',
      label: 'santa-claus',
      filename: 'navidad-26389.png',
    });

    expect(parseCatalogKey(key)).toMatchObject({ kind: 'artwork', slug: 'navidad-26389' });
  });
});

describe('groupListingByEtiqueta', () => {
  it('empareja la foto con su arte aunque estén en raíces distintas', () => {
    const grouped = groupListingByEtiqueta([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
      { key: 'art/navidad/santa-claus/navidad-26389.png' },
      { key: 'catalog/navidad/reno/navidad-26400.jpg' },
    ]);

    expect(grouped).toEqual([
      {
        catalog: 'navidad',
        label: 'santa-claus',
        slug: 'navidad-26389',
        mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
        artworkKey: 'art/navidad/santa-claus/navidad-26389.png',
      },
      {
        catalog: 'navidad',
        label: 'reno',
        slug: 'navidad-26400',
        mockupKey: 'catalog/navidad/reno/navidad-26400.jpg',
        artworkKey: null,
      },
    ]);
  });

  it('cuando hay dos fotos del mismo design, gana la que es foto de venta', () => {
    // Es el caso del arte plano que quedó subido en la raíz de las fotos: el
    // PNG no desplaza a la JPG.
    const grouped = groupListingByEtiqueta([
      { key: 'catalog/navidad/star-wars/navidad-26429.png' },
      { key: 'catalog/navidad/star-wars/navidad-26429.jpg' },
    ]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].mockupKey).toBe('catalog/navidad/star-wars/navidad-26429.jpg');
    expect(grouped[0].artworkKey).toBeNull();
  });

  it('empareja aunque el arte tenga otro nombre que su foto', () => {
    const grouped = groupListingByEtiqueta([
      { key: 'catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg' },
      { key: 'art/navidad/santa-claus/26389.png' },
    ]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].mockupKey).toBe(
      'catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg',
    );
    expect(grouped[0].artworkKey).toBe('art/navidad/santa-claus/26389.png');
  });

  it('la etiqueta es la carpeta de la foto, aunque el arte esté en otra', () => {
    const grouped = groupListingByEtiqueta([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
      { key: 'art/navidad/grinch/navidad-26389.png' },
    ]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].label).toBe('santa-claus');
    expect(grouped[0].artworkKey).toBe('art/navidad/grinch/navidad-26389.png');
  });

  it('descarta las claves que no siguen la convención', () => {
    expect(
      groupListingByEtiqueta([
        { key: 'catalog/na/navidad-26389.jpg' },
        { key: 'catalog/art/navidad-26389.png' },
      ]),
    ).toEqual([]);
  });

  it('un fichero oculto no desplaza a la foto de venta', () => {
    // `._navidad-26429.jpg` es el doble de macOS de la foto: va antes en orden
    // alfabético, así que ganaría el desempate si el parser lo dejara pasar y
    // la card mostraría una imagen rota.
    const objects = [
      { key: 'catalog/navidad/star-wars/._navidad-26429.jpg' },
      { key: 'catalog/navidad/star-wars/navidad-26429.jpg' },
    ];

    expect(groupListingByEtiqueta(objects)).toEqual([
      expect.objectContaining({
        mockupKey: 'catalog/navidad/star-wars/navidad-26429.jpg',
        artworkKey: null,
      }),
    ]);
    // Y no ensucia los avisos: no hay dos fotos, hay una foto y un fichero
    // que sobra y ya está en `legacy`.
    expect(listingWarnings(objects)).toEqual([]);
  });
});

describe('listingWarnings', () => {
  it('avisa de un arte sin foto', () => {
    expect(listingWarnings([{ key: 'art/navidad/santa-claus/navidad-26389.png' }])).toEqual([
      {
        code: 'arte-sin-foto',
        key: 'art/navidad/santa-claus/navidad-26389.png',
        slug: 'navidad-26389',
      },
    ]);
  });

  it('avisa de dos fotos del mismo design', () => {
    const avisos = listingWarnings([
      { key: 'catalog/navidad/star-wars/navidad-26429.jpg' },
      { key: 'catalog/navidad/star-wars/navidad-26429.png' },
    ]);

    expect(avisos.map((a) => a.code)).toEqual(['doble-foto', 'doble-foto']);
  });

  it('avisa cuando el arte no tiene el mismo nombre que su foto', () => {
    const avisos = listingWarnings([
      { key: 'catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg' },
      { key: 'art/navidad/santa-claus/26389.png' },
    ]);

    expect(avisos).toEqual([
      {
        code: 'nombre-distinto',
        key: 'art/navidad/santa-claus/26389.png',
        slug: 'navidad-26389',
      },
    ]);
  });

  it('avisa cuando el arte está en otra carpeta de etiqueta que su foto', () => {
    const avisos = listingWarnings([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
      { key: 'art/navidad/grinch/navidad-26389.png' },
    ]);

    expect(avisos).toEqual([
      {
        code: 'etiqueta-distinta',
        key: 'art/navidad/grinch/navidad-26389.png',
        slug: 'navidad-26389',
      },
    ]);
  });

  it('no avisa cuando todo cuadra', () => {
    expect(
      listingWarnings([
        { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
        { key: 'art/navidad/santa-claus/navidad-26389.png' },
      ]),
    ).toEqual([]);
  });
});

describe('legacyKeys', () => {
  it('lista lo que falta por mover', () => {
    const legacy = legacyKeys([
      { key: 'catalog/na/navidad-26389.jpg' },
      { key: 'catalog/navidad/santa-claus/navidad-26400.jpg' },
      { key: 'art/navidad/santa-claus/navidad-26400.png' },
    ]);

    expect(legacy).toEqual(['catalog/na/navidad-26389.jpg']);
  });

  it('lista también los ocultos y los que no son imagen', () => {
    // Que el parser los deje fuera no quiere decir que se pierdan: el informe
    // los enseña para que se sepa qué sobra en el bucket.
    expect(
      legacyKeys([
        { key: 'catalog/navidad/santa-claus/.DS_Store' },
        { key: 'catalog/navidad/santa-claus/navidad-26389.psd' },
        { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
      ]),
    ).toEqual([
      'catalog/navidad/santa-claus/.DS_Store',
      'catalog/navidad/santa-claus/navidad-26389.psd',
    ]);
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
