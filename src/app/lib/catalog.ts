import { supabase } from './supabase';
import { bucketAsset } from './catalogAssets';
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
  /**
   * Etiqueta del diseño: el nombre de su carpeta en R2.
   *
   * La web la lee de la base de datos, y la base de datos la escribe
   * `scripts/sync-catalog-labels.mjs` leyendo los nombres de los
   * directorios del bucket: nadie la escribe a mano.
   */
  label: string | null;
  /**
   * Slug de la categoría del diseño. `undefined` cuando la consulta no
   * embebió la categoría (la consulta simple no la pide).
   */
  categorySlug?: string | null;
  /** Nombre de la categoría del diseño. `undefined` sin la categoría embebida. */
  categoryName?: string | null;
}

/** Una categoría del catálogo con su contador de designs públicos. */
export interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
  count: number;
}

/** Filtros de la lista de ítems del catálogo. */
export interface ListCatalogItemsOptions {
  /** Slug de `design_folders`: la colección pública. Lo usa `useCatalog`. */
  collection?: string;
  /** Slug de `catalog_categories`: la taxonomía real del catálogo. */
  categorySlug?: string;
  /** Embebe la categoría en cada ítem (para filtrar la tira en el cliente). */
  includeCategory?: boolean;
  /** Máximo de ítems devueltos. */
  limit?: number;
}

/** Lista de ítems con el total de ítems públicos que cumplen el filtro. */
export interface CatalogItemsPage {
  items: CatalogItem[];
  /** Total de ítems públicos que cumplen el filtro, no el número de filas. */
  total: number;
}

type CatalogItemRow = Database['public']['Tables']['catalog_items']['Row'];
type CatalogCategoryRow = Database['public']['Tables']['catalog_categories']['Row'];

/**
 * Fila que acepta el mapeo.
 *
 * `category_id` y `tags` son opcionales porque la tabla `catalog_items` ya
 * existía antes de la migración de categorías: el catálogo puede publicarse
 * contra una base de datos que todavía no tenga esas columnas. `category` es
 * el embed de `catalog_categories`, que solo aparece si la consulta lo pide.
 */
type CatalogItemRowInput = Omit<CatalogItemRow, 'category_id' | 'tags'> &
  Partial<Pick<CatalogItemRow, 'category_id' | 'tags'>> & {
    category?: { slug?: string | null; name?: string | null } | null;
  };

/** Mapea una fila de la base de datos a la forma CatalogItem del frontend. */
export function toCatalogItem(row: CatalogItemRowInput): CatalogItem {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    // Las rutas de la base de datos son claves del bucket: se resuelven aquí
    // y el resto de la web solo ve URLs absolutas.
    artworkUrl: row.artwork_url ? bucketAsset(row.artwork_url) : null,
    mockupUrl: bucketAsset(row.mockup_url),
    productId: row.product_id,
    designId: row.design_id,
    priceCents: row.price_cents,
    sizes: row.sizes,
    sortOrder: row.sort_order,
    label: row.label ?? null,
    categorySlug: row.category?.slug ?? undefined,
    categoryName: row.category?.name ?? undefined,
  };
}

/**
 * Compone el `select` de la consulta de ítems.
 *
 * PostgREST solo admite filtrar por un recurso embebido si ese recurso
 * aparece en el select, y solo recorta las filas padre cuando el embed es
 * `!inner`: sin él devuelve TODAS las filas padre con el embed a null, es
 * decir, sin filtrar.
 *
 * El embed de la carpeta es `!inner` porque la colección se filtra por
 * `folder.slug`. El de la categoría usa `!inner` cuando se filtra por
 * categoría (mismo motivo) y un join normal cuando solo se pide la
 * categoría: con `!inner` un diseño sin categoría desaparecería.
 */
function buildCatalogSelect(options: ListCatalogItemsOptions): string {
  const parts: string[] = ['*'];
  if (options.collection) parts.push('folder:design_folders!inner(slug)');
  if (options.categorySlug) parts.push('category:catalog_categories!inner(slug, name)');
  else if (options.includeCategory) parts.push('category:catalog_categories(slug, name)');
  return parts.join(', ');
}

