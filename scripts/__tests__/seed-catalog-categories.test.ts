import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { TAXONOMIA } from '../enrich-navidad.mjs';
import { filasCategorias } from '../seed-catalog-categories.mjs';

const MANIFEST = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../catalog-items.navidad.json'), 'utf8'),
) as Array<{ slug: string; category?: string }>;

describe('taxonomia del catalogo', () => {
  it('tiene las 12 ranuras cerradas con slug unico', () => {
    expect(TAXONOMIA).toHaveLength(12);
    expect(new Set(TAXONOMIA.map((c) => c.slug)).size).toBe(12);
  });

  it('el sort_order sigue el orden de la lista', () => {
    expect(TAXONOMIA.map((c) => c.sort_order)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
  });

  it('toda categoria usada en el manifiesto existe en la taxonomia', () => {
    const slugs = new Set(TAXONOMIA.map((c) => c.slug));
    const huerfanas = [...new Set(MANIFEST.map((e) => e.category))].filter(
      (categoria) => categoria && !slugs.has(categoria),
    );
    expect(huerfanas).toEqual([]);
  });

  it('el manifiesto usa las 12 ranuras', () => {
    const usadas = new Set(MANIFEST.map((e) => e.category));
    expect(usadas.size).toBe(12);
  });
});

describe('filasCategorias', () => {
  it('mapea la taxonomia a las columnas de catalog_categories', () => {
    expect(filasCategorias()).toEqual(
      TAXONOMIA.map((categoria) => ({
        slug: categoria.slug,
        name: categoria.name,
        sort_order: categoria.sort_order,
        is_active: true,
      })),
    );
  });
});
