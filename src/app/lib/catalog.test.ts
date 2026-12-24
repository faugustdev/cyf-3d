import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Tests del cliente de datos del catálogo.
 *
 * El cliente de Supabase está simulado: estos tests no tocan la red y no
 * dependen de que la tabla `catalog_items` tenga filas (ahora mismo está
 * vacía; se sembrará más adelante).
 *
 * La base de los assets se fija en el test porque `catalogAssets.ts` lee
 * VITE_CATALOG_ASSET_BASE al IMPORTAR el módulo: sin fijarla, la URL
 * dependería de si el .env de quien ejecuta el test la define.
 */

/** Base de assets del catálogo fijada por el test. */
const CATALOG_BASE = 'https://cdn.cyfcustom.test';

/** Fila de ejemplo tal y como la devuelve Postgres (las 13 columnas). */
const ROW_BASE = {
  artwork_url: 'santa-claus/art/1.png',
  created_at: '2026-12-07T00:00:00Z',
  design_id: 'd-1',
  folder_id: 'f-1',
  id: 'i-1',
  is_public: true,
  label: 'santa-claus',
  mockup_url: 'santa-claus/1.jpg',
  price_cents: 1500,
  product_id: 'p-1',
  sizes: ['M', 'L'],
  slug: 'navidad-1',
  sort_order: 3,
  title: 'Navidad 1',
};

/**
 * Cliente de Supabase simulado. Registra la consulta encadenada (select, eq,
 * order, limit) para poder comprobar cómo se consulta la tabla sin llamadas
 * de red ni filas reales.
 */
const { supabaseMock, queryLog, setResponse } = vi.hoisted(() => {
  interface Call {
    method: string;
    args: unknown[];
  }

  interface QueryBuilder {
    select: (...args: unknown[]) => QueryBuilder;
    eq: (...args: unknown[]) => QueryBuilder;
    order: (...args: unknown[]) => QueryBuilder;
    limit: (...args: unknown[]) => QueryBuilder;
    maybeSingle: () => Promise<{ data: unknown; error: { message: string } | null }>;
    then: (
      onFulfilled?: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise<unknown>;
  }

  const queryLog: Call[] = [];
  let response: { data: unknown; error: { message: string } | null } = { data: [], error: null };

  const builder: QueryBuilder = {
    select(...args: unknown[]) {
      queryLog.push({ method: 'select', args });
      return builder;
    },
    eq(...args: unknown[]) {
      queryLog.push({ method: 'eq', args });
      return builder;
    },
    order(...args: unknown[]) {
      queryLog.push({ method: 'order', args });
      return builder;
    },
    limit(...args: unknown[]) {
      queryLog.push({ method: 'limit', args });
      return builder;
    },
    maybeSingle() {
      queryLog.push({ method: 'maybeSingle', args: [] });
      return Promise.resolve(response);
    },
    then(onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
      return Promise.resolve(response).then(onFulfilled, onRejected);
    },
  };

  const supabaseMock = {
    from(table: string): QueryBuilder {
      queryLog.push({ method: 'from', args: [table] });
      return builder;
    },
  };

  return {
    supabaseMock,
    queryLog,
    setResponse(next: { data: unknown; error: { message: string } | null }): void {
      response = next;
    },
  };
});

vi.mock('./supabase', () => ({ supabase: supabaseMock }));

/** Devuelve las llamadas registradas para un método del builder. */
function callsOf(method: string): Array<{ method: string; args: unknown[] }> {
  return queryLog.filter((call) => call.method === method);
}

/**
 * Importa el módulo con la base de assets fijada. El import dinámico +
 * `vi.resetModules()` obligan a catalogAssets.ts a releer el env.
 */
async function importCatalog(): Promise<typeof import('./catalog')> {
  vi.stubEnv('VITE_CATALOG_ASSET_BASE', CATALOG_BASE);
  // Sin versión: las URL esperadas por estos tests son las URLs peladas.
  vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '');
  vi.resetModules();
  return import('./catalog');
}

