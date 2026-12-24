import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import type { CatalogItem } from './catalog';
import type { BucketDesignConFoto } from './bucketCatalog';
import type { BucketDesign } from './r2Labels';

/**
 * La lista pública del catálogo se construye aquí: el árbol del bucket dice
 * qué designs existen y `catalog_items` solo los enriquece (título, precio,
 * tallas, categoría). Lo que no tiene foto en el bucket no se enseña, y lo que
 * no tiene fila se enseña con un título derivado y sin precio.
 */

const BASE = 'https://cdn.cyfcustom.site';

/** Fila de ejemplo, ya mapeada a `CatalogItem`. */
const FILA: CatalogItem = {
  id: 'i-1',
  slug: 'navidad-10',
  title: 'Grinch con vestido',
  artworkUrl: `${BASE}/catalog/art/otra.png`,
  mockupUrl: `${BASE}/catalog/vieja/10.jpg`,
  productId: 'p-1',
  designId: 'd-1',
  priceCents: 1200,
  sizes: ['M', 'L'],
  sortOrder: 3,
  label: 'otra-etiqueta',
  categorySlug: 'regalos',
  categoryName: 'Regalos',
};

/** Design del bucket con foto de venta y arte plano. */
const CON_FOTO: BucketDesignConFoto = {
  catalog: 'navidad',
  label: 'grinch',
  slug: 'navidad-10',
  mockupKey: 'catalog/navidad/grinch/10.png',
  artworkKey: 'art/navidad/grinch/10.png',
};

/** El mismo design con cambios, sin garantizar que tenga foto. */
function design(over: Partial<BucketDesign>): BucketDesign {
  return { ...CON_FOTO, ...over };
}

/** El mismo design con cambios, siempre con foto. */
function conFoto(over: Partial<BucketDesign> = {}): BucketDesignConFoto {
  return { ...CON_FOTO, ...over, mockupKey: CON_FOTO.mockupKey };
}

/** Importa el módulo con la base de assets fijada: la lee al cargar. */
async function importBucketCatalog() {
  vi.resetModules();
  return import('./bucketCatalog');
}

beforeEach(() => {
  vi.stubEnv('VITE_CATALOG_ASSET_BASE', BASE);
  vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('bucketDesignToItem', () => {
  it('con fila, manda el bucket en etiqueta y rutas y la fila en lo demás', async () => {
    const { bucketDesignToItem } = await importBucketCatalog();

    const item = bucketDesignToItem(CON_FOTO, FILA);

    expect(item.label).toBe('grinch');
    expect(item.mockupUrl).toBe(`${BASE}/catalog/navidad/grinch/10.png`);
    expect(item.artworkUrl).toBe(`${BASE}/art/navidad/grinch/10.png`);
    expect(item.title).toBe('Grinch con vestido');
    expect(item.priceCents).toBe(1200);
    expect(item.sizes).toEqual(['M', 'L']);
    expect(item.productId).toBe('p-1');
    expect(item.id).toBe('i-1');
    expect(item.categorySlug).toBe('regalos');
    expect(item.sortOrder).toBe(3);
  });

  it('sin fila, título derivado y sin precio', async () => {
    const { bucketDesignToItem } = await importBucketCatalog();

    const item = bucketDesignToItem(CON_FOTO, null);

    expect(item.title).toBe('Grinch 10');
    expect(item.priceCents).toBeNull();
    expect(item.sizes).toBeNull();
    expect(item.productId).toBeNull();
    expect(item.designId).toBeNull();
    expect(item.categorySlug).toBeUndefined();
    expect(item.id).toBe('r2:navidad-10');
    expect(item.sortOrder).toBe(Number.MAX_SAFE_INTEGER);
    expect(item.label).toBe('grinch');
    expect(item.mockupUrl).toBe(`${BASE}/catalog/navidad/grinch/10.png`);
  });

  it('un slug sin id numérico no inventa id en el título', async () => {
    const { bucketDesignToItem } = await importBucketCatalog();

    expect(bucketDesignToItem(conFoto({ slug: 'navidad-grinch' }), null).title).toBe('Grinch');
  });

  it('sin arte plano en el bucket, artworkUrl es null aunque la fila traiga uno', async () => {
    const { bucketDesignToItem } = await importBucketCatalog();

    expect(bucketDesignToItem(conFoto({ artworkKey: null }), FILA).artworkUrl).toBeNull();
  });

  it('las URLs llevan la versión de los assets', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '3');
    const { bucketDesignToItem } = await importBucketCatalog();

    expect(bucketDesignToItem(CON_FOTO, null).mockupUrl).toBe(
      `${BASE}/catalog/navidad/grinch/10.png?v=3`,
    );
  });
});

