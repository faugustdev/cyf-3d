# Rediseño de la landing y del catálogo de CYF Custom — Diseño

- **Fecha:** 2026-12-07
- **Estado:** aprobado por el usuario (alcance: *spec completo, con IA*)
- **Spec relacionado:** `docs/superpowers/specs/2026-12-07-catalogo-navidad-design.md`
- **Plan relacionado:** `docs/superpowers/plans/2026-12-07-catalogo-navidad.md` (cerrado, mergeado en `main`)

---

## 1. Contexto

### 1.1 Lo que reportó el usuario

> «mira ningun boton sirve — https://www.cyfcustom.site/»

Diagnóstico ejecutado con el navegador embebido y con REA (Brave headless vía
`mcp__rea__capture_browser_scenario`). La web carga, React hidrata, el CSS
aplica, Supabase responde 200 y el toggle de tema reacciona. El problema no es
la web caída: es que **los botones principales de la home no hacen nada**.

### 1.2 Los tres botones muertos (verificado)

| Botón | Archivo | Causa | Alcance |
|---|---|---|---|
| «Empezar a Diseñar» | `src/app/components/HeroSection.tsx:32-37` | `<button>` **sin `onClick`**. Nunca lo tuvo: el fichero no cambia desde `ff916bc` (primer commit) y el base `3c3e541` lo tenía igual. | Preexistente |
| «Ver Ejemplos» | `src/app/components/HeroSection.tsx:38-42` | Ídem, sin `onClick` | Preexistente |
| «Ver carrito» | `src/app/components/Navbar.tsx:49` | El handler sí existe (`setCartOpen(true)`), pero `CartDrawer` **solo se monta en `ConsumerLayout.tsx:19`** y `LandingPage.tsx` renderiza `<Navbar />` sin ese layout → el átomo se activa y no hay drawer que se abra. | Preexistente |

Además, la home tiene tres secciones rotas o vacías:

- **«Elige tu base»** (`ProductGrid.tsx:166`, `<section id="productos">`) renderiza
  0 tarjetas porque la tabla `products` tiene **0 filas** en el remoto. El
  encabezado queda pelado, sin cards ni CTA.
- **El hero no dice qué se vende.** El texto actual es «Si puedes imaginarlo,
  podemos hacerlo realidad»: emotionally bueno, comercialmente mudo. Es
  exactamente el error que describen los estudios de print-on-demand: *«un hero
  débil no dice casi nada»*.
- **El catálogo no aparece en la home.** Los 292 designs solo se ven en
  `/catalogo`, enlazado desde el Navbar. La home no tiene «cómo funciona», ni
  señales de confianza, ni destacados, ni precios.

### 1.3 Referencia: ingeniería inversa de Mora2

El usuario eligió a Mora2 como referencia («me gusta mucho
`https://tienda.mora2.com/#inicio`») y pidió ingeniería inversa con RAE.

**Evidencia:** `ev_4cc871ae718414f3bad0754036d0135fcb007c25cf807155b8b775b1ed12dc5b`
(captura REA, Chromium 158 headless, 190 eventos de red, DOM completo,
`completeness.status = complete`, `missing_sections = []`).

**No es Shopify.** Es una app estática con esta arquitectura:

- `config.js` — **un único archivo editado a mano**, compartido por tienda y panel:
  `supabaseUrl`, `anonKey`, `maxPrendas: 5`, `porPagina: 12`, `whatsapp`,
  `turnstileSiteKey` y la tabla `PAGOS` (`pago_movil`, `zelle`, `binance`,
  `efectivo`), cada uno con su `nombre` y sus `datos` (banco, teléfono, RIF, titular).
- **Supabase** con 4 RPC: `catalogo_disenos`, `categorias_tienda`, `catalogo_stock`,
  `recargo_tienda`. Los previews salen de Storage con **URLs firmadas**
  (`/storage/v1/object/sign/vault-previews/<hash>.webp`).
- `supabase-js` 2.45.4 (UMD, jsDelivr), Turnstile anti-bot, chat de GoHighLevel
  (LeadConnector), RUM de Cloudflare.
- **Tokens CSS** (dark puro): `--m2-bg:#0A0A0A`, `--m2-purple:#7C3AED`,
  `--m2-font-h:'Syne'`, `--m2-font-b:'DM Sans'`, `--m2-r:14px`,
  `--m2-ease:cubic-bezier(0.4,0,0.2,1)`.

