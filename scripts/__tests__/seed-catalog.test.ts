import { describe, it, expect } from 'vitest';
import { toCatalogRow } from '../seed-catalog.mjs';

/** Una entrada de manifiesto tal y como la deja la ingesta. */
function entrada(extra: Record<string, unknown> = {}) {
  return {
    slug: 'navidad-26429',
    title: 'Mandalorian',
    category: 'navidad',
    tags: ['mandalorian'],
    mockup_url: 'catalog/navidad/star-wars/navidad-26429.jpg',
    artwork_url: null,
    product_id: null,
    design_id: null,
    price_cents: null,
    sizes: null,
    sort_order: 0,
    is_public: true,
    ...extra,
  };
}

const CATEGORIAS = new Map([['navidad', 'cat-1']]);

describe('toCatalogRow', () => {
  it('mapea el diseño a la fila de catalog_items', () => {
    const fila = toCatalogRow(entrada(), 'folder-1', CATEGORIAS);
    expect(fila.slug).toBe('navidad-26429');
    expect(fila.title).toBe('Mandalorian');
    expect(fila.mockup_url).toBe('catalog/navidad/star-wars/navidad-26429.jpg');
    expect(fila.category_id).toBe('cat-1');
    expect(fila.tags).toEqual(['mandalorian']);
    expect(fila.folder_id).toBe('folder-1');
  });

  it('NO toca precio, talla ni producto si el manifiesto no los trae', () => {
    // Es lo que evita que reejecutar la semilla borre los precios que
    // aplicó `apply-garment-pricing.mjs`: en un upsert, una columna ausente
    // no se modifica.
    const fila = toCatalogRow(entrada(), 'folder-1', CATEGORIAS);
    expect('price_cents' in fila).toBe(false);
    expect('sizes' in fila).toBe(false);
    expect('product_id' in fila).toBe(false);
  });

  it('escribe los campos comerciales cuando el manifiesto sí los trae', () => {
    const fila = toCatalogRow(
      entrada({ product_id: 'prod-1', price_cents: 1200, sizes: ['S', 'M'] }),
      'folder-1',
      CATEGORIAS,
    );
    expect(fila.product_id).toBe('prod-1');
    expect(fila.price_cents).toBe(1200);
    expect(fila.sizes).toEqual(['S', 'M']);
  });

  it('no escribe el arte plano si el manifiesto no lo trae', () => {
    const fila = toCatalogRow(entrada(), 'folder-1', CATEGORIAS);
    expect(fila.artwork_url).toBeNull();
  });

  it('escribe el arte plano cuando el manifiesto lo trae', () => {
    const fila = toCatalogRow(
      entrada({ artwork_url: 'art/navidad/star-wars/navidad-26429.png' }),
      'folder-1',
      CATEGORIAS,
    );
    expect(fila.artwork_url).toBe('art/navidad/star-wars/navidad-26429.png');
  });

  it('copia la clave completa del manifiesto sin tocar la raíz', () => {
    const fila = toCatalogRow(
      entrada({
        mockup_url: 'catalog/navidad/star-wars/navidad-26429.jpg',
        artwork_url: 'art/navidad/star-wars/navidad-26429.png',
        label: 'star-wars',
      }),
      'folder-1',
      CATEGORIAS,
    );

    expect(fila.mockup_url).toBe('catalog/navidad/star-wars/navidad-26429.jpg');
    expect(fila.artwork_url).toBe('art/navidad/star-wars/navidad-26429.png');
    expect(fila.label).toBe('star-wars');
  });

  it('deja la categoría en NULL si el slug no está en la taxonomía', () => {
    const fila = toCatalogRow(entrada({ category: 'inexistente' }), 'folder-1', CATEGORIAS);
    expect(fila.category_id).toBeNull();
  });
});
