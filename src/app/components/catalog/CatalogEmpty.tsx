import { FilterX, MessageCircle, PackageOpen } from 'lucide-react';

interface CatalogEmptyProps {
  /** Motivo del catálogo vacío — se le explica al visitante. */
  reason?: 'not-configured' | 'no-items' | 'no-results' | 'error';
  whatsappUrl?: string;
  /** Devuelve la vista completa cuando el filtro activo no dejó resultados. */
  onResetFilters?: () => void;
}

/**
 * Copy de cada motivo del estado vacío.
 *
 * Vive en un `Record` local (y no en i18n) porque es el patrón que ya usa
 * este componente: son cuatro estados fijos de degradación, no copy de
 * landings que cambie por campaña.
 */
const COPY: Record<NonNullable<CatalogEmptyProps['reason']>, { title: string; body: string }> = {
  'not-configured': {
    title: 'El catálogo se está preparando',
    body: 'Estamos cargando los diseños de Navidad. Escríbenos y te enviamos el catálogo por WhatsApp mientras tanto.',
  },
  'no-items': {
    title: 'Todavía no hay diseños publicados',
    body: 'Estamos terminando la colección. Vuelve pronto o escríbenos y te decimos qué hay disponible.',
  },
  'no-results': {
    title: 'Ningún diseño coincide con este filtro',
    body: 'Prueba a quitar los filtros para ver todos los diseños de Navidad.',
  },
  error: {
    title: 'No pudimos cargar el catálogo',
    body: 'Hubo un problema al conectarnos. Inténtalo de nuevo en un momento, o escríbenos y te atendemos por WhatsApp.',
  },
};

/**
 * Estado vacío del catálogo.
 *
 * Es el camino de degradación de la página: sin assets configurados, sin
 * ítems publicados o con el backend caído, el visitante recibe una
 * explicación y una vía de contacto en vez de una grilla vacía o imágenes
 * rotas.
 *
 * Los cuatro motivos se mantienen (`not-configured`, `error`, `no-results`,
 * `no-items`); el de `no-results` es el único que ofrece el reset de filtros,
 * porque los demás no tienen un filtro que deshacer.
 */
export function CatalogEmpty({ reason = 'no-items', whatsappUrl, onResetFilters }: CatalogEmptyProps) {
  const copy = COPY[reason];
  const showReset = reason === 'no-results' && Boolean(onResetFilters);

  return (
    <div className="text-center py-16 sm:py-24 px-4">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
        <PackageOpen size={24} style={{ color: 'var(--primary)' }} aria-hidden />
      </div>
      <h2 className="mt-5 text-xl sm:text-2xl font-bold">{copy.title}</h2>
      <p className="mt-2 max-w-md mx-auto text-sm sm:text-base text-muted-foreground">{copy.body}</p>
      {(whatsappUrl || showReset) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {showReset && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-2 rounded-xl border border-border px-6 py-3 font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <FilterX size={18} aria-hidden />
              Ver todos los diseños
            </button>
          )}
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl px-6 py-3 font-semibold transition-transform hover:scale-[1.02] active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              style={{ backgroundColor: 'var(--vibrant-orange)', color: 'var(--dark-text)' }}
            >
              <MessageCircle size={18} aria-hidden />
              Consultar por WhatsApp
            </a>
          )}
        </div>
      )}
    </div>
  );
}