**Su embudo, transcrito del sitio:**

1. H1 «Tu diseño. Tu prenda.» + «Elige el diseño, el corte, el color y la talla:
   nosotros lo estampamos.» + «Envíos a nivel nacional · Caracas en 48 a 72 horas».
2. «¿POR DÓNDE QUIERES EMPEZAR?» → «Por el diseño › Explora más de 1900 diseños…»
   / «Por la prenda › 3 opciones…» + botón «Continuar».
3. **Diseños**: chips de categoría **con contador y candado** (solo 1 de 27
   abierto), buscador por nombre/código/franquicia, cards con mockup + **código**
   (`M2-1968`) + **precio** («desde $20.00»), botón «Ver más diseños (24)».
4. **Gate**: «Originales está abierto a todos. El resto, con tu correo.» →
   «Desbloquea el catálogo completo · 1928 diseños más» → verificación por
   código de 6 dígitos + Turnstile + «no te enviaremos publicidad».
5. **Prendas**: «Elige la prenda y luego tu diseño.» → Franela Regular Caballero
   $20 / Franela Regular Dama $20 / Franela Oversize Unisex $25.
6. **Probador virtual**: fondo negro/blanco, zoom (−/+), flechas entre diseños y
   entre vistas, instrucciones de gestos, CTA «Ponerlo en una prenda · desde $20.00».
7. **Tu carrito** (subtotal + Continuar) → 8. «¿Cómo vas a pagar?» → «Reporta tu pago».

**Lo que CYF ya tiene y encaja con esto:** Supabase + RPC + Storage, un
configurador 3D real (Babylon) que es **mejor** que su probador 2D, y 292
diseños ya indexados en `catalog_items`.

### 1.4 Decisiones tomadas por el usuario

| # | Decisión | Respuesta |
|---|---|---|
| D1 | Camino principal de la web | **Catálogo primero**: el visitante ve los designs, elige uno, lo personaliza en 3D y compra. |
| D2 | Qué hacer con `products` vacía | **Sembrar el catálogo real** (franela, taza, termo). |
| D3 | Alcance del spec | **Completo, con IA**: incluye nombrar y categorizar los 292 designs con visión artificial. |

---

## 2. Objetivo

Que la home de `cyfcustom.site` sea una tienda de mercado: **nada decorativo**,
cada botón con una acción real, el producto y el precio visibles desde el
primer scroll, y un catálogo cuyos designs tienen nombre y categoría en vez de
`navidad-26389`.

## 3. No objetivo (fuera de alcance)

- El **gate de correo** de Mora2 (captación de leads). CYF no lo ha pedido y
  con 292 designs no hace falta para mostrarlos.
- **Migrar a un `config.js` estático.** CYF ya tiene su propio equivalente:
  `.env` (infraestructura) + `company_info` (datos del negocio). Lo que falta es
  la tabla de métodos de pago como datos (§5.1.3).
- **Adoptar la paleta dark/púrpura** de Mora2. CYF es crema + naranja + azul.
- **Rehacer el configurador 3D.** Ya funciona y es la ventaja competitiva.
- **Publicar en Vercel** (lo hace el usuario).
- **Rotar credenciales**, tocar `.GCC/`, o reescribir la nota del vault.

---

## 4. Qué se copia de la referencia y qué no

| Patrón de Mora2 | En CYF | Nota |
|---|---|---|
| H1 de dos frases cortas + sub que explica las decisiones de compra | Sí | Adaptado a la voz de CYF (§6.1) |
| Una promesa de entrega concreta con plazo | Sí, **pero el plazo lo confirma el negocio** | No se inventa un SLA (§6.1, §12) |
| CTA primario único + CTA secundario | Sí | Ambos **funcionales** |
| «¿Por dónde empiezas?» con dos caminos | **No** | D1 fija catálogo primero; dos CTA de igual peso confunden |
| Chips de categoría con contador | Sí, **con IA** (§5.2) | Requiere categorías reales |
| Buscador por nombre/código | Sí | Búsqueda sobre `title`/`tags`/`code` |
| Cards con mockup + código + precio | Sí | El código se deriva del slug: `NA-26389` |
| 3 pasos «cómo funciona» | Sí | |
| Prendas con precio y CTA «Personalizar» | Sí (D2) | |
| Probador virtual | Ya existe (Babylon) | CYF lo supera: modelo 3D real |
| Métodos de pago como datos | Sí | Tabla `payment_methods` |
| Paleta, tipografía, radio, easing | Parcial | Se conservan los tokens de CYF; se suman radio y easing (§5.5) |

