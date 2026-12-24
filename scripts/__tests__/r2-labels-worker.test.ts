import { afterEach, describe, it, expect, vi } from 'vitest';

/**
 * El Worker `cyf-r2-labels` es el único que puede listar el bucket (el dominio
 * público de R2 no lo permite). De su listado sale la etiqueta de cada design:
 * si solo listara la raíz de las fotos, el arte plano nunca se emparejaría.
 */

/** Lo mínimo que el Worker usa del binding de R2. */
interface BucketSimulado {
  /** Prefijos que el Worker pidió, en orden. */
  prefijos: string[];
  list(options: { prefix?: string }): Promise<{ objects: { key: string }[]; truncated: boolean }>;
}

/** Un bucket que devuelve sus claves de una sola página. */
function bucketCon(keys: string[]): BucketSimulado {
  return {
    prefijos: [],
    async list(options) {
      this.prefijos.push(options.prefix ?? '');
      const objetos = keys.filter((key) => !options.prefix || key.startsWith(options.prefix));
      return Promise.resolve({ objects: objetos.map((key) => ({ key })), truncated: false });
    },
  };
}

interface Worker {
  fetch(request: Request, env: { CATALOG: unknown }): Promise<Response>;
}

/**
 * El Worker usa los tipos de R2 de Cloudflare, que este proyecto no tiene en
 * su tsconfig: se importa sin tipos y se le declara aquí lo que se usa.
 */
async function cargarWorker(): Promise<Worker> {
  const ruta = '../../workers/r2-labels/src/index.ts';
  const modulo = (await import(ruta)) as unknown as { default: Worker };
  return modulo.default;
}

async function pedir(worker: Worker, bucket: BucketSimulado, url = 'https://x/'): Promise<unknown> {
  const response = await worker.fetch(new Request(url), { CATALOG: bucket });
  return response.json();
}

describe('cyf-r2-labels', () => {
  it('lista las dos raíces del bucket y empareja la foto con su arte', async () => {
    const worker = await cargarWorker();
    const bucket = bucketCon([
      'catalog/navidad/santa-claus/navidad-26389.jpg',
      'art/navidad/santa-claus/navidad-26389.png',
    ]);

    const body = await pedir(worker, bucket);

    expect(bucket.prefijos).toEqual(['catalog/', 'art/']);
    expect(body).toMatchObject({
      count: 2,
      tree: [
        {
          catalog: 'navidad',
          label: 'santa-claus',
          slug: 'navidad-26389',
          mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
          artworkKey: 'art/navidad/santa-claus/navidad-26389.png',
        },
      ],
    });
  });

  it('devuelve los avisos de lo que no cuadra', async () => {
    const worker = await cargarWorker();
    const bucket = bucketCon([
      'catalog/navidad/star-wars/navidad-26429.jpg',
      'catalog/navidad/star-wars/navidad-26429.png',
    ]);

    const body = await pedir(worker, bucket);
    const avisos = (body as { warnings?: { code: string; key: string }[] }).warnings ?? [];

    // Avisa de las dos: el estudio ve así qué fichero sobra.
    expect(avisos).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'doble-foto', key: 'catalog/navidad/star-wars/navidad-26429.jpg' }),
        expect.objectContaining({ code: 'doble-foto', key: 'catalog/navidad/star-wars/navidad-26429.png' }),
      ]),
    );
  });

  it('lista siempre el bucket entero: ya no filtra por prefijo', async () => {
    const worker = await cargarWorker();
    const bucket = bucketCon([
      'catalog/navidad/santa-claus/navidad-26389.jpg',
      'art/navidad/santa-claus/navidad-26389.png',
    ]);

    const body = await pedir(worker, bucket, 'https://x/?prefix=catalog/');

    expect(bucket.prefijos).toEqual(['catalog/', 'art/']);
    expect(JSON.stringify(body)).toContain('art/navidad/santa-claus/navidad-26389.png');
  });

  it('se puede leer desde cualquier origen', async () => {
    const worker = await cargarWorker();
    const response = await worker.fetch(new Request('https://x/'), { CATALOG: bucketCon([]) });

    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('cachea la respuesta 60 s en el borde', async () => {
    const guardadas: Response[] = [];
    vi.stubGlobal('caches', {
      default: {
        match: async () => undefined,
        put: async (_request: Request, response: Response) => {
          guardadas.push(response);
        },
      },
    });

    const worker = await cargarWorker();
    const response = await worker.fetch(new Request('https://x/'), {
      CATALOG: bucketCon(['catalog/navidad/grinch/10.png']),
    });

    expect(guardadas).toHaveLength(1);
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
    expect(guardadas[0]?.headers.get('cache-control')).toBe('public, max-age=60');
  });

  it('no cachea un HEAD: put solo acepta GET', async () => {
    const put = vi.fn();
    vi.stubGlobal('caches', { default: { match: async () => undefined, put } });

    const worker = await cargarWorker();
    const response = await worker.fetch(new Request('https://x/', { method: 'HEAD' }), {
      CATALOG: bucketCon(['catalog/navidad/grinch/10.png']),
    });

    expect(put).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
  });

  it('si el borde falla al guardar, la respuesta sigue siendo válida', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('caches', {
      default: {
        match: async () => undefined,
        put: async () => {
          throw new Error('put rechazado');
        },
      },
    });

    const worker = await cargarWorker();
    const response = await worker.fetch(new Request('https://x/'), {
      CATALOG: bucketCon(['catalog/navidad/grinch/10.png']),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ count: 1 });
  });

  it('si el borde ya tiene la respuesta, no lista el bucket', async () => {
    const guardada = new Response('{"count":0,"tree":[],"warnings":[],"legacy":[]}', {
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
    vi.stubGlobal('caches', {
      default: { match: async () => guardada, put: async () => undefined },
    });

    const worker = await cargarWorker();
    const bucket = bucketCon(['catalog/navidad/grinch/10.png']);
    const response = await worker.fetch(new Request('https://x/'), { CATALOG: bucket });

    expect(bucket.prefijos).toEqual([]);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ count: 0 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
