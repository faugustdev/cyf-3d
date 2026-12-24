import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Palette, PenTool, ShoppingCart } from 'lucide-react';
import { getCatalogItem } from '../lib/catalog';
import { catalogPriceUsd, humanizeLabel } from '../lib/catalogCode';
import { bucketDesignToItem, findBucketDesign } from '../lib/bucketCatalog';
import { PriceTag } from '../components/PriceTag';
import type { CatalogItem } from '../lib/catalog';
import { useCompanyInfo } from '../hooks/useCompanyInfo';
import { useAuth } from '../hooks/useAuth';
import { useR2Labels } from '../hooks/useR2Labels';

/**
 * Ficha de un diseño del catálogo.
 *
 * Los tres CTA se muestran sólo cuando hay datos detrás de ellos:
 *   - "Ver y comprar" → sólo si el diseño tiene un producto comprable.
 *   - "Personalizar en 3D" → sólo si el diseño tiene un saved_design y el
 *     visitante tiene sesión (la biblioteca de diseños es privada).
 *   - "Consultar por WhatsApp" → siempre; es el canal de reserva para los
 *     diseños que aún no tienen arte plano.
 *
 * Un slug inexistente NO cae en la 404: la ficha explica que no lo encontró y
 * ofrece volver al catálogo o escribir por WhatsApp.
 */

/** Slug del modelo 3D al que lleva el CTA de personalización. */
const PERSONALIZE_MODEL_SLUG = 'franela-sencilla';

/**
 * Estado sin diseño que mostrar: el catálogo no se pudo cargar, o el diseño no
 * existe. Los dos comparten los mismos dos caminos de salida.
 */
function DetalleVacio({
  titulo,
  texto,
  whatsappUrl,
}: {
  titulo: string;
  texto: string;
  whatsappUrl: string;
}) {
  return (
    <div className="min-h-[60vh] bg-background font-urbanist text-foreground flex flex-col items-center justify-center px-4 text-center">
      <h1 className="text-2xl font-bold">{titulo}</h1>
      <p className="mt-2 text-muted-foreground">{texto}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          to="/catalogo"
          className="inline-flex items-center gap-2 rounded-xl border border-border px-5 py-3 font-semibold transition-colors hover:bg-muted"
        >
          <ArrowLeft size={16} />
          Volver al catálogo
        </Link>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl px-5 py-3 font-semibold transition-transform hover:scale-[1.02] active:scale-[0.98]"
          style={{ backgroundColor: 'var(--vibrant-orange)', color: 'var(--dark-text)' }}
        >
          <MessageCircle size={16} />
          Consultar
        </a>
      </div>
    </div>
  );
}

/** Fila de `catalog_items` con el slug del design al que pertenece. */
interface RowForSlug {
  slug: string;
  item: CatalogItem | null;
}