---

## 5. Arquitectura

### 5.1 Datos

#### 5.1.1 Categorías del catálogo

`catalog_items` no tiene categoría. Migración nueva
`supabase/migrations/20260916000000_catalog_categories.sql`:

```sql
CREATE TABLE IF NOT EXISTS catalog_categories (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE catalog_items
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES catalog_categories(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS catalog_items_category_sort_idx
  ON catalog_items (category_id, sort_order) WHERE is_public = TRUE;
```

RLS: lectura anónima de `catalog_categories` (todas las activas), escritura solo
admin (`get_user_role(auth.uid()) = 'admin'`), con el mismo patrón que
`catalog_items`.

La taxonomía es de **12 ranuras cerradas** (§5.2.2): la IA debe elegir
exactamente una, con `otros` como respaldo. Una categoría por fila significa
que no puede haber un design «Navidad + Regalos»; se resuelve con `tags`
(text[]) para los matices.

#### 5.1.2 `products` sembrado

Se siembran 3 productos. `products` ya tiene lo necesario
(`name`, `base_price NUMERIC(12,2)`, `category TEXT`, `description`,
`image_url`, `is_customizable`, `availability`, `min_order_qty`,
`lead_time_days`, `print_techniques TEXT[]`, `tags TEXT[]`).

Antes, se siembran las filas de `product_categories` que falten (Franelas,
Tazas, Termos) y se usa **su `slug`** en `products.category` — ese campo es
TEXT, no una FK, así que tiene que coincidir con el slug de la categoría.

| Producto | `products.category` | `is_customizable` | Notas |
|---|---|---|---|
| Franela sencilla | slug de la categoría Franelas | `true` | `print_techniques = {DTF}`, `model_3d_url = NULL` |
| Taza | slug de la categoría Tazas | `false` | El configurador 3D solo tiene franela: la taza no es personalizable en 3D |
| Termo | slug de la categoría Termos | `false` | Ídem |

`products.model_3d_url` se deja en `NULL`: **ningún componente lo lee** (solo
aparece en el tipo generado). El modelo 3D vive en
`product_models.model_url`, que el configurador ya consume, y para la franela
ya está sembrado (`franela-sencilla`).

`is_customizable = false` en taza y termo es **deliberado**: el CTA
«Personalizar» de esas cards no debe llevar a un configurador que no puede
representarlas. Verificar que `ProductGrid` y `ProductDetailPage` respeten ese
flag antes de sembrar; si no lo respetan, es un arreglo del mismo trabajo.

`base_price` lo fija el negocio (§12). `products` no tiene `slug`, así que la
ruta del configurador sigue siendo el `product_models.slug` (`franela-sencilla`).

#### 5.1.3 Métodos de pago como datos

