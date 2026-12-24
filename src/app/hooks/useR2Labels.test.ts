// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Tests del hook que lee el listado del bucket.
 *
 * El listado es la fuente de la lista pública del catálogo: si no se puede
 * leer —porque no hay Worker configurado o porque falla— el catálogo entero
 * cae al estado «no se pudo cargar». Estos tests fijan ese contrato sin tocar
 * la red.
 */

/** Entrada del árbol tal y como la devuelve el Worker. */
const ENTRADA = {
  catalog: 'navidad',
  label: 'grinch',
  slug: 'navidad-10',
  mockupKey: 'catalog/navidad/grinch/10.png',
  artworkKey: null,
};

/** URL del Worker fijada por el test. */
const WORKER_URL = 'https://worker.cyfcustom.test';

/**
 * React 18 exige este flag para que `act` no avise de que el entorno de
 * pruebas no soporta act().
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Importa el hook con la URL fijada: el módulo la lee al cargar.
 */
async function importHook(url: string = WORKER_URL): Promise<typeof import('./useR2Labels')> {
  vi.stubEnv('VITE_R2_LABELS_URL', url);
  vi.resetModules();
  return import('./useR2Labels');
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

/** Un `fetch` que responde con el cuerpo dado. */
function fetchQueResponde(cuerpo: unknown, ok = true): ReturnType<typeof vi.fn> {
  const fn = vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => cuerpo });
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('useR2Labels', () => {
  it('sin VITE_R2_LABELS_URL no hace fetch y devuelve configured false', async () => {
    const fetchSpy = fetchQueResponde({ tree: [ENTRADA] });

    const { useR2Labels } = await importHook('');
    const probe = renderHook(() => useR2Labels());

    await flush();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(probe.current.configured).toBe(false);
    expect(probe.current.loading).toBe(false);
    expect(probe.current.error).toBe(false);
    expect(probe.current.tree).toBeNull();

    probe.unmount();
  });

  it('con el Worker responde el árbol y deja de cargar', async () => {
    fetchQueResponde({ tree: [ENTRADA] });

    const { useR2Labels } = await importHook();
    const probe = renderHook(() => useR2Labels());

    expect(probe.current.loading).toBe(true);

    await flush();

    expect(probe.current.loading).toBe(false);
    expect(probe.current.error).toBe(false);
    expect(probe.current.configured).toBe(true);
    expect(probe.current.tree).toEqual([ENTRADA]);

    probe.unmount();
  });

  it('si el Worker responde 500, error true y tree null', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fetchQueResponde({}, false);

    const { useR2Labels } = await importHook();
    const probe = renderHook(() => useR2Labels());

    await flush();

    expect(probe.current.error).toBe(true);
    expect(probe.current.tree).toBeNull();
    expect(probe.current.loading).toBe(false);

    probe.unmount();
  });

  it('si la respuesta no es un listado, error true', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fetchQueResponde({});

    const { useR2Labels } = await importHook();
    const probe = renderHook(() => useR2Labels());

    await flush();

    expect(probe.current.error).toBe(true);
    expect(probe.current.tree).toBeNull();

    probe.unmount();
  });

  it('sin base de assets del catálogo no hace fetch y devuelve configured false', async () => {
    const fetchSpy = fetchQueResponde({ tree: [ENTRADA] });

    const { useR2Labels } = await importHook();
    const probe = renderHook(() => useR2Labels({ enabled: false }));

    await flush();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(probe.current.configured).toBe(false);
    expect(probe.current.loading).toBe(false);
    expect(probe.current.error).toBe(false);
    expect(probe.current.tree).toBeNull();

    probe.unmount();
  });

  it('tras un fallo, un segundo montaje reintenta y puede recuperarse', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ tree: [ENTRADA] }) });
    vi.stubGlobal('fetch', fetchSpy);

    // El mismo módulo en los dos montajes: el fallo tiene que vaciar la caché
    // de módulo, no valer para toda la sesión.
    const { useR2Labels } = await importHook();
    const primera = renderHook(() => useR2Labels());
    await flush();

    expect(primera.current.error).toBe(true);
    primera.unmount();

    const segunda = renderHook(() => useR2Labels());
    await flush();

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(segunda.current.error).toBe(false);
    expect(segunda.current.tree).toEqual([ENTRADA]);

    segunda.unmount();
  });

  it('el listado se pide una sola vez por sesión', async () => {
    const fetchSpy = fetchQueResponde({ tree: [ENTRADA] });

    const { useR2Labels } = await importHook();
    const primera = renderHook(() => useR2Labels());
    await flush();
    const segunda = renderHook(() => useR2Labels());
    await flush();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(segunda.current.tree).toEqual([ENTRADA]);

    primera.unmount();
    segunda.unmount();
  });
});
