// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Tests del hook del catálogo destacado.
 *
 * La lista sale del árbol del bucket (que sirve el Worker) y las filas de
 * `catalog_items` solo la enriquecen. El cliente de Supabase está simulado con
 * el mismo patrón que `src/app/lib/catalog.test.ts` y el Worker con un `fetch`
 * simulado: estos tests no tocan la red.
 *
 * El hook se importa de forma dinámica porque `catalogAssets.ts` y
 * `useR2Labels.ts` leen sus variables de entorno al IMPORTAR el módulo.
 */

/**
 * React 18 exige este flag para que `act` no avise de que el entorno de
 * pruebas no soporta act().
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Base de assets del catálogo fijada por el test. */
const CATALOG_BASE = 'https://cdn.cyfcustom.test';

/** URL del Worker fijada por el test. */
const WORKER_URL = 'https://worker.cyfcustom.test';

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

/** Árbol del Worker: un design con fila y otro que solo está en el bucket. */
const TREE = [
  {
    catalog: 'navidad',
    label: 'grinch',
    slug: 'navidad-26389',
    mockupKey: 'catalog/navidad/grinch/navidad-26389.jpg',
    artworkKey: null,
  },
  {
    catalog: 'navidad',
    label: 'grinch',
    slug: 'navidad-10',
    mockupKey: 'catalog/navidad/grinch/10.png',
    artworkKey: null,
  },
];

/**
 * Cliente de Supabase simulado. Registra la consulta encadenada (select, eq,
 * order, limit) y responde por tabla y por tipo de consulta.
 */
const { supabaseMock, queryLog, setResponse, setGate, resetResponses } = vi.hoisted(() => {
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
  // Consultas retenidas: quien llama decide cuándo se resuelven.
  const gates = new Map<string, { promise: Promise<void>; release: () => void }>();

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
        const key = `${table}|${kind}`;
        const response = responses.get(key) ?? { data: [], error: null, count: 0 };
        const gate = gates.get(key);
        const base = gate ? gate.promise.then(() => response) : Promise.resolve(response);
        return base.then(onFulfilled, onRejected);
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
    /**
     * Retiene la consulta de esa tabla hasta que se llame a la función que
     * devuelve: sirve para observar el estado intermedio de una carga.
     */
    setGate(table: string, kind: string): () => void {
      let release!: () => void;
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      const key = `${table}|${kind}`;
      gates.set(key, { promise, release });
      return () => {
        gates.delete(key);
        release();
      };
    },
    resetResponses(): void {
      responses.clear();
      gates.clear();
    },
  };
});

vi.mock('../lib/supabase', () => ({ supabase: supabaseMock }));

/** Devuelve las llamadas registradas para un método del builder. */
function callsOf(method: string): Array<{ method: string; args: unknown[] }> {
  return queryLog.filter((call) => call.method === method);
}

/** Un `fetch` que responde con el cuerpo dado. */
function fetchQueResponde(cuerpo: unknown, ok = true): ReturnType<typeof vi.fn> {
  const fn = vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => cuerpo });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/**
 * Importa el hook con el entorno fijado. El import dinámico +
 * `vi.resetModules()` obligan a los módulos a releer el env.
 */