```sql
CREATE TABLE IF NOT EXISTS payment_methods (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  instructions TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

Seeds: `pago_movil` (Pago Móvil), `zelle` (Zelle), `binance` (Binance Pay),
`efectivo` (Efectivo). Es el equivalente exacto de la tabla `PAGOS` de Mora2,
con un campo `instructions` en vez de `datos`.

Los datos concretos (banco, teléfono, RIF, titular) salen de `company_info`
(`bank_rif`, `zelle_email`) y se copian a `instructions` al sembrar.
`CheckoutPage` pasa a leer de `payment_methods` en vez de interpolar campos
sueltos de `company_info`.

#### 5.1.4 ⚠️ La trampa de las unidades de precio

En el esquema actual conviven **dos unidades distintas**:

- `products.base_price` es **NUMERIC(12,2) → dólares** (`$20.00`).
  El código hace `product.base_price.toFixed(2)`.
- `catalog_items.price_cents` es **INTEGER → centavos** (`1500` = $15).

El catálogo usa `formatMoney` (es-VE, USD). **Regla del proyecto: en
`catalog_items` siempre centavos; en `products` siempre dólares.** Cualquier
`price_cents: 2000` que se quiera decir «$20» es un error de ×100.

El catálogo **no tiene** precio por diseño todavía: los 292 items traen
`price_cents = null`. Para las cards con precio (Mora2 muestra «desde $20.00»
en cada card) hace falta un precio base. Diseño:

- `catalog_items.price_cents` = precio de la franela sencilla con ese diseño.
- La card muestra `formatMoney(priceCents / 100)` con el prefijo «desde».
- Si `price_cents` es `null`, **la card no muestra precio** (nunca «desde
  $0,00»). El estado degradado está permitido y es explícito.
- El precio real lo confirma el negocio (§12). El trabajo siembra con el valor
  que se le pase; si no se pasa, el catálogo se publica sin precios y la card
  lo omite.

#### 5.1.5 `sizes` por diseño

`catalog_items.sizes TEXT[]` existe. Se siembra con las tallas del negocio
(p. ej. `['S','M','L','XL','XXL']` para franelas). Si el negocio no define
tallas, se deja `NULL` y la UI no muestra selector de talla.

### 5.2 Enriquecimiento con IA de los 292 designs

#### 5.2.1 Entrada

`~/Google Drive/My Drive/JGraficos-Groups/navidad/` — **350 JPG planos**, sin
carpetas y sin nombres descriptivos (`photo_2026-10-05_06-33-34_26389.jpg`).
Los 292 únicos son los del manifiesto `catalog-items.navidad.json`.

De ahí sale el problema que este trabajo resuelve: las cards se titulan
`navidad-26389` mientras la referencia muestra «Sed de victoria · M2-1968».

#### 5.2.2 Taxonomía cerrada (12 ranuras)

`regalos`, `santa`, `renos`, `arbol`, `nacimiento`, `angeles`, `estrellas`,
`invierno`, `familia`, `tipografia`, `animales`, `otros`.

Cada design recibe **exactamente una** categoría de la lista.

#### 5.2.3 Reglas de nombre

- Español, **máx. 30 caracteres**, sin emoji.
- Describir el sujeto («Reno con bufanda»), no el color de la foto.
- Prohibido empezar por «Navidad» o «Diseño de»: la colección ya es Navidad.
- El nombre es un título, no un identificador: nada de guiones bajos ni de
  prefijos de slug. Se admiten tildes (`«Árbol con luces»»).
- Sin repetir el nombre del design: si dos designs salen con el mismo nombre,
  se añade un matiz («Reno con bufanda (perfil)»).
- El nombre va al `title` de la card y al `alt` de la imagen, así que tiene que
  leerse bien en una línea.

#### 5.2.4 Proceso

1. **Prueba de humo con 10 imágenes** para calibrar la taxonomía y el estilo de
   nombre. El usuario valida ese lote antes de continuar.
2. Lote completo en grupos de ~20, con salida JSON validada contra un esquema
   estricto: `{ slug, title, category, tags[] }`.
3. La salida se **mergea en `catalog-items.navidad.json`** (campos nuevos
   `title`, `category`, `tags`, `code`), y ese manifiesto enriquecido **se
   commitea**. La IA no se vuelve a ejecutar nunca: el enriquecimiento es
   determinista a partir del manifiesto commiteado.
4. `scripts/seed-catalog.mjs` se actualiza para escribir `category_id` (resuelto
   por `slug` de la categoría) y `title`.

Herramienta de visión: el CLI de `mcode-tools` (understanding de imágenes),
según la skill `mcode-tools-master`. Si el CLI no expone understanding de
imágenes en esta máquina, la alternativa es el subagente
`aiyou-team-mcode:coding-multimodal-looker`. **No se inventa un sustituto**: si
ninguna vía funciona, el spec se ejecuta solo en la parte de la landing y el
catálogo publica con los slugs.

#### 5.2.5 El código corto de la card

`NA-<id del telegram>`, derivado del slug: `navidad-26389` → `NA-26389`.
Se deriva en el cliente (`catalogCode(slug)`), no se almacena: el slug ya es
único y estable.

### 5.3 Componentes de la landing

Nuevos en `src/app/components/landing/`, uno por sección, cada uno con una
sola responsabilidad:

| Componente | Qué hace | Depende de |
|---|---|---|
| `HeroSection.tsx` (reescrito) | H1, sub, promesa, CTA primario/secundario, visual de producto | `catalog_items` (para el contador) |
| `HowItWorks.tsx` | Los 3 pasos | nada |
| `FeaturedDesigns.tsx` | Tira de 8-12 designs con mockup, nombre, código y precio | `catalog_items` + `catalog_categories` |
| `CategoryChips.tsx` | Chips con contador, generados desde `catalog_categories` | `catalog_categories` |
| `TrustStrip.tsx` | Envío, técnicas, métodos de pago, garantía | `payment_methods` + `company_info` |
| `ForBusiness.tsx` | 3 casos de uso (personal / corporativo / eventos), cada uno con CTA a WhatsApp | `company_info` |
| `FinalCta.tsx` | Banda de cierre con el CTA primario | nada |
| `ProductGrid.tsx` (existente, se corrige) | Grid de `products` con CTA «Personalizar» | `products` |