export function CatalogDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { info } = useCompanyInfo();
  const { authUser } = useAuth();
  // La fila va ligada a su slug: al navegar de un design a otro, la del
  // anterior no puede enriquecer el nuevo (ni con su precio ni con su título).
  const [row, setRow] = useState<RowForSlug | null>(null);
  const { tree, configured, error: listingError, loading: listingLoading } = useR2Labels();

  // El design sale del bucket (su etiqueta es el nombre de la carpeta y sus
  // rutas son las claves reales); la fila de la base de datos solo lo enriquece.
  const entry = useMemo(() => findBucketDesign(tree, slug ?? ''), [tree, slug]);
  const rowItem = row && row.slug === slug ? row.item : null;
  const item = useMemo(() => (entry ? bucketDesignToItem(entry, rowItem) : null), [entry, rowItem]);

  // Sin Worker configurado o con el Worker caído no se puede saber si el
  // diseño existe: no se consulta la base de datos y se explica el motivo.
  const unavailable = !configured || listingError;
  // La fila de este slug está pendiente hasta que se resuelve: hasta entonces
  // la ficha no se pinta, en vez de pintarse sin precio ni «Ver y comprar».
  const rowPending = !row || row.slug !== slug;
  const loading = !unavailable && (listingLoading || (entry !== null && rowPending));

  useEffect(() => {
    if (!slug || !entry) return;
    let cancelled = false;
    (async () => {
      try {
        const found = await getCatalogItem(slug);
        if (!cancelled) setRow({ slug, item: found });
      } catch (err) {
        // La fila solo enriquece: si falla, el design se ve con lo que dice el
        // bucket (título derivado y «Consultar precio»).
        console.error('[CatalogDetail] error cargando el diseño:', err);
        if (!cancelled) setRow({ slug, item: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, entry]);

  const whatsappUrl = useMemo(() => {
    const message = encodeURIComponent(
      `¡Hola! 👋 Me interesa el diseño "${item?.title ?? slug}" del catálogo de Navidad.`
    );
    return `https://wa.me/${info.phone}?text=${message}`;
  }, [info.phone, item?.title, slug]);

  // Personalizar en 3D exige sesión: la biblioteca de diseños es privada y
  // el configurador es una ruta protegida.
  const canPersonalize = Boolean(item?.designId && authUser);

  // El precio del diseño, en dólares. `null` cuando el negocio no lo fijó.
  const priceUsd = catalogPriceUsd(item?.priceCents ?? null);

  if (loading) {
    return (
      <div className="min-h-[60vh] bg-background flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (unavailable) {
    return (
      <DetalleVacio
        titulo="No pudimos cargar el catálogo"
        texto="Inténtalo de nuevo en un momento, o escríbenos y te atendemos por WhatsApp."
        whatsappUrl={whatsappUrl}
      />
    );
  }

  if (!item) {
    return (
      <DetalleVacio
        titulo="No encontramos ese diseño"
        texto="Puede que se haya retirado del catálogo. Escríbenos y lo buscamos."
        whatsappUrl={whatsappUrl}
      />
    );
  }

  return (
    <div className="bg-background font-urbanist text-foreground">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <Link
          to="/catalogo"
          className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft size={16} />
          Volver al catálogo
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <img
              // La key remonta la imagen al cambiar de diseño: si el
              // mockup anterior ya cayó al placeholder, el nuevo vuelve a
              // intentarlo y el atributo data-fallback no lo bloquea.
              key={item.slug}
              src={item.mockupUrl}
              alt={item.title}
              className="w-full h-full object-cover object-center"
              onError={(e) => {
                const img = e.currentTarget;
                // Sin mockup (bucket sin configurar o clave ausente) el
                // visitante vería el glifo de imagen rota del navegador:
                // se cambia por el placeholder real del sitio. El atributo
                // evita reintentar en bucle si el placeholder tampoco carga.
                if (img.dataset.fallback) return;
                img.dataset.fallback = 'true';
                img.src = '/placeholder.jpg';
              }}
            />
          </div>

          <div className="flex flex-col">
            <h1 className="text-3xl sm:text-4xl font-bold">{item.title}</h1>

            {item.label && (
              <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {humanizeLabel(item.label)}
              </p>
            )}

            {priceUsd !== null ? (
              <PriceTag amountUsd={priceUsd} size="lg" className="mt-3" />
            ) : (
              <p className="mt-3 text-lg font-semibold text-muted-foreground">Consultar precio</p>
            )}

            {item.sizes && item.sizes.length > 0 && (
              <div className="mt-5">
                <p className="text-sm font-semibold text-muted-foreground">Tallas disponibles</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.sizes.map((size) => (
                    <span key={size} className="rounded-lg border border-border px-3 py-1 text-sm font-medium">
                      {size}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-8 flex flex-col gap-3">
              {item.productId && (
                <Link
                  to={`/product/${item.productId}?design=${item.slug}`}
                  className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 font-bold transition-transform hover:scale-[1.02] active:scale-[0.98]"
                  style={{ backgroundColor: 'var(--electric-blue)', color: 'var(--dark-text)' }}
                >
                  <ShoppingCart size={18} />
                  Ver y comprar
                </Link>
              )}

              {canPersonalize && item.designId && (
                <Link
                  to={`/configurator/${PERSONALIZE_MODEL_SLUG}?design=${item.designId}`}
                  className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 font-bold transition-transform hover:scale-[1.02] active:scale-[0.98]"
                  style={{ backgroundColor: 'var(--vibrant-orange)', color: 'var(--dark-text)' }}
                >
                  <Palette size={18} />
                  Personalizar en 3D
                </Link>
              )}

              {/* Maquetador 2D: siempre disponible, incluso sin sesión y
                  aunque el diseño no tenga arte plano todavía. El visitante
                  sube su archivo y ve cómo queda en la prenda. El diseño
                  viaja en la URL para que llegue ya seleccionado. */}
              <Link
                to={`/maquetador?design=${item.slug}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 font-bold transition-transform hover:scale-[1.02] active:scale-[0.98]"
                style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
              >
                <PenTool size={18} />
                Maqueta en 2D
              </Link>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-border px-6 py-3.5 font-bold transition-colors hover:bg-muted"
              >
                <MessageCircle size={18} />
                Consultar por WhatsApp
              </a>
            </div>

            {!item.designId && (
              <p className="mt-4 text-sm text-muted-foreground">
                Este diseño todavía no está disponible para personalizar en 3D. Maquetalo en 2D
                o consúltanos y te decimos qué podemos hacer con él.
              </p>
            )}

            {item.designId && !authUser && (
              <p className="mt-4 text-sm text-muted-foreground">
                Inicia sesión para personalizar este diseño en el estudio 3D, o escríbenos y te
                lo preparamos.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
