import { useEffect, useState } from 'react';
import { Palette, Sparkles, Clock, PackageOpen } from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../lib/supabase';
import { formatMoney } from '../lib/money';
import { useProductCatalog, type ProductCategory, type ProductModel } from '../hooks/useProductCatalog';
import type { Database } from '../types/supabase';
import { Badge } from './ui/badge';
import { Skeleton } from './ui/skeleton';

type Product = Database['public']['Tables']['products']['Row'];
type Availability = Product['availability'];

/**
 * Copy del estado vacío de la sección.
 *
 * El namespace `landing` no tiene una clave para este estado y el fichero de
 * copy (`src/i18n/locales/es/landing.json`) no es de esta tarea, así que el
 * texto vive aquí, centralizado como en `catalog/CatalogEmpty.tsx`.
 *
 * Solo aparece cuando no hay NADA personalizable: ni modelos 3D ni productos
 * con precio. El aviso no promete el catálogo: en ese escenario el destino
 * del catálogo también está vacío, así que la salida es el configurador 3D.
 */
const EMPTY_COPY = {
  title: 'Todavía no hay productos publicados',
  text: 'Estamos preparando la colección. Mientras tanto, diseña en 3D y mira cómo queda.',
};

/**
 * Importe del precio de un producto, listo para el copy de «Desde $…».
 *
 * `formatMoney` formatea en es-VE y escribe la moneda delante («USD 20,00»):
 * aquí se deja solo el número porque el símbolo y la palabra «Desde» ya
 * vienen en el copy (`products.fromPrice`).
 */
function priceAmount(price: number): string {
  return formatMoney(price, 'USD').replace(/\s?USD\s?/g, '').trim();
}

// ─── Availability config ───────────────────────────────────────────────────

const AVAILABILITY_CONFIG: Record<
  Availability,
  { label: string; className: string; show: boolean } | null
> = {
  available: null, // sin badge — estado por defecto, sin ruido visual
  made_to_order: {
    label: 'Pedido especial',
    className: 'border-amber-300 text-amber-700 bg-amber-50 dark:bg-amber-950/30',
    show: true,
  },
  out_of_stock: {
    label: 'Agotado',
    className: 'border-muted-foreground/30 text-muted-foreground bg-muted/50',
    show: true,
  },
  discontinued: { label: '', className: '', show: false },
};

// ─── Skeleton card ─────────────────────────────────────────────────────────