`LandingPage.tsx` los compone en ese orden y **monta `<CartDrawer />`**
(el bug §1.2).

Hook nuevo `src/app/hooks/useFeaturedCatalog.ts`: **una sola fuente de datos
para la home** — lee los items públicos ordenados por `sort_order` y las
categorías con su contador, y devuelve ambos. Así el contador del hero, el
sub de la sección y los chips salen siempre del mismo sitio y no pueden
discrepar entre sí. El guardián `isCatalogConfigured()` que ya usa
`CatalogPage` se aplica aquí igual: sin asset base configurada, la home cae al
estado degradado de §7 en vez de enseñar cards mudas.

`src/app/lib/catalog.ts` se amplía con:
- `listCatalogItems({ categorySlug?, limit? })` → filtrado por categoría real.
- `listCatalogCategories()` → las 12 ranuras con su contador de items públicos.

`CatalogPage` pasa a filtrar por `category_id` real en vez de derivar
colecciones del prefijo del slug (R-8.1 queda obsoleto).

### 5.4 Copy

Todos los textos nuevos van en `src/i18n/locales/es/landing.json` (namespace
`landing`, el que ya usa `HeroSection` y `ProductGrid`). Ningún texto en
español dentro del JSX.

### 5.5 Tokens

`src/styles/theme.css` se amplía, sin tocar la paleta:

```css
--radius: 14px;        /* el radio de Mora2 */
--radius-sm: 8px;
--ease: cubic-bezier(0.4, 0, 0.2, 1);
```

**Tipografía: se mantiene Urbanist.** Mora2 empareja Syne (display) + DM Sans
(body); CYF usa Urbanist para todo desde `fonts.css` (`* { font-family: 'Urbanist' }`).
Añadir una segunda familia para 4 títulos cuesta ~40 KB y un bundle de estilos
y no aporta tanto como el contraste de **escala y peso**. Si más adelante se
quiere una display, es un cambio de una línea en `fonts.css`.

**Paleta: intacta.** El naranja como texto sobre crema (~2,1:1 en claro) es
deuda preexistente de todo el sitio (R-8.9), no se arregla solo aquí.

---

## 6. Copy de la landing

### 6.1 Hero

- **Eyebrow:** «Hecho en Mérida, Venezuela · Impresión DTF a todo color»
- **H1:** «Tu diseño. Tu franela.»
- **Sub:** «Elige un diseño de nuestro catálogo, mira cómo queda sobre la prenda
  en 3D y personalízalo antes de pedirlo.»
- **Promesa:** «Envíos a toda Venezuela · [PLAZO]» — el plazo lo confirma el
  negocio (§12). Hasta entonces se omite la línea, no se inventa.
- **CTA primario:** «Explorar los diseños» → `/catalogo`. El número sale de los
  datos: si hay catálogo, «Explorar los 292 diseños»; si no hay ninguno o no se
  puede contar, «Explorar los diseños». **El 292 no se escribe a mano en el
  copy**: es el recuento real de items públicos, y si el catálogo cambia, el
  texto cambia con él.
- **CTA secundario:** «Diseñar en 3D desde cero» → `/configurator/franela-sencilla`
- **Visual:** un mockup real del catálogo (el primero en `sort_order`) o, si el
  catálogo está vacío, un render del modelo 3D de la franela. **Se elimina la
  foto genérica de Unsplash**, que no dice qué se vende.

### 6.2 «Elige tu diseño»

- Título: «Elige tu diseño»
- Sub: «[N] diseños listos para estampar. Elige el que más te guste y mira cómo
  queda en la prenda.» — **[N] es el recuento real** de items públicos; si el
  catálogo está vacío, el sub cae a «Elige el que más te guste y mira cómo
  queda en la prenda.»
- Chips: una por categoría, con contador (`Regalos (24)`).
- Botón: «Ver todos los diseños →» → `/catalogo`

### 6.3 «Elige tu prenda»

- Título: «Elige tu prenda»
- Sub: «Franelas, tazas y termos. Personaliza los que se pueden personalizar en
  3D.»
