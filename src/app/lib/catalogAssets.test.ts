import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

/**
 * La base de datos, el manifiesto y el listado del Worker guardan CLAVES del
 * bucket relativas a su raíz (`catalog/…` las fotos de venta, `art/…` el arte
 * plano), no URLs: el dominio se decide en el despliegue con
 * VITE_CATALOG_ASSET_BASE.
 */
describe('bucketAsset', () => {
  beforeEach(() => {
    // Sin versión por defecto: los tests de URL fija no quieren el `?v=`.
    vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('resuelve una clave de la raíz de las fotos', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    expect(bucketAsset('catalog/navidad/santa-claus/navidad-26389.jpg')).toBe(
      'https://cdn.cyfcustom.site/catalog/navidad/santa-claus/navidad-26389.jpg',
    );
  });

  it('resuelve una clave de la raíz del arte plano', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    expect(bucketAsset('art/navidad/santa-claus/navidad-26389.png')).toBe(
      'https://cdn.cyfcustom.site/art/navidad/santa-claus/navidad-26389.png',
    );
  });

  it('tolera las claves de antes, que eran relativas a catalog/', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    // Hasta que la base de datos se resincronice sigue habiendo rutas sin
    // raíz: se asume la de las fotos, y ninguna imagen se queda sin servir.
    expect(bucketAsset('navidad/santa-claus/navidad-26389.jpg')).toBe(
      'https://cdn.cyfcustom.site/catalog/navidad/santa-claus/navidad-26389.jpg',
    );
  });

  it('no duplica la barra cuando la base ya termina en una', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site/');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    const url = bucketAsset('catalog/navidad/santa-claus/navidad-26389.jpg');
    // Se quita el esquema para no contar el '//' de 'https://'.
    expect(url.replace(/^https?:\/\//, '')).not.toContain('//');
    expect(url).toBe('https://cdn.cyfcustom.site/catalog/navidad/santa-claus/navidad-26389.jpg');
  });

  it('añade la versión a la URL cuando está configurada', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '2');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    // La versión cambia la URL y, con ella, la entrada de caché del edge: es
    // lo que purga las copias servidas sin las cabeceras CORS nuevas.
    expect(bucketAsset('catalog/navidad/santa-claus/navidad-26389.jpg')).toBe(
      'https://cdn.cyfcustom.site/catalog/navidad/santa-claus/navidad-26389.jpg?v=2',
    );
    expect(bucketAsset('art/navidad/santa-claus/navidad-26389.png')).toBe(
      'https://cdn.cyfcustom.site/art/navidad/santa-claus/navidad-26389.png?v=2',
    );
  });

  it('no añade parámetro de versión cuando no está configurada', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    expect(bucketAsset('catalog/navidad/santa-claus/navidad-26389.jpg')).not.toContain('?');
  });

  it('dice si hay base configurada', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', '');
    vi.resetModules();
    const sinBase = await import('./catalogAssets');
    expect(sinBase.isCatalogConfigured()).toBe(false);

    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const conBase = await import('./catalogAssets');
    expect(conBase.isCatalogConfigured()).toBe(true);
  });
});