function ProductCardSkeleton() {
  return (
    <div className="bg-card rounded-2xl overflow-hidden border border-border shadow-lg">
      <Skeleton className="aspect-square w-full" />
      <div className="p-6 space-y-3">
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
        <div className="flex items-center justify-between pt-1">
          <Skeleton className="h-6 w-20" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

// ─── Model card (lo que se puede personalizar en 3D) ────────────────────────

/**
 * Card de un modelo 3D.
 *
 * Los modelos (`product_models`) son lo que el visitante puede personalizar
 * ahora mismo en el estudio 3D. Los productos (`products`) son la otra mitad:
 * artículos con precio y stock para comprar sin personalizar. Son catálogos
 * distintos, y por eso esta sección muestra los dos.
 *
 * El modelo lleva a su propia ruta del configurador (`/configurator/:slug`),
 * que es pública y no pide sesión.
 */
function ModelCard({ model, category }: { model: ProductModel; category?: ProductCategory }) {
  const { t } = useTranslation('landing');
  // La descripción a veces repite el nombre ("Franela Sencilla"): no se
  // muestra si no aporta nada.
  const description = model.description?.trim();
  const showDescription = Boolean(description) && description !== model.name.trim();

  return (
    <article className="group bg-card rounded-2xl overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-2 border border-border">
      <div className="relative aspect-square overflow-hidden bg-muted flex items-center justify-center p-4">
        {model.thumbnail_url ? (
          <img
            src={model.thumbnail_url}
            alt={model.name}
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          // Sin miniatura se muestra el icono de la categoría: es lo que
          // distingue al producto de los demás sin inventar una imagen.
          <span className="text-8xl leading-none" aria-hidden>
            {category?.icon ?? '📦'}
          </span>
        )}

        {category && (
          <div className="absolute top-3 left-3">
            <Badge variant="outline" className="text-xs font-semibold border-border bg-card/90 backdrop-blur">
              <span aria-hidden>{category.icon}</span> {category.name}
            </Badge>
          </div>
        )}
      </div>

      <div className="p-6">
        <Link to={`/configurator/${model.slug}`}>
          <h3 className="text-xl font-bold text-foreground hover:underline underline-offset-2">
            {model.name}
          </h3>
        </Link>
        {showDescription && (
          <p className="mt-1 mb-4 text-sm text-muted-foreground font-medium line-clamp-2">{description}</p>
        )}

        <div className="mt-4 flex items-center justify-between gap-3">
          <Link
            to={`/configurator/${model.slug}`}
            className="ml-auto inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white font-semibold transition-all hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            style={{ backgroundColor: 'var(--electric-blue)' }}
          >
            <Palette size={18} />
            {t('products.customizeModel')}
          </Link>
          <Link
            to="/maquetador"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-foreground underline underline-offset-4 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t('products.customize2d')}
          </Link>
        </div>
      </div>
    </article>
  );
}

// ─── Product card ──────────────────────────────────────────────────────────

function ProductCard({ product, onCustomize }: { product: Product; onCustomize: () => void }) {
  const { t } = useTranslation('landing');
  const availConfig = AVAILABILITY_CONFIG[product.availability ?? 'available'];

  // Ocultar productos discontinuados
  if (availConfig !== undefined && !availConfig?.show && availConfig !== null) return null;

  const isUnavailable = product.availability === 'out_of_stock';
  const isMadeToOrder = product.availability === 'made_to_order';

  // Solo se ofrece la personalización si el producto la admite de verdad: el
  // configurador solo tiene franela, así que una taza llevaría a un
  // configurador que no la representa. `is_customizable` es nullable y su
  // valor por defecto en la base de datos es `true`: solo el `false` explícito
  // esconde el CTA.
  const isCustomizable = product.is_customizable !== false;

  // `base_price` está en dólares. Mientras el negocio no lo confirme vale 0 y
  // no se pinta precio: «Desde $0,00» sería un precio falso (§7 de la spec).
  const hasPrice = product.base_price > 0;

  const actionClass =
    'flex items-center gap-2 px-4 py-2 rounded-lg text-white font-semibold transition-all hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100';

  return (
    <div
      className={`group bg-card rounded-2xl overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-300 hover:-translate-y-2 border border-border ${isUnavailable ? 'opacity-75' : ''}`}
    >
      {/* Image — clickeable al detalle */}
      <Link to={`/product/${product.id}`} className="block">
        <div className="relative aspect-square overflow-hidden bg-muted">
          <img
            src={product.image_url || ''}
            alt={product.name}
            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

          {/* Availability badge — top-left */}
          {availConfig && availConfig.show && (
            <div className="absolute top-3 left-3">
              <Badge variant="outline" className={`text-xs font-semibold ${availConfig.className}`}>
                {availConfig.label}
              </Badge>
            </div>
          )}
        </div>
      </Link>

      {/* Info */}
      <div className="p-6">
        <Link to={`/product/${product.id}`}>
          <h3 className="text-xl mb-1 font-bold text-foreground hover:underline underline-offset-2">
            {product.name}
          </h3>
        </Link>
        <p className="mb-3 text-sm text-muted-foreground font-medium line-clamp-2">
          {product.description}
        </p>

        {/* Lead time for made-to-order */}
        {isMadeToOrder && product.lead_time_days && (
          <div className="flex items-center gap-1.5 mb-3 text-xs text-amber-700 dark:text-amber-400">
            <Clock size={12} />
            <span>Tiempo de producción: {product.lead_time_days} días</span>
          </div>
        )}

        {/* Min order qty warning */}
        {(product.min_order_qty ?? 1) > 1 && (
          <p className="mb-3 text-xs text-muted-foreground font-medium">
            Pedido mínimo: <span className="font-bold text-foreground">{product.min_order_qty} unidades</span>
          </p>
        )}

        <div className="flex items-center justify-between gap-3">
          {hasPrice && (
            <span className="text-lg font-bold" style={{ color: 'var(--vibrant-orange)' }}>
              {t('products.fromPrice', { price: priceAmount(product.base_price) })}
            </span>
          )}

          {isUnavailable ? (
            <button
              type="button"
              disabled
              className={`ml-auto ${actionClass}`}
              style={{ backgroundColor: 'var(--electric-blue)' }}
            >
              Agotado
            </button>
          ) : isCustomizable ? (
            <button
              type="button"
              onClick={onCustomize}
              className={`ml-auto ${actionClass}`}
              style={{ backgroundColor: 'var(--electric-blue)' }}
            >
              <Palette size={18} />
              {t('products.customize')}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────

export function ProductGrid() {
  const navigate = useNavigate();
  const { t } = useTranslation('landing');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  // Los modelos 3D: lo que se puede personalizar ahora mismo.
  const { categories, models, loading: modelsLoading } = useProductCatalog();

  useEffect(() => {
    async function fetchProducts() {
      try {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .neq('availability', 'discontinued')
          .order('name');

        if (error) throw error;
        setProducts(data || []);
      } catch (error) {
        console.error('Error fetching products:', error);
      } finally {
        setLoading(false);
      }
    }

    fetchProducts();
  }, []);

  const handleCustomize = () => navigate('/configurator');

  const isLoading = loading || modelsLoading;
  const hasModels = models.length > 0;
  const hasProducts = products.length > 0;

  return (
    <section id="productos" className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 bg-background">
      <div className="max-w-7xl mx-auto">
        {/* Section Header */}
        <div className="text-center mb-12 sm:mb-16">
          <h2 className="text-3xl sm:text-4xl md:text-5xl mb-4 font-bold text-foreground">
            {t('products.title')}
            <span style={{ color: 'var(--vibrant-orange)' }}>{t('products.titleHighlight')}</span>
          </h2>
          <p className="text-base sm:text-lg md:text-xl max-w-2xl mx-auto text-muted-foreground font-medium">
            {t('products.description')}
          </p>
        </div>

        {/* Products Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            {Array.from({ length: 4 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        ) : !hasModels && !hasProducts ? (
          // Ninguna sección queda pelada: sin nada personalizable se explica y
          // se ofrece el configurador 3D, no un encabezado solo. El catálogo
          // puede estar vacío también, así que no se manda allí.
          <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card px-6 py-12 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
              <PackageOpen size={24} style={{ color: 'var(--primary)' }} aria-hidden />
            </div>
            <h3 className="mt-5 text-xl font-bold text-foreground">{EMPTY_COPY.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground sm:text-base">{EMPTY_COPY.text}</p>
            <Link
              to="/configurator/franela-sencilla"
              className="mt-6 inline-flex items-center gap-2 rounded-xl border border-border px-6 py-3 font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {t('designs.emptyCta')}
            </Link>
          </div>
        ) : (
          <>
            {/* Lo personalizable en 3D: los modelos que ya existen. */}
            {hasModels && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                {models.map((model) => (
                  <ModelCard
                    key={model.id}
                    model={model}
                    category={categories.find((c) => c.id === model.category_id)}
                  />
                ))}
              </div>
            )}

            {/* Artículos con precio y stock, cuando los hay. */}
            {hasProducts && (
              <>
                {hasModels && (
                  <h3 className="mt-16 mb-8 text-center text-2xl sm:text-3xl font-bold text-foreground">
                    {t('products.buyTitle')}
                  </h3>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
                  {products.map((product) => (
                    <ProductCard key={product.id} product={product} onCustomize={handleCustomize} />
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {/* CTA */}
        <div className="mt-16 text-center">
          <div className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-orange-500 to-yellow-400 rounded-full">
            <Sparkles className="text-white" size={20} />
            <span className="text-white font-bold">{t('products.freeShipping')}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