async function importHook(
  assetBase: string = CATALOG_BASE,
  workerUrl: string = WORKER_URL,
): Promise<typeof import('./useFeaturedCatalog')> {
  vi.stubEnv('VITE_CATALOG_ASSET_BASE', assetBase);
  // Sin versión: las URL esperadas por estos tests son las URLs peladas.
  vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '');
  vi.stubEnv('VITE_R2_LABELS_URL', workerUrl);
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
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('useFeaturedCatalog', () => {
  it('une el árbol del bucket con las filas y recalcula los contadores', async () => {
    fetchQueResponde({ tree: TREE });
    setResponse('catalog_items', 'rows', { data: [ITEM_ROW], error: null, count: 292 });
    setResponse('catalog_categories', 'rows', { data: [CATEGORY_ROW], error: null });

    const { useFeaturedCatalog } = await importHook();
    const probe = renderHook(() => useFeaturedCatalog());

    expect(probe.current.loading).toBe(true);

    await flush();

    expect(probe.current.loading).toBe(false);
    expect(probe.current.error).toBe(false);
    expect(probe.current.configured).toBe(true);
    // El total son las cards de la lista unida, no las filas de la tabla.
    expect(probe.current.total).toBe(2);
    expect(probe.current.items).toHaveLength(2);

    // El que tiene fila: título y precio de la fila, rutas del bucket.
    const conFila = probe.current.items[0];
    expect(conFila?.slug).toBe('navidad-26389');
    expect(conFila?.title).toBe('Reno con bufanda');
    expect(conFila?.priceCents).toBe(2000);
    expect(conFila?.label).toBe('grinch');
    expect(conFila?.mockupUrl).toBe(`${CATALOG_BASE}/catalog/navidad/grinch/navidad-26389.jpg`);
    expect(conFila?.artworkUrl).toBeNull();

    // El que solo está en el bucket: título derivado y sin precio.
    const sinFila = probe.current.items[1];
    expect(sinFila?.slug).toBe('navidad-10');
    expect(sinFila?.title).toBe('Grinch 10');
    expect(sinFila?.priceCents).toBeNull();

    // El contador de la categoría sale de la lista unida, no de la tabla.
    expect(probe.current.categories).toHaveLength(1);
    expect(probe.current.categories[0]?.count).toBe(1);

    probe.unmount();
  });

  it('el total cuenta la lista completa aunque limit recorte los items', async () => {
    fetchQueResponde({ tree: TREE });
    setResponse('catalog_items', 'rows', { data: [ITEM_ROW], error: null, count: 292 });
    setResponse('catalog_categories', 'rows', { data: [CATEGORY_ROW], error: null });

    const { useFeaturedCatalog } = await importHook();
    const probe = renderHook(() => useFeaturedCatalog(1));

    await flush();

    expect(probe.current.items).toHaveLength(1);
    expect(probe.current.total).toBe(2);

    probe.unmount();
  });

  it('sin VITE_R2_LABELS_URL devuelve error true y no consulta la base de datos', async () => {
    const fetchSpy = fetchQueResponde({ tree: TREE });
    setResponse('catalog_items', 'rows', { data: [ITEM_ROW], error: null, count: 292 });

    const { useFeaturedCatalog } = await importHook(CATALOG_BASE, '');
    const probe = renderHook(() => useFeaturedCatalog());

    await flush();

    expect(probe.current.error).toBe(true);
    expect(probe.current.items).toEqual([]);
    expect(probe.current.total).toBe(0);
    expect(probe.current.loading).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(callsOf('from')).toHaveLength(0);

    probe.unmount();
  });

  it('si el Worker falla, error true y lista vacía', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fetchQueResponde({}, false);
    setResponse('catalog_items', 'rows', { data: [ITEM_ROW], error: null, count: 292 });

    const { useFeaturedCatalog } = await importHook();
    const probe = renderHook(() => useFeaturedCatalog());

    await flush();

    expect(probe.current.error).toBe(true);
    expect(probe.current.items).toEqual([]);
    expect(probe.current.total).toBe(0);
    expect(callsOf('from')).toHaveLength(0);

    probe.unmount();
  });

  it('si Supabase falla, devuelve la lista del bucket sin enriquecer y sin error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fetchQueResponde({ tree: TREE });
    setResponse('catalog_items', 'rows', { data: null, error: { message: 'boom' }, count: null });
    setResponse('catalog_categories', 'rows', { data: null, error: { message: 'boom' } });

    const { useFeaturedCatalog } = await importHook();
    const probe = renderHook(() => useFeaturedCatalog());

    await flush();

    expect(probe.current.error).toBe(false);
    expect(probe.current.items).toHaveLength(2);
    expect(probe.current.items.map((item) => item.title)).toEqual(['Grinch 10', 'Grinch 26389']);
    expect(probe.current.items.every((item) => item.priceCents === null)).toBe(true);

    probe.unmount();
  });

  it('sin base de assets devuelve configured false y no toca ni Supabase ni el Worker', async () => {
    const fetchSpy = fetchQueResponde({ tree: TREE });

    const { useFeaturedCatalog } = await importHook('');
    const probe = renderHook(() => useFeaturedCatalog());

    await flush();

    expect(probe.current.configured).toBe(false);
    expect(probe.current.items).toEqual([]);
    expect(probe.current.categories).toEqual([]);
    expect(probe.current.total).toBe(0);
    expect(probe.current.loading).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(callsOf('from')).toHaveLength(0);

    probe.unmount();
  });

  it('no deja de cargar entre la llegada del árbol y la de las filas', async () => {
    fetchQueResponde({ tree: TREE });
    setResponse('catalog_items', 'rows', { data: [ITEM_ROW], error: null, count: 292 });
    setResponse('catalog_categories', 'rows', { data: [CATEGORY_ROW], error: null });
    const soltarItems = setGate('catalog_items', 'rows');
    const soltarCategorias = setGate('catalog_categories', 'rows');

    const { useFeaturedCatalog } = await importHook();

    // Se guardan todos los renders, no solo el último: el parpadeo que se
    // quiere cazar es un render intermedio con la lista sin enriquecer.
    const estados: { loading: boolean; titles: string[] }[] = [];
    function Probe() {
      const estado = useFeaturedCatalog();
      estados.push({ loading: estado.loading, titles: estado.items.map((item) => item.title) });
      return null;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Probe));
    });

    // El árbol ya llegó; las filas siguen retenidas.
    await flush();

    expect(estados.length).toBeGreaterThan(0);
    expect(estados.every((estado) => estado.loading)).toBe(true);
    expect(estados.every((estado) => estado.titles.length === 0)).toBe(true);

    soltarItems();
    soltarCategorias();
    await flush();

    const ultimo = estados[estados.length - 1];
    expect(ultimo?.loading).toBe(false);
    expect(ultimo?.titles).toEqual(['Reno con bufanda', 'Grinch 10']);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
