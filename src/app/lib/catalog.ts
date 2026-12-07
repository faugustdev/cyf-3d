import { supabase } from './supabase';
import { catalogAsset } from './catalogAssets';
import type { Database } from '../types/supabase';

/**
 * Cliente de datos del catálogo público.
 *
 * Un ítem del catálogo es la ficha de venta de un diseño. Apunta siempre a un
 * mockup (la foto de venta) y, opcionalmente, a:
 *   - artworkUrl: el PNG plano imprimible, necesario para personalizar en 3D
 *   - productId: un producto comprable para el flujo de carrito existente
 *   - designId: un saved_design que el configurador 3D puede cargar
 *
 * Cuando artworkUrl es null el diseño se puede seguir viendo y presupuestando,
 * pero no personalizar en 3D: la UI esconde ese CTA en lugar de mostrarlo roto.
 *
 * La BD guarda CLAVES RELATIVAS (`na/<slug>.jpg`, `art/<slug>.png`); la URL
 * absoluta se resuelve aquí, en la capa de datos, para que el dominio lo
 * decida VITE_CATALOG_ASSET_BASE en el despliegue y nunca se congele en los
 * datos.
 */

export interface CatalogItem {
  id: string;
  slug: string;
  title: string;
  artworkUrl: string | null;
  mockupUrl: string;
  productId: string | null;
  designId: string | null;
  priceCents: number | null;
  sizes: string[] | null;
  sortOrder: number;
}

type CatalogItemRow = Database['public']['Tables']['catalog_items']['Row'];

/** Mapea una fila de la base de datos a la forma CatalogItem del frontend. */
export function toCatalogItem(row: CatalogItemRow): CatalogItem {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    artworkUrl: row.artwork_url ? catalogAsset(row.artwork_url) : null,
    mockupUrl: catalogAsset(row.mockup_url),
    productId: row.product_id,
    designId: row.design_id,
    priceCents: row.price_cents,
    sizes: row.sizes,
    sortOrder: row.sort_order,
  };
}

/**
 * Lista los ítems publicados del catálogo, del primero al último por
 * sort_order.
 *
 * `collection` filtra por el slug de la carpeta de diseño (la colección
 * pública). PostgREST sólo admite filtrar por un recurso embebido si ese
 * recurso aparece en el select, y sólo recorta las filas padre cuando el
 * embed es `!inner`: sin él devuelve TODAS las filas padre con el embed a
 * null, es decir, sin filtrar.
 *
 * La RLS ya limita esto a is_public = true, pero el filtro es explícito para
 * que la consulta siga siendo correcta si algún día se relaja la política.
 */
export async function listCatalogItems(
  options: { collection?: string; limit?: number } = {},
): Promise<CatalogItem[]> {
  const { collection, limit = 500 } = options;

  if (!collection) {
    const { data, error } = await supabase
      .from('catalog_items')
      .select('*')
      .eq('is_public', true)
      .order('sort_order', { ascending: true })
      .limit(limit);

    if (error) throw new Error(`listCatalogItems failed: ${error.message}`);
    return (data ?? []).map(toCatalogItem);
  }

  const { data, error } = await supabase
    .from('catalog_items')
    .select('*, folder:design_folders!inner(slug)')
    .eq('is_public', true)
    .eq('folder.slug', collection)
    .order('sort_order', { ascending: true })
    .limit(limit);

  if (error) throw new Error(`listCatalogItems failed: ${error.message}`);
  return (data ?? []).map(toCatalogItem);
}

/** Devuelve un ítem publicado por su slug público, o null si no existe. */
export async function getCatalogItem(slug: string): Promise<CatalogItem | null> {
  const { data, error } = await supabase
    .from('catalog_items')
    .select('*')
    .eq('slug', slug)
    .eq('is_public', true)
    .maybeSingle();

  if (error) throw new Error(`getCatalogItem failed: ${error.message}`);
  return data ? toCatalogItem(data) : null;
}
