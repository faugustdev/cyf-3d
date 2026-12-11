import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { normalizeListing } from '../sync-catalog-labels.mjs';

const execFileAsync = promisify(execFile);

const SCRIPT_PATH = fileURLToPath(new URL('../sync-catalog-labels.mjs', import.meta.url));

/** Crea un directorio temporal y lo borra al terminar. */
async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), 'cyf-sync-test-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Lo que responde el Worker `cyf-r2-labels` para un bucket con estas claves.
 *
 * Se pide al Worker de verdad, con un binding simulado: así el sincronizador se
 * prueba contra su respuesta real y no contra una copia escrita a mano.
 */
async function respuestaDelWorker(keys: string[]): Promise<unknown> {
  const ruta = '../../workers/r2-labels/src/index.ts';
  const modulo = (await import(ruta)) as unknown as {
    default: { fetch(request: Request, env: { CATALOG: unknown }): Promise<Response> };
  };
  // El Worker lista las dos raíces por separado: el bucket simulado respeta el
  // prefijo, o le devolvería cada clave dos veces.
  const bucket = {
    async list(options: { prefix?: string }) {
      const objects = keys
        .filter((key) => !options.prefix || key.startsWith(options.prefix))
        .map((key) => ({ key }));
      return { objects, truncated: false };
    },
  };
  const response = await modulo.default.fetch(new Request('https://x/'), { CATALOG: bucket });
  return response.json();
}

/**
 * El sincronizador acepta el listado del bucket en tres formas: el árbol del
 * Worker, un listado S3 (claves u objetos con `key`) y el manifiesto. En las
 * tres, una clave es la del bucket tal cual, relativa a su raíz (`catalog/…`
 * para las fotos, `art/…` para el arte plano): no se le antepone nada.
 */
describe('normalizeListing', () => {
  it('acepta el árbol del Worker', () => {
    const listing = normalizeListing({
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

    expect(listing).toEqual([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
      { key: 'art/navidad/santa-claus/navidad-26389.png' },
    ]);
  });

  it('acepta una entrada del manifiesto sin anteponer catalog/', () => {
    const listing = normalizeListing([
      {
        slug: 'navidad-26389',
        mockup_url: 'catalog/navidad/santa-claus/navidad-26389.jpg',
        artwork_url: 'art/navidad/santa-claus/navidad-26389.png',
      },
    ]);

    expect(listing.map((o) => o.key)).toEqual([
      'catalog/navidad/santa-claus/navidad-26389.jpg',
      'art/navidad/santa-claus/navidad-26389.png',
    ]);
  });

  it('acepta un array de cadenas', () => {
    expect(normalizeListing(['catalog/navidad/santa-claus/navidad-26389.jpg'])).toEqual([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
    ]);
  });

  it('acepta un listado de objetos con key', () => {
    expect(
      normalizeListing([{ key: 'art/navidad/santa-claus/navidad-26389.png' }]),
    ).toEqual([{ key: 'art/navidad/santa-claus/navidad-26389.png' }]);
  });
});

/**
 * El informe (`--dry-run`) es lo que el estudio lee para saber qué corregir en
 * el bucket. Con el bucket de hoy (la foto del 26429 y su arte plano todavía en
 * la raíz de las fotos) tiene que avisar de las dos, venga el listado del Worker
 * o de las claves.
 */
describe('el informe del sincronizador', () => {
  const claves = [
    'catalog/navidad/star-wars/navidad-26429.jpg',
    'catalog/navidad/star-wars/navidad-26429.png',
  ];
  const avisosEsperados = [
    ['doble-foto', 'catalog/navidad/star-wars/navidad-26429.jpg'],
    ['doble-foto', 'catalog/navidad/star-wars/navidad-26429.png'],
  ];

  async function informeDesde(payload: unknown, dir: string) {
    const listingPath = path.join(dir, 'listado.json');
    const reportPath = path.join(dir, 'informe.json');
    await writeFile(listingPath, JSON.stringify(payload), 'utf8');

    const { stderr } = await execFileAsync(process.execPath, [
      SCRIPT_PATH,
      '--listing',
      listingPath,
      '--dry-run',
      '--report',
      reportPath,
    ]);

    return {
      report: JSON.parse(await readFile(reportPath, 'utf8')) as {
        count: number;
        warnings: { code: string; key: string }[];
      },
      stderr,
    };
  }

  it('conserva los avisos y el recuento que ya calculó el Worker', async () => {
    await withTempDir(async (dir) => {
      const { report, stderr } = await informeDesde(await respuestaDelWorker(claves), dir);

      // El árbol solo trae la foto ganadora: recomponer los avisos desde él
      // perdía la foto perdedora, que es justamente la que sobra.
      expect(report.warnings.map((a) => [a.code, a.key])).toEqual(avisosEsperados);
      expect(report.count).toBe(2);
      expect(stderr).toContain('doble-foto: catalog/navidad/star-wars/navidad-26429.png');
    });
  });

  it('calcula los avisos cuando el listado son las claves', async () => {
    await withTempDir(async (dir) => {
      const { report } = await informeDesde(claves, dir);

      expect(report.warnings.map((a) => [a.code, a.key])).toEqual(avisosEsperados);
      expect(report.count).toBe(2);
    });
  });
});