beforeEach(() => {
  queryLog.length = 0;
  setResponse({ data: [], error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('toCatalogItem', () => {
  it('mapea las columnas snake_case y resuelve las claves relativas del manifiesto', async () => {
    const { toCatalogItem } = await importCatalog();

    const item = toCatalogItem(ROW_BASE);

    // La BD guarda la clave RELATIVA ('santa-claus/1.jpg'); la capa de datos la
    // resuelve contra la base de assets configurada.
    expect(item).toEqual({
      id: 'i-1',
      slug: 'navidad-1',
      title: 'Navidad 1',
      artworkUrl: `${CATALOG_BASE}/catalog/santa-claus/art/1.png`,
      mockupUrl: `${CATALOG_BASE}/catalog/santa-claus/1.jpg`,
      label: 'santa-claus',
      productId: 'p-1',
      designId: 'd-1',
      priceCents: 1500,
      sizes: ['M', 'L'],
      sortOrder: 3,
    });
  });

  it('conserva los nulls del esquema en lugar de coaccionar', async () => {
    const { toCatalogItem } = await importCatalog();

    const item = toCatalogItem({
      artwork_url: null,
      created_at: null,
      design_id: null,
      folder_id: null,
      id: 'i-2',
      is_public: false,
      label: null,
      mockup_url: 'na/2.jpg',
      price_cents: null,
      product_id: null,
      sizes: null,
      slug: 'navidad-2',
      sort_order: 0,
      title: 'Navidad 2',
    });

    expect(item.artworkUrl).toBeNull();
    expect(item.designId).toBeNull();
    expect(item.productId).toBeNull();
    expect(item.priceCents).toBeNull();
    expect(item.sizes).toBeNull();
    // Una etiqueta que no está (el design aún no está en el bucket) es null,
    // no una cadena vacía: la web la distingue de una etiqueta de verdad.
    expect(item.label).toBeNull();
    // mockup_url es NOT NULL: siempre se resuelve a una URL absoluta.
    expect(item.mockupUrl).toBe(`${CATALOG_BASE}/catalog/na/2.jpg`);
  });

  it('no convierte un sort_order 0 ni un array de tallas vacío en null', async () => {
    const { toCatalogItem } = await importCatalog();

    const item = toCatalogItem({
      ...ROW_BASE,
      id: 'i-3',
      slug: 'navidad-3',
      mockup_url: 'na/3.jpg',
      sizes: [],
      sort_order: 0,
    });

    expect(item.sortOrder).toBe(0);
    expect(item.sizes).toEqual([]);
  });
});

describe('listCatalogItems', () => {
  it('filtra por is_public, ordena por sort_order y acota el tamaño', async () => {
    const { listCatalogItems } = await importCatalog();

    await listCatalogItems();

    expect(queryLog[0]).toEqual({ method: 'from', args: ['catalog_items'] });
    expect(callsOf('select')[0]?.args[0]).toBe('*');
    expect(callsOf('eq')[0]?.args).toEqual(['is_public', true]);
    expect(callsOf('order')[0]?.args).toEqual(['sort_order', { ascending: true }]);
    expect(callsOf('limit')[0]?.args).toEqual([500]);
  });

  it('embebe la carpeta con !inner para que el filtro por colección recorte las filas', async () => {
    const { listCatalogItems } = await importCatalog();

    await listCatalogItems({ collection: 'navidad' });

    // PostgREST sólo admite filtrar por un recurso embebido si está en el
    // select, y sólo recorta las filas padre si el embed es !inner.
    expect(callsOf('select')[0]?.args[0]).toBe('*, folder:design_folders!inner(slug)');
    expect(callsOf('eq')).toContainEqual({ method: 'eq', args: ['folder.slug', 'navidad'] });
    expect(callsOf('eq')).toContainEqual({ method: 'eq', args: ['is_public', true] });
  });

  it('devuelve los items mapeados de las filas recibidas', async () => {
    setResponse({ data: [ROW_BASE], error: null });
    const { listCatalogItems } = await importCatalog();

    const items = await listCatalogItems();

    expect(items).toHaveLength(1);
    expect(items[0]?.mockupUrl).toBe(`${CATALOG_BASE}/catalog/santa-claus/1.jpg`);
    expect(items[0]?.artworkUrl).toBe(`${CATALOG_BASE}/catalog/santa-claus/art/1.png`);
  });

  it('devuelve una lista vacía cuando la consulta no trae filas', async () => {
    setResponse({ data: null, error: null });
    const { listCatalogItems } = await importCatalog();

    expect(await listCatalogItems()).toEqual([]);
  });

  it('lanza un error explícito si la consulta falla', async () => {
    setResponse({ data: null, error: { message: 'boom' } });
    const { listCatalogItems } = await importCatalog();

    await expect(listCatalogItems()).rejects.toThrow('listCatalogItems failed: boom');
  });
});

describe('listCatalogCategoryRefs', () => {
  it('lista las categorías activas sin contar nada', async () => {
    setResponse({
      data: [
        {
          id: 'cat-1',
          slug: 'regalos',
          name: 'Regalos',
          is_active: true,
          sort_order: 0,
          created_at: null,
        },
      ],
      error: null,
    });
    const { listCatalogCategoryRefs } = await importCatalog();

    const refs = await listCatalogCategoryRefs();

    expect(refs).toEqual([{ id: 'cat-1', slug: 'regalos', name: 'Regalos' }]);
    // El contador lo pone quien conoce la lista: aquí no se consulta
    // catalog_items, y antes sí se hacía una consulta de conteo por categoría.
    expect(callsOf('from').map((call) => call.args[0])).toEqual(['catalog_categories']);
    expect(callsOf('eq')).toContainEqual({ method: 'eq', args: ['is_active', true] });
  });

  it('lanza un error explícito si la consulta falla', async () => {
    setResponse({ data: null, error: { message: 'boom' } });
    const { listCatalogCategoryRefs } = await importCatalog();

    await expect(listCatalogCategoryRefs()).rejects.toThrow('listCatalogCategoryRefs failed: boom');
  });
});

describe('getCatalogItem', () => {
  it('busca por slug entre los ítems publicados', async () => {
    setResponse({ data: ROW_BASE, error: null });
    const { getCatalogItem } = await importCatalog();

    const item = await getCatalogItem('navidad-1');

    expect(callsOf('eq')).toContainEqual({ method: 'eq', args: ['slug', 'navidad-1'] });
    expect(callsOf('eq')).toContainEqual({ method: 'eq', args: ['is_public', true] });
    expect(callsOf('maybeSingle')).toHaveLength(1);
    expect(item?.slug).toBe('navidad-1');
    expect(item?.mockupUrl).toBe(`${CATALOG_BASE}/catalog/santa-claus/1.jpg`);
  });

  it('devuelve null cuando no existe', async () => {
    setResponse({ data: null, error: null });
    const { getCatalogItem } = await importCatalog();

    expect(await getCatalogItem('no-existe')).toBeNull();
  });

  it('lanza un error explícito si la consulta falla', async () => {
    setResponse({ data: null, error: { message: 'boom' } });
    const { getCatalogItem } = await importCatalog();

    await expect(getCatalogItem('navidad-1')).rejects.toThrow('getCatalogItem failed: boom');
  });
});