- Cada card: nombre, precio («Desde $20,00»), CTA «Personalizar» →
  `/configurator/franela-sencilla` (solo si `is_customizable`).

### 6.4 «¿Cómo funciona?»

1. **Elige tu diseño** — «Explora el catálogo y mira el diseño sobre la prenda.»
2. **Personalízalo en 3D** — «Sube tu foto o elige uno de nuestros diseños y
   colócalo donde quieras. Ves el precio al instante.»
3. **Lo imprimimos y te llega** — «Impresión DTF a todo color, sin mínimo de
   unidades. Pagas como te quede cómodo y lo enviamos a toda Venezuela.»

### 6.5 «Para tu empresa»

Tres tarjetas, cada una con su CTA a WhatsApp (`wa.me/<company_info.phone>`):

- **Uso personal** — «Cumpleaños, aniversarios y fechas especiales: tu frase, tu
  foto o tu diseño en una franela que no existe en ningún otro clóset.»
- **Uso corporativo** — «Uniformes, merchandising y franelas para eventos, con
  tu logo o el diseño de tu empresa.»
- **Uso creativo** — «Tu marca de ropa, tu banda o tu emprendimiento: lleva tu
  idea del boceto a la franela y mírala en 3D antes de pedir.»

### 6.6 Confianza

Cuatro datos, todos verificables, sin inventar nada:
técnicas de impresión (DTF, sublimación), envío nacional, métodos de pago (de
`payment_methods`), y el plazo de entrega confirmado.

---

## 7. Estados vacíos y degradación

Regla: **ninguna sección puede quedar pelada**. Cada sección degradable tiene un
estado diseñado, no un hueco.

| Situación | Comportamiento |
|---|---|
| `catalog_items` vacía o `VITE_CATALOG_ASSET_BASE` sin definir | «Elige tu diseño» muestra un aviso con CTA a `/configurator/franela-sencilla`. **El hero nunca desaparece**: su CTA primario pasa a «Diseñar en 3D desde cero». |
| `products` vacía | «Elige tu prenda» muestra el mismo patrón de aviso. |
| `payment_methods` vacía | La banda de confianza omite el bloque de pagos, sin hueco. |
| `price_cents` nulo | La card omite el precio. Nunca «$0,00». |
| Imagen del catálogo rota | `onError` → `/placeholder.jpg` (patrón ya establecido en `CatalogCard` y `CatalogDetailPage`). |
| Sin plazo de entrega confirmado | Se omite la línea del hero. |

Esta matriz se implementa reutilizando el patrón que ya existe en
`CatalogEmpty.tsx` y en los cuatro motivos de estado vacío de `CatalogPage`
(`not-configured` > `error` > `no-results` > `no-items`).

---

## 8. Accesibilidad y responsive

- Los CTA del hero son enlaces reales (`react-router-dom` `<Link>`) cuando
  navegan, y `<button>` con `onClick` cuando disparan una acción. Ningún CTA
  decorativo: si no hay destino, no se renderiza.
- Foco visible en todos los CTA; el anillo usa `--ring`.
- Los chips de categoría llevan `aria-pressed`.
- Cada card es un `<article>` con el nombre como enlace y la imagen con `alt`
  igual al nombre.
- `prefers-reduced-motion` respetado en las animaciones de entrada.
- Responsive: hero apilado en móvil; grid de designs 2 columnas en móvil y 4
  en `lg`; "cómo funciona" en columna única en móvil y 3 columnas en `md`.

---

## 9. Pruebas y verificación

**Unitarias (vitest):**
- `catalogCode('navidad-26389')` → `'NA-26389'`.
- `useFeaturedCatalog` con backend de pruebas: devuelve N items ordenados,
  filtra por categoría, y devuelve vacío sin petar.
- Los helpers de precio: `price_cents` → `formatMoney` correcto; `null` → sin
  precio, no «$0,00».
- Cada estado vacío de §7 tiene su motivo y su CTA correctos (extender el
  patrón de `CatalogPage`).

**Integración de los CTA:** un test que compruebe que los CTA del hero apuntan
a `/catalogo` y `/configurator/franela-sencilla` respectivamente. Es la
regresión que motivó este trabajo: sin test, los botones vuelve a morir.

**Verificación manual en navegador real** (Brave headless vía MCP `rea`, o el
navegador embebido): recorrer la home, pulsar los dos CTA del hero, comprobar
que se llega, abrir un design, llegar a la prenda, llegar al carrito, y llegar
al checkout.

