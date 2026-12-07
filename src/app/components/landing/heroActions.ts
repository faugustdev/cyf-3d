/**
 * Destinos de los CTA del hero.
 *
 * Estas rutas son la FUENTE DE VERDAD de los CTA de la portada: el hero y el
 * CTA final leen de aquí, y `heroActions.test.ts` las fija.
 *
 * Los CTA del hero MUERTOS son el bug que motivó este trabajo: los botones
 * «Empezar a Diseñar» y «Ver Ejemplos» no tenían `onClick` y no llevaban a
 * ninguna parte (spec §1.2). Un botón sin destino es un CTA decorativo, así
 * que ahora cada CTA es un `<Link>` de `react-router-dom` y su ruta vive en
 * este fichero: cambiar una ruta aquí cambia el destino del CTA y hace caer
 * el test.
 */

/** Rutas del router que usa la portada. */
export const HERO_ROUTES = { catalog: '/catalogo', configurator: '/configurator/franela-sencilla' } as const;

/**
 * CTA del hero con su destino y su clave de copy.
 *
 * `countLabelKey` es la variante con el recuento real del catálogo
 * («Explorar los 292 diseños»); `labelKey` es la variante sin número
 * («Explorar los diseños»).
 */
export const HERO_ACTIONS = {
  primary: { labelKey: 'hero.ctaPrimary', countLabelKey: 'hero.ctaPrimaryCount', href: HERO_ROUTES.catalog },
  secondary: { labelKey: 'hero.ctaSecondary', href: HERO_ROUTES.configurator },
} as const;
