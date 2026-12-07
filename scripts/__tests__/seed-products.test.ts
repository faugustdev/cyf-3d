import { describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  PRODUCT_CATEGORY_SEEDS,
  parseProductSeeds,
  readProductSeeds,
  toProductRow,
} from '../seed-products.mjs';

const execFileAsync = promisify(execFile);

const SCRIPT_PATH = fileURLToPath(new URL('../seed-products.mjs', import.meta.url));

/**
 * Credenciales de mentira: el script tiene que fallar por los DATOS, nunca
 * por la configuración. La key real nunca se toca ni se imprime.
 */
const FAKE_ENV = {
  ...process.env,
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'clave-de-mentira',
};

/** Crea un directorio temporal con ficheros de prueba y lo devuelve. */
async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), 'cyf-seed-products-test-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Escribe un fichero de datos del negocio en `<dir>/scripts/seed-data/`. */
async function writeSeedData(dir: string, contents: unknown): Promise<string> {
  const dataDir = path.join(dir, 'scripts', 'seed-data');
  await mkdir(dataDir, { recursive: true });
  const filePath = path.join(dataDir, 'products.json');
  await writeFile(filePath, JSON.stringify(contents, null, 2), 'utf8');
  return filePath;
}

describe('readProductSeeds', () => {
  it('falla si el fichero de precios no existe', async () => {
    await withTempDir(async (dir) => {
      await expect(readProductSeeds(path.join(dir, 'no-existe.json'))).rejects.toThrow(
        /faltan los precios del negocio/i,
      );
    });
  });

  it('falla si un precio es 0', async () => {
    await withTempDir(async (dir) => {
      const filePath = await writeSeedData(dir, {
        products: [{ name: 'Franela sencilla', category: 'franelas', base_price: 0 }],
        sizes: [],
      });

      await expect(readProductSeeds(filePath)).rejects.toThrow(/faltan los precios del negocio/i);
      await expect(readProductSeeds(filePath)).rejects.toThrow(/franela sencilla/i);
    });
  });

  it('falla si el precio no es un numero', async () => {
    await withTempDir(async (dir) => {
      const filePath = await writeSeedData(dir, {
        products: [{ name: 'Taza', category: 'tazas', base_price: 'gratis' }],
        sizes: [],
      });

      await expect(readProductSeeds(filePath)).rejects.toThrow(/faltan los precios del negocio/i);
    });
  });

  it('acepta los precios reales del negocio y devuelve las tallas', async () => {
    await withTempDir(async (dir) => {
      const filePath = await writeSeedData(dir, {
        products: [{ name: 'Franela sencilla', category: 'franelas', base_price: 20 }],
        sizes: ['S', 'M', 'L'],
      });

      const { products, sizes } = await readProductSeeds(filePath);

      expect(products).toHaveLength(1);
      expect(products[0].name).toBe('Franela sencilla');
      expect(products[0].base_price).toBe(20);
      expect(sizes).toEqual(['S', 'M', 'L']);
    });
  });

  it('acepta una lista de tallas vacia', async () => {
    await withTempDir(async (dir) => {
      const filePath = await writeSeedData(dir, {
        products: [{ name: 'Taza', category: 'tazas', base_price: 15 }],
        sizes: [],
      });

      const { sizes } = await readProductSeeds(filePath);

      expect(sizes).toEqual([]);
    });
  });
});

describe('parseProductSeeds', () => {
  it('falla si el json esta malformado', () => {
    expect(() => parseProductSeeds('{not json')).toThrow(/no es un json válido/i);
  });

  it('falla si no hay lista de productos', () => {
    expect(() => parseProductSeeds('{"products":[]}')).toThrow(/no contiene la lista "products"/i);
  });

  it('falla si un producto no tiene nombre', () => {
    expect(() =>
      parseProductSeeds('{"products":[{"category":"tazas","base_price":10}]}'),
    ).toThrow(/no tiene "name"/i);
  });

  it('falla si un producto no tiene categoría', () => {
    expect(() =>
      parseProductSeeds('{"products":[{"name":"Taza","base_price":10}]}'),
    ).toThrow(/no tiene "category"/i);
  });
});

describe('categorías de producto', () => {
  it('produce los slugs correctos', () => {
    expect(PRODUCT_CATEGORY_SEEDS.map((category) => category.slug)).toEqual([
      'franelas',
      'tazas',
      'termos',
    ]);
  });

  it('produce los nombres correctos', () => {
    expect(PRODUCT_CATEGORY_SEEDS.map((category) => category.name)).toEqual([
      'Franelas',
      'Tazas',
      'Termos',
    ]);
  });

  it('ordena las categorías de 0 a 2 y deja el icono vacío', () => {
    expect(PRODUCT_CATEGORY_SEEDS.map((category) => category.sort_order)).toEqual([0, 1, 2]);
    for (const category of PRODUCT_CATEGORY_SEEDS) {
      expect(category.icon).toBe('');
    }
  });
});

describe('toProductRow', () => {
  const franela = toProductRow({
    name: 'Franela sencilla',
    category: 'franelas',
    base_price: 20,
    description: '',
    print_techniques: ['DTF'],
    tags: [],
    min_order_qty: 1,
    lead_time_days: null,
  });

  it('solo la franela es personalizable', () => {
    expect(franela.is_customizable).toBe(true);
    expect(toProductRow({ ...franela, category: 'tazas' }).is_customizable).toBe(false);
    expect(toProductRow({ ...franela, category: 'termos' }).is_customizable).toBe(false);
  });

  it('deja model_3d_url en null porque nadie lo lee', () => {
    expect(franela.model_3d_url).toBeNull();
  });

  it('guarda la franela con impresión DTF', () => {
    expect(franela.print_techniques).toEqual(['DTF']);
  });

  it('guarda la categoría como slug y el precio en dólares', () => {
    expect(franela.category).toBe('franelas');
    expect(franela.base_price).toBe(20);
  });
});

describe('seed-products (CLI)', () => {
  it('falla si el fichero de precios no existe', async () => {
    await withTempDir(async (dir) => {
      await expect(
        execFileAsync(process.execPath, [SCRIPT_PATH], { cwd: dir, env: FAKE_ENV }),
      ).rejects.toThrow(/faltan los precios del negocio/i);
    });
  });

  it('falla si un precio es 0 y no siembra nada', async () => {
    await withTempDir(async (dir) => {
      await writeSeedData(dir, {
        products: [
          { name: 'Franela sencilla', category: 'franelas', base_price: 0 },
          { name: 'Taza', category: 'tazas', base_price: 12 },
        ],
        sizes: [],
      });

      await expect(
        execFileAsync(process.execPath, [SCRIPT_PATH], { cwd: dir, env: FAKE_ENV }),
      ).rejects.toThrow(/faltan los precios del negocio/i);
    });
  });
});