describe('mergeBucketCatalog', () => {
  it('un arte sin foto no entra en la lista', async () => {
    const { mergeBucketCatalog } = await importBucketCatalog();

    const items = mergeBucketCatalog([design({ slug: 'navidad-01', mockupKey: null })], []);

    expect(items).toEqual([]);
  });

  it('una fila sin fichero no entra en la lista', async () => {
    const { mergeBucketCatalog } = await importBucketCatalog();

    const items = mergeBucketCatalog([CON_FOTO], [FILA, { ...FILA, id: 'i-2', slug: 'navidad-99' }]);

    expect(items).toHaveLength(1);
    expect(items[0]?.slug).toBe('navidad-10');
  });

  it('ordena por sort_order y luego los designs sin fila por slug', async () => {
    const { mergeBucketCatalog } = await importBucketCatalog();

    const items = mergeBucketCatalog(
      [design({ slug: 'navidad-30' }), design({ slug: 'navidad-20' }), design({ slug: 'navidad-40' })],
      [
        { ...FILA, slug: 'navidad-30', sortOrder: 2 },
        { ...FILA, slug: 'navidad-20', sortOrder: 1 },
      ],
    );

    expect(items.map((item) => item.slug)).toEqual(['navidad-20', 'navidad-30', 'navidad-40']);
  });

  it('con sort_order repetido, desempata por slug', async () => {
    const { mergeBucketCatalog } = await importBucketCatalog();

    const items = mergeBucketCatalog(
      [design({ slug: 'navidad-30' }), design({ slug: 'navidad-20' })],
      [
        { ...FILA, slug: 'navidad-30', sortOrder: 1 },
        { ...FILA, slug: 'navidad-20', sortOrder: 1 },
      ],
    );

    expect(items.map((item) => item.slug)).toEqual(['navidad-20', 'navidad-30']);
  });

  it('un árbol vacío devuelve una lista vacía', async () => {
    const { mergeBucketCatalog } = await importBucketCatalog();

    expect(mergeBucketCatalog([], [FILA])).toEqual([]);
  });
});

describe('enrichBucketDesign', () => {
  it('enriquece el design con la fila que devuelve la lectura', async () => {
    const { enrichBucketDesign } = await importBucketCatalog();

    const item = await enrichBucketDesign(CON_FOTO, async () => FILA);

    expect(item.title).toBe('Grinch con vestido');
    expect(item.priceCents).toBe(1200);
    expect(item.mockupUrl).toBe(`${BASE}/catalog/navidad/grinch/10.png`);
  });

  it('sin fila, el design se ve con título derivado y sin precio', async () => {
    const { enrichBucketDesign } = await importBucketCatalog();

    const item = await enrichBucketDesign(CON_FOTO, async () => null);

    expect(item.title).toBe('Grinch 10');
    expect(item.priceCents).toBeNull();
  });

  it('si la lectura de la fila falla, el design se queda con lo que dice el bucket', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { enrichBucketDesign } = await importBucketCatalog();

    const item = await enrichBucketDesign(CON_FOTO, async () => {
      throw new Error('Supabase caído');
    });

    expect(item.slug).toBe('navidad-10');
    expect(item.title).toBe('Grinch 10');
    expect(item.priceCents).toBeNull();
    expect(item.mockupUrl).toBe(`${BASE}/catalog/navidad/grinch/10.png`);
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe('findBucketDesign', () => {
  it('devuelve la entrada con foto de ese slug', async () => {
    const { findBucketDesign } = await importBucketCatalog();

    expect(findBucketDesign([CON_FOTO], 'navidad-10')).toEqual(CON_FOTO);
  });

  it('ignora las entradas sin foto', async () => {
    const { findBucketDesign } = await importBucketCatalog();

    expect(findBucketDesign([design({ mockupKey: null })], 'navidad-10')).toBeNull();
  });

  it('devuelve null si el slug no está o si no hay árbol', async () => {
    const { findBucketDesign } = await importBucketCatalog();

    expect(findBucketDesign([CON_FOTO], 'navidad-99')).toBeNull();
    expect(findBucketDesign(null, 'navidad-10')).toBeNull();
  });
});
