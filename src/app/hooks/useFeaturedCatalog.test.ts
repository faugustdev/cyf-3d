// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Tests del hook del catálogo destacado de la home.
 *
 * El cliente de Supabase está simulado con el mismo patrón que
 * `src/app/lib/catalog.test.ts`: estos tests no tocan la red y no dependen de
 * que las tablas tengan filas.
 *
 * El hook se importa de forma dinámica porque `catalogAssets.ts` lee
 * VITE_CATALOG_ASSET_BASE al IMPORTAR el módulo: sin fijarla, `configured`
 * dependería del .env de quien ejecuta el test.
 */

/**
 * React 18 exige este flag para que `act` no avise de que el entorno de
 * pruebas no soporta act().
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Base de assets del catálogo fijada por el test. */
const CATALOG_BASE = 'https://cdn.cyfcustom.test';

/** Fila de ejemplo de `catalog_items` tal y como la devuelve Postgres. */
const ITEM_ROW = {
  artwork_url: 'art/1.png',
  category: { slug: 'regalos', name: 'Regalos' },
  category_id: 'cat-1',
  created_at: '2026-12-07T00:00:00Z',
  design_id: null,
  folder_id: 'f-1',
  id: 'i-1',
  is_public: true,
  mockup_url: 'na/1.jpg',
  price_cents: 2000,
  product_id: null,
  sizes: ['M', 'L'],
  slug: 'navidad-26389',
  sort_order: 1,
  tags: ['regalos'],
  title: 'Reno con bufanda',
};

/** Fila de ejemplo de `catalog_categories`. */
const CATEGORY_ROW = {
  created_at: '2026-12-07T00:00:00Z',
  id: 'cat-1',
  is_active: true,
  name: 'Regalos',
  slug: 'regalos',
  sort_order: 0,
};

/**
 * Cliente de Supabase simulado. Registra la consulta encadenada (select, eq,
 * order, limit) y responde por tabla y por tipo de consulta: la de filas
 * pide `*` y la de conteo pide solo la columna `id`.
 */