/**
 * Filas del catálogo de la respuesta.
 *
 * El `select` se compone en runtime (cada filtro necesita su embed), así que
 * TypeScript no puede inferir las columnas de la consulta: la forma de la
 * fila se fija a mano en `CatalogItemRowInput`.
 */
function toCatalogRows(data: unknown): CatalogItemRowInput[] {
  return Array.isArray(data) ? (data as CatalogItemRowInput[]) : [];
}

/**
 * Lista los ítems publicados del catálogo, del primero al último por
 * sort_order.
 *
 * La RLS ya limita esto a is_public = true, pero el filtro es explícito para
 * que la consulta siga siendo correcta si algún día se relaja la política.
 */
export async function listCatalogItems(
  options: ListCatalogItemsOptions = {},
): Promise<CatalogItem[]> {
  const { items } = await listCatalogItemsWithTotal(options);
  return items;
}

/**
 * Igual que `listCatalogItems`, pero devuelve también el total de ítems
 * públicos que cumplen el filtro.
 *
 * El total NO es el número de filas devueltas: la landing muestra el
 * recuento real del catálogo («Explorar los 292 diseños») mientras la tira de
 * destacados solo trae unos pocos. `count: 'exact'` hace que PostgREST
 * cuente todas las filas que cumplen el filtro, sin límite.
 */
export async function listCatalogItemsWithTotal(
  options: ListCatalogItemsOptions = {},
): Promise<CatalogItemsPage> {
  const { collection, categorySlug, limit = 500 } = options;

  const query = supabase
    .from('catalog_items')
    .select(buildCatalogSelect(options), { count: 'exact' })
    .eq('is_public', true);

  if (collection) query.eq('folder.slug', collection);
  if (categorySlug) query.eq('category.slug', categorySlug);

  const { data, error, count } = await query
    .order('sort_order', { ascending: true })
    .limit(limit);

  if (error) throw new Error(`listCatalogItems failed: ${error.message}`);

  const items = toCatalogRows(data).map(toCatalogItem);
  return { items, total: typeof count === 'number' ? count : items.length };
}

/**
 * Lista las categorías activas del catálogo con su contador de designs
 * públicos.
 *
 * Las categorías sin designs NO se omiten: un chip con contador 0 es
 * información, no ruido (dice que esa ranura de la taxonomía está vacía).
 */
export async function listCatalogCategories(): Promise<CatalogCategory[]> {
  const { data, error } = await supabase
    .from('catalog_categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) throw new Error(`listCatalogCategories failed: ${error.message}`);

  const rows: CatalogCategoryRow[] = data ?? [];
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      count: await countPublicCatalogItems(row.id),
    })),
  );
}

/** Cuenta los ítems públicos de una categoría. */
async function countPublicCatalogItems(categoryId: string): Promise<number> {
  const { count, error } = await supabase
    .from('catalog_items')
    .select('id', { count: 'exact' })
    .eq('is_public', true)
    .eq('category_id', categoryId);

  if (error) throw new Error(`countPublicCatalogItems failed: ${error.message}`);
  return count ?? 0;
}

/**
 * Categorías activas, sin contador.
 *
 * El contador lo pone quien conoce la lista que se va a pintar: con el
 * catálogo dinámico esa lista sale del bucket, y contar en la base de datos
 * daría un número que no cuadra con las cards.
 *
 * @returns Las categorías activas, en el orden de `sort_order`.
 */
export async function listCatalogCategoryRefs(): Promise<Omit<CatalogCategory, 'count'>[]> {
  const { data, error } = await supabase
    .from('catalog_categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) throw new Error(`listCatalogCategoryRefs failed: ${error.message}`);

  const rows: CatalogCategoryRow[] = data ?? [];
  return rows.map((row) => ({ id: row.id, slug: row.slug, name: row.name }));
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