**Gates:** `npm run typecheck` (0 errores), `npm run test` (38 + nuevos en
verde), `npm run build` (OK), `git status` limpio.

---

## 10. Fases

| Fase | Contenido | Depende de |
|---|---|---|
| **A. Datos** | Migración de `catalog_categories` + `payment_methods`; sembrar `products`; enrichcer los 292 designs con IA (§5.2); actualizar `seed-catalog.mjs`; sembrar `catalog_items` y `payment_methods`. | Credenciales (`.envrc.secrets`) + R2 activado + imágenes subidas. |
| **B. Landing** | Componentes nuevos, copy, tokens, `CartDrawer` montado, `ProductGrid` corregido, `catalog.ts` ampliado, `CatalogPage` con categorías reales. | Fase A para ver los datos; el código se puede escribir en paralelo. |
| **C. Verificación** | Tests, typecheck, build, recorrido en navegador real. | A + B. |

**Fase A está bloqueada por las credenciales** (las mismas que bloquean la
Task 10 del plan de Navidad: `.envrc.secrets` vacío, R2 sin activar,
`VITE_CATALOG_ASSET_BASE` sin definir). La fase B se puede implementar y
verificar enteramente sin ellas.

---

## 11. Fuera de alcance

Recordatorio explícito para no colar trabajo: el gate de correo y Turnstile,
la paleta de Mora2, una segunda tipografía, rehacer el configurador 3D,
publicar en Vercel, panel de admin para el catálogo o los métodos de pago,
rotar credenciales, y la publicación del spec en el vault.

---

## 12. Entradas que debe dar el negocio

Sin estos datos el trabajo se publica degradado, no se inventa nada:

1. **Precios**: `products.base_price` de franela, taza y termo, y
   `catalog_items.price_cents` de los designs (o la regla para calcularlo).
2. **Plazo de entrega** para la línea de promesa del hero.
3. **Tallas** disponibles por producto (`catalog_items.sizes`).
4. **Datos de los métodos de pago** (banco, teléfono, RIF, titular de Pago
   Móvil; correo y titular de Zelle; Binance Pay ID).
5. **Mínimo de unidades** por producto (`min_order_qty`).

---

## 13. Criterios de aceptación

1. Los dos CTA del hero **navegan** a `/catalogo` y `/configurator/franela-sencilla`.
   Verificado en navegador real, no por lectura del código.
2. El botón del carrito **abre el drawer** en la home.
3. La home muestra: hero con H1, sub, 2 CTA, promesa de envío, «¿Cómo
   funciona?» con 3 pasos, tira de designs con nombre/código/precio, «Elige tu
   prenda» con 3 productos, «Para tu empresa» con 3 casos, banda de confianza y
   CTA final.
4. Las cards del catálogo muestran **nombre legible y código** (`NA-26389`), no
   `navidad-26389`.
5. Los chips de categoría muestran su **contador** y filtran de verdad.
6. Ninguna sección queda pelada: §7 verificado con el catálogo y con `products`
   vacíos.
7. `npm run typecheck` → 0. `npm run test` → todos en verde. `npm run build` → OK.
8. Ningún color hardcodeado en el JSX nuevo: todo por token de `theme.css`.
9. Ningún texto en español dentro del JSX: todo en `landing.json`.

---

## 14. Riesgos

| Riesgo | Mitigación |
|---|---|
| El enriquecimiento con IA produce nombres deficientes o repetidos | Lote de humo de 10 validado por el usuario antes del lote completo; reglas explícitas de nombre; el manifiesto enriquecido se commitea y se puede re-corregir a mano sin volver a pagar la IA |
| 292 imágenes = coste alto de inferencia | Se paga una sola vez: el resultado se commitea. Lote de humo primero para calibrar |
| La web se publica sin `products` ni precios sembrados | §7: estados vacíos designed; el catálogo sin precio omite el precio |
| `is_customizable` no respetado por `ProductGrid`/`ProductDetailPage` | Se verifica antes de sembrar; si no se respeta, es arreglo del mismo trabajo |
| El nuevo `category_id` rompe `CatalogPage` | El cambio va con test de regresión de la matriz de filtros (§9) |
| Coste de `base_price` vs `price_cents` mal interpretado | §5.1.4 lo declara explícitamente; test unitario de conversión |