const { supabaseMock, queryLog, setResponse, resetResponses } = vi.hoisted(() => {
  interface Call {
    method: string;
    args: unknown[];
  }

  interface Response {
    data: unknown;
    error: { message: string } | null;
    count?: number | null;
  }

  interface QueryBuilder {
    select: (...args: unknown[]) => QueryBuilder;
    eq: (...args: unknown[]) => QueryBuilder;
    order: (...args: unknown[]) => QueryBuilder;
    limit: (...args: unknown[]) => QueryBuilder;
    then: (
      onFulfilled?: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise<unknown>;
  }

  const queryLog: Call[] = [];
  const responses = new Map<string, Response>();

  function createBuilder(table: string): QueryBuilder {
    let kind = 'rows';

    const builder: QueryBuilder = {
      select(...args: unknown[]) {
        queryLog.push({ method: 'select', args });
        kind = args[0] === 'id' ? 'count' : 'rows';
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
      then(onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
        queryLog.push({ method: 'then', args: [] });
        const response = responses.get(`${table}|${kind}`) ?? { data: [], error: null, count: 0 };
        return Promise.resolve(response).then(onFulfilled, onRejected);
      },
    };

    return builder;
  }

  const supabaseMock = {
    from(table: string): QueryBuilder {
      queryLog.push({ method: 'from', args: [table] });
      return createBuilder(table);
    },
  };

  return {
    supabaseMock,
    queryLog,
    setResponse(table: string, kind: string, response: Response): void {
      responses.set(`${table}|${kind}`, response);
    },
    resetResponses(): void {
      responses.clear();
    },
  };
});

vi.mock('../lib/supabase', () => ({ supabase: supabaseMock }));

/** Devuelve las llamadas registradas para un método del builder. */
function callsOf(method: string): Array<{ method: string; args: unknown[] }> {
  return queryLog.filter((call) => call.method === method);
}

/**
 * Importa el hook con la base de assets fijada. El import dinámico +
 * `vi.resetModules()` obligan a catalogAssets.ts a releer el env.
 */
async function importHook(
  assetBase: string = CATALOG_BASE,
): Promise<typeof import('./useFeaturedCatalog')> {
  vi.stubEnv('VITE_CATALOG_ASSET_BASE', assetBase);
  // Sin versión: las URL esperadas por estos tests son las URLs peladas.
  vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '');
  vi.resetModules();
  return import('./useFeaturedCatalog');
}

/** Monta un hook en un componente de prueba y devuelve su estado actual. */
function renderHook<T>(useHook: () => T): { current: T; unmount: () => void } {
  let current: T | undefined;

  function Probe() {
    current = useHook();
    return null;
  }

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(createElement(Probe));
  });

  return {
    get current(): T {
      if (current === undefined) throw new Error('el hook no se ha renderizado');
      return current;
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

/** Deja que las promesas pendientes del efecto se resuelvan. */
async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  queryLog.length = 0;
  resetResponses();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('useFeaturedCatalog', () => {
  it('devuelve los items, las categorías y el total de designs públicos', async () => {
    setResponse('catalog_items', 'rows', { data: [ITEM_ROW], error: null, count: 292 });
    setResponse('catalog_categories', 'rows', { data: [CATEGORY_ROW], error: null, count: 1 });
    setResponse('catalog_items', 'count', { data: [], error: null, count: 24 });

    const { useFeaturedCatalog } = await importHook();
    const probe = renderHook(() => useFeaturedCatalog());

    expect(probe.current.loading).toBe(true);

    await flush();

    expect(probe.current.loading).toBe(false);
    expect(probe.current.error).toBe(false);
    expect(probe.current.configured).toBe(true);
    // El total es el recuento real del catálogo, no el número de filas de la tira.
    expect(probe.current.total).toBe(292);
    expect(probe.current.items).toHaveLength(1);
    expect(probe.current.items[0]?.slug).toBe('navidad-26389');
    expect(probe.current.items[0]?.mockupUrl).toBe(`${CATALOG_BASE}/catalog/na/1.jpg`);
    expect(probe.current.items[0]?.categorySlug).toBe('regalos');
    expect(probe.current.categories).toHaveLength(1);
    expect(probe.current.categories[0]?.count).toBe(24);
    // El orden lo pone la base de datos, no el cliente.
    expect(callsOf('order')).toContainEqual({
      method: 'order',
      args: ['sort_order', { ascending: true }],
    });

    probe.unmount();
  });

  it('consulta los items y las categorías en una sola pasada', async () => {
    setResponse('catalog_items', 'rows', { data: [ITEM_ROW], error: null, count: 292 });
    setResponse('catalog_categories', 'rows', { data: [CATEGORY_ROW], error: null, count: 1 });
    setResponse('catalog_items', 'count', { data: [], error: null, count: 24 });

    const { useFeaturedCatalog } = await importHook();
    const probe = renderHook(() => useFeaturedCatalog());

    await flush();

    const tables = callsOf('from').map((call) => call.args[0]);
    expect(tables).toContain('catalog_items');
    expect(tables).toContain('catalog_categories');
    expect(callsOf('eq')).toContainEqual({ method: 'eq', args: ['is_public', true] });
    expect(callsOf('eq')).toContainEqual({ method: 'eq', args: ['is_active', true] });

    probe.unmount();
  });

  it('sin base de assets devuelve configured false y items vacíos', async () => {
    const { useFeaturedCatalog } = await importHook('');
    const probe = renderHook(() => useFeaturedCatalog());

    await flush();

    expect(probe.current.configured).toBe(false);
    expect(probe.current.items).toEqual([]);
    expect(probe.current.categories).toEqual([]);
    expect(probe.current.total).toBe(0);
    expect(probe.current.loading).toBe(false);
    // Sin assets configurados no se consulta nada: la home cae al estado degradado.
    expect(callsOf('from')).toHaveLength(0);

    probe.unmount();
  });

  it('con error devuelve error true y no items', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setResponse('catalog_items', 'rows', { data: null, error: { message: 'boom' }, count: null });

    const { useFeaturedCatalog } = await importHook();
    const probe = renderHook(() => useFeaturedCatalog());

    await flush();

    expect(probe.current.error).toBe(true);
    expect(probe.current.items).toEqual([]);
    expect(probe.current.total).toBe(0);
    expect(probe.current.loading).toBe(false);

    probe.unmount();
  });
});
