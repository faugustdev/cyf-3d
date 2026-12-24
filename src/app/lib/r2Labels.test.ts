import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import type { CatalogItem } from './catalog';

/**
 * La etiqueta de cada design sale del bucket: el nombre de la carpeta ES la
 * etiqueta. La web lee ese listado del Worker `cyf-r2-labels` y lo aplica
 * encima de lo que trae la base de datos.
 *
 * El Worker devuelve claves del bucket (`catalog/…`, `art/…`), y la web espera
 * URLs absolutas: resolverlas es trabajo de este módulo. Si las copiara tal
 * cual, las imágenes del catálogo se romperían en cuanto el Worker se activara.
 */

const BASE = 'https://cdn.cyfcustom.site';

/** Design de ejemplo, tal y como lo devuelve la base de datos. */
const DESIGN: CatalogItem = {
  id: 'e1',
  slug: 'navidad-26389',
  title: 'Grinch con vestido',
  artworkUrl: null,
  mockupUrl: `${BASE}/catalog/navidad/grinch/navidad-26389.jpg`,
  productId: null,
  designId: null,
  priceCents: 1200,
  sizes: ['M'],
  sortOrder: 0,
  label: 'grinch',
};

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

/** Importa el módulo con el entorno ya preparado: lee las variables al cargar. */
async function importR2Labels() {
  vi.resetModules();
  return import('./r2Labels');
}

beforeEach(() => {
  vi.stubEnv('VITE_CATALOG_ASSET_BASE', BASE);
  vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('parseR2Listing', () => {
  it('convierte el árbol del Worker en designs indexados por slug', async () => {
    const { parseR2Listing } = await importR2Labels();

    expect(parseR2Listing(ARBOL).get('navidad-26389')).toEqual({
      label: 'santa-claus',
      mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
      artworkKey: 'art/navidad/santa-claus/navidad-26389.png',
    });
  });

  it('ignora lo que no tiene etiqueta o slug', async () => {
    const { parseR2Listing } = await importR2Labels();

    const designs = parseR2Listing({
      tree: [{ slug: 'navidad-26389' }, { label: 'santa-claus' }, { slug: '', label: 'santa-claus' }],
    });

    expect(designs.size).toBe(0);
  });

  it('aguanta una respuesta que no es un listado', async () => {
    const { parseR2Listing } = await importR2Labels();

    expect(parseR2Listing(null).size).toBe(0);
    expect(parseR2Listing({}).size).toBe(0);
    expect(parseR2Listing({ tree: 'nope' }).size).toBe(0);
  });
});

describe('applyR2Design', () => {
  it('manda la etiqueta del bucket y resuelve sus claves como URLs absolutas', async () => {
    const { applyR2Design, parseR2Listing } = await importR2Labels();

    const applied = applyR2Design(DESIGN, parseR2Listing(ARBOL));

    expect(applied.label).toBe('santa-claus');
    expect(applied.mockupUrl).toBe(
      `${BASE}/catalog/navidad/santa-claus/navidad-26389.jpg`,
    );
    expect(applied.artworkUrl).toBe(`${BASE}/art/navidad/santa-claus/navidad-26389.png`);
    // El resto del design no se toca.
    expect(applied.title).toBe('Grinch con vestido');
    expect(applied.priceCents).toBe(1200);
  });

  it('las URLs llevan la versión de los assets', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '3');
    const { applyR2Design, parseR2Listing } = await importR2Labels();

    const applied = applyR2Design(DESIGN, parseR2Listing(ARBOL));

    expect(applied.mockupUrl).toBe(
      `${BASE}/catalog/navidad/santa-claus/navidad-26389.jpg?v=3`,
    );
    expect(applied.artworkUrl).toBe(`${BASE}/art/navidad/santa-claus/navidad-26389.png?v=3`);
  });

  it('un design que no está en el bucket se queda como estaba', async () => {
    const { applyR2Design, parseR2Listing } = await importR2Labels();

    // Un listado vacío no borra nada: la base de datos hace de respaldo.
    expect(applyR2Design(DESIGN, parseR2Listing({ tree: [] }))).toEqual(DESIGN);
  });

  it('sin listado de R2, el design se queda como estaba', async () => {
    const { applyR2Design } = await importR2Labels();

    expect(applyR2Design(DESIGN, null)).toEqual(DESIGN);
  });

  it('si el bucket no tiene arte plano, el design no lo tiene', async () => {
    const { applyR2Design, parseR2Listing } = await importR2Labels();

    const conArte: CatalogItem = { ...DESIGN, artworkUrl: `${BASE}/art/navidad/grinch/x.png` };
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

    expect(applyR2Design(conArte, designs).artworkUrl).toBeNull();
  });
});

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
