import { describe, it, expect, vi, afterEach } from 'vitest';

/**
 * El manifiesto (catalog-items.navidad.json) guarda CLAVES RELATIVAS
 * (`na/<slug>.jpg`), no URLs: el dominio del bucket se decide en el
 * despliegue con VITE_CATALOG_ASSET_BASE. Por eso el test usa una clave
 * relativa y no una URL absoluta.
 */
describe('catalogAsset', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('une la base y la ruta con una sola barra', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { catalogAsset } = await import('./catalogAssets');

    expect(catalogAsset('na/abc.jpg')).toBe('https://cdn.cyfcustom.site/catalog/na/abc.jpg');
    expect(catalogAsset('na/abc.jpg')).toMatch(/^.*\/catalog\/na\/abc\.jpg$/);
  });

  it('no duplica la barra cuando la base ya termina en una', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site/');
    vi.resetModules();
    const { catalogAsset } = await import('./catalogAssets');

    const url = catalogAsset('na/abc.jpg');
    // Se quita el esquema para no contar el '//' de 'https://'.
    expect(url.replace(/^https?:\/\//, '')).not.toContain('//');
    expect(url).toBe('https://cdn.cyfcustom.site/catalog/na/abc.jpg');
  });

  it('acepta la clave relativa tal cual la guarda el manifiesto', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { catalogAsset } = await import('./catalogAssets');

    // Clave RELATIVA, no URL: el prefijo /catalog/ lo pone la función.
    expect(catalogAsset('na/navidad-26389.jpg')).toBe(
      'https://cdn.cyfcustom.site/catalog/na/navidad-26389.jpg',
    );
  });

  it('avisa cuando no hay base configurada', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', '');
    vi.resetModules();
    const { isCatalogConfigured } = await import('./catalogAssets');

    expect(isCatalogConfigured()).toBe(false);
  });

  it('considera configurado el catalogo cuando hay base', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { isCatalogConfigured } = await import('./catalogAssets');

    expect(isCatalogConfigured()).toBe(true);
  });
});
