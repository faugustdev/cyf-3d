# Landing y catálogo de CYF Custom — Plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDA: usa `superpowers:subagent-driven-development` para
> ejecutar este plan tarea por tarea. Los pasos usan checkboxes (`- [ ]`).

**Objetivo:** Que la home de `cyfcustom.site` sea una tienda de mercado: ningún botón
decorativo, cada CTA con una acción real, producto y precio visibles desde el primer
scroll, y un catálogo cuyos 292 designs tienen nombre y categoría en vez de `navidad-26389`.

**Arquitectura:** La spec es la fuente de verdad (`docs/superpowers/specs/2026-12-07-landing-cyf-custom-design.md`).
Dos migraciones nuevas (`catalog_categories`, `payment_methods`), un hook único
(`useFeaturedCatalog`) que alimenta hero, destacados y chips desde la misma consulta, ocho
componentes nuevos en `src/app/components/landing/`, y un pipeline de enriquecimiento con
visión artificial que nombra y categoriza los 292 designs antes de sembrarlos.

**Stack:** React 18 + TypeScript estricto + Vite 5 + Tailwind v4 + Supabase (Postgres, RLS,
Storage) + vitest 2.

## Fuente de verdad

**Cada implementador lee la spec antes de tocar nada.** Las secciones entre paréntesis son
las de la spec. La spec trae el SQL exacto, el copy literal, la matriz de estados vacíos y
los criterios de aceptación; este plan añade las trampas del repo y los nombres exactos de
las interfaces.

## Restricciones globales

Aplican a todas las tareas:

- **Idioma:** todo el código, los comentarios y el copy en español. Ningún texto en español
  dentro del JSX: el copy vive en `src/i18n/locales/es/landing.json`.
- **Colores:** nunca hardcodear. Solo tokens de `src/styles/theme.css`: `var(--background)`,
  `var(--foreground)`, `var(--card)`, `var(--primary)`, `var(--muted-foreground)`,
  `var(--border)`, `var(--vibrant-orange)` (#FF6B35), `var(--electric-blue)` (#00B4D8),
  `var(--dark-text)` (#0F172A), `var(--rose)` (#CB8587), `var(--olive)` (#8E8B63),
  `var(--beige)` (#D6D4AD). Los nuevos `--radius`, `--radius-sm` y `--ease` también.
- **Tipografía:** se mantiene Urbanist (aplicada en `src/styles/fonts.css` con
  `* { font-family: 'Urbanist' }`). **No** añadir una segunda familia.
- **Errores:** `throw new Error(...)` explícito en la capa de datos; nunca `catch {}` mudo;
  nunca `any` sin justificación.
- **Límite:** 500 líneas por fichero. Interfaces públicas tipadas explícitamente.
  `import type` para imports solo-de-tipos.
- **RLS:** toda escritura en Supabase desde el anon key es imposible. Las siembras usan la
  service-role key, que se lee del entorno y **nunca se commitea ni se imprime**.
- **Nada de secretos en el chat ni en el repo.**
- **Accesibilidad:** foco visible en todos los CTA (anillo `var(--ring)`),
  `aria-pressed` en los chips de categoría, `<article>` por card con el nombre como enlace,
  `alt` de la imagen igual al nombre del design, y `prefers-reduced-motion` respetado en
  las animaciones de entrada.
- **Git:** una tarea = un commit. El mensaje del commit describe lo que el commit hace, sin
  afirmaciones que no se puedan verificar en su propio árbol.
- **`dist/`** ya no está versionado (commit `4c62d20`): tras `npm run build` hay que
  `git checkout -- dist/` si apareciera, y nunca `git add dist/`.
- **Los ficheros de la spec y del plan no se tocan** salvo que la tarea lo diga.

## Trampas del repo (leer antes de escribir código)

1. **Unidades de precio:** `products.base_price` está en **dólares** (`toFixed(2)`);
   `catalog_items.price_cents` está en **centavos** (entero). `price_cents: 2000` es
   «$20,00», no «$2.000,00». (Spec §5.1.4)
2. **`products.model_3d_url` no lo lee ningún componente.** El modelo 3D vive en
   `product_models.model_url`. (Spec §5.1.2)
3. **`.supabase/` real + symlinks `supabase/config.toml` y `supabase/.temp`**: la CLI de
   Supabase busca siempre `supabase/`. No los borres.
4. **`supabase` sin `SUPABASE_TELEMETRY_DISABLED=1`** → PermissionDenied al escribir
   `~/.supabase/telemetry.json`. Exportar siempre.
5. **`npm` necesita `export npm_config_cache="$PWD/.npm-cache"`**: el cache global es
   root-owned → EPERM.
6. **`wrangler` necesita `export WRANGLER_LOG_PATH="$PWD/.wrangler-logs"`** y **`--remote`
   es obligatorio**: sin él escribe en `.wrangler/state/v3/r2/` y reporta éxito en falso.
7. **`git filter-branch`/`scripts/review-package` fallan si BASE no es ancestro de HEAD**:
   para paquetes de revisión, construir el diff a mano con `git diff`.
8. **`rm -rf` está bloqueado**: usar `/Users/august/.minimax/bin/mavis-trash -- "<ruta>"`.
   `/tmp` no es escribible: usar `$TMPDIR/scratch`.
9. **La CLI de Supabase sin `SUPABASE_ACCESS_TOKEN`** responde «Access token not provided».
   El token del usuario vive en `.envrc.secrets` (ignorado por git).

---

## Ola 1 — Cimientos (4 tareas en paralelo, ficheros disjuntos)

### Task 1: Migraciones de catálogo y métodos de pago

**Ficheros:**
- Crear: `supabase/migrations/20260916000000_catalog_categories.sql`
- Crear: `supabase/migrations/20260916010000_payment_methods.sql`

**Interfaces:**
- Produce: tabla `catalog_categories (id, slug, name, sort_order, is_active, created_at)`;
  columna `catalog_items.category_id UUID REFERENCES catalog_categories(id) ON DELETE SET NULL`;
  índice `catalog_items_category_sort_idx ON catalog_items (category_id, sort_order) WHERE is_public = TRUE`;
  tabla `payment_methods (id, slug, name, instructions, sort_order, is_active, created_at)`.

- [ ] **Step 1: Escribir las dos migraciones**

Copia el SQL de la spec §5.1.1 (bloque `catalog_categories`) y §5.1.3 (bloque
`payment_methods`) **literalmente**, y añade a la primera migración el
`ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS category_id ...` y el índice, que la
spec ya trae. En ambas, RLS con el patrón de `catalog_items`:
lectura anónima de las filas activas (`USING (is_active = TRUE)`), escritura solo admin
(`get_user_role(auth.uid()) = 'admin'`), con `DROP POLICY IF EXISTS` antes de cada
`CREATE POLICY`.

- [ ] **Step 2: Validar la migración sin aplicarla**

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
export SUPABASE_TELEMETRY_DISABLED=1
supabase config validate
```
Expected: sin errores.

- [ ] **Step 3: Aplicar al remoto**

```bash
export SUPABASE_TELEMETRY_DISABLED=1
supabase db push --remote --yes
```
Expected: «Remote database is up to date» o aplica las 2 migraciones nuevas.
**Si falla por credenciales** (`SUPABASE_ACCESS_TOKEN` vacío en `.envrc.secrets`): **para**,
deja las migraciones commiteadas y anótalo en el informe. La Fase A está bloqueada, no
 rota.

- [ ] **Step 4: Comprobar el esquema aplicado**

```bash
supabase db query --remote --read-only "select table_name from information_schema.tables where table_name in ('catalog_categories','payment_methods')"
```
Expected: 2 filas. Y:
```bash
supabase db query --remote --read-only "select column_name from information_schema.columns where table_name='catalog_items' and column_name='category_id'"
```
Expected: 1 fila.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260916000000_catalog_categories.sql supabase/migrations/20260916010000_payment_methods.sql
git commit -m "feat(catalog): adds catalog categories and payment methods"
```

---

### Task 2: Tipos, capa de datos y hooks

**Ficheros:**
- Modificar: `src/app/types/supabase.ts` (añadir `catalog_categories`, `payment_methods`,
  `catalog_items.category_id`, `catalog_items.tags`)
- Modificar: `src/app/lib/catalog.ts`
- Crear: `src/app/lib/catalogCode.ts`
- Crear: `src/app/lib/catalogCode.test.ts`
- Crear: `src/app/hooks/useFeaturedCatalog.ts`
- Crear: `src/app/hooks/useFeaturedCatalog.test.ts`

**Interfaces:**
- Consume: las tablas de la Task 1 (por nombre, no por código generado).
- Produce:
  ```ts
  // src/app/lib/catalogCode.ts
  export function catalogCode(slug: string): string;            // 'navidad-26389' -> 'NA-26389'
  export function catalogPriceLabel(priceCents: number | null): string | null; // 'Desde $20,00' | null
  ```
  ```ts
  // src/app/lib/catalog.ts (ampliado)
  export interface CatalogCategory { id: string; slug: string; name: string; count: number; }
  export interface ListCatalogItemsOptions {
    collection?: string;   // slug de design_folders (se mantiene: lo usa useCatalog)
    categorySlug?: string; // slug de catalog_categories (nuevo)
    limit?: number;
  }
  export async function listCatalogItems(options?: ListCatalogItemsOptions): Promise<CatalogItem[]>;
  export async function listCatalogCategories(): Promise<CatalogCategory[]>;
  ```
  ```ts
  // src/app/hooks/useFeaturedCatalog.ts
  export interface FeaturedCatalogState {
    items: CatalogItem[]; categories: CatalogCategory[]; total: number;
    loading: boolean; error: boolean; configured: boolean;
  }
  export function useFeaturedCatalog(limit?: number): FeaturedCatalogState;
  ```
  ```ts
  // src/app/hooks/usePaymentMethods.ts
  export interface PaymentMethod { id: string; slug: string; name: string; instructions: string | null; sortOrder: number; }
  export function usePaymentMethods(): { methods: PaymentMethod[]; loading: boolean };
  ```

- [ ] **Step 1: Test de `catalogCode` y `catalogPriceLabel` (falla primero)**

`src/app/lib/catalogCode.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { catalogCode, catalogPriceLabel } from './catalogCode';

describe('catalogCode', () => {
  it('deriva el codigo corto del slug de navidad', () => {
    expect(catalogCode('navidad-26389')).toBe('NA-26389');
  });
  it('no rompe con un slug sin prefijo numerico', () => {
    expect(catalogCode('navidad')).toBe('NA');
  });
});

describe('catalogPriceLabel', () => {
  it('formatea los centavos como dolares', () => {
    expect(catalogPriceLabel(2000)).toBe('Desde $20,00');
  });
  it('devuelve null cuando no hay precio, no un cero', () => {
    expect(catalogPriceLabel(null)).toBeNull();
  });
});
```

- [ ] **Step 2: Ejecutar el test (debe fallar)**

```bash
export npm_config_cache="$PWD/.npm-cache"
npm run test -- src/app/lib/catalogCode.test.ts
```
Expected: FAIL por módulo inexistente.

- [ ] **Step 3: Implementar `src/app/lib/catalogCode.ts`**

```ts
/**
 * Codigo corto visible de un diseno del catalogo.
 * El slug ya es unico y estable (`navidad-26389`), asi que el codigo se
 * deriva de el en vez de almacenarse: asi no puede desincronizarse del slug.
 */
export function catalogCode(slug: string): string {
  const id = slug.split('-').pop() ?? '';
  return id ? `NA-${id}` : 'NA';
}

/** Etiqueta de precio de una card. `null` cuando el diseno no tiene precio. */
export function catalogPriceLabel(priceCents: number | null): string | null {
  if (priceCents === null || !Number.isFinite(priceCents)) return null;
  return `Desde ${formatMoney(priceCents / 100, 'USD')}`;
}
```
Usa `formatMoney` de `src/app/lib/money.ts`. **Ojo con la coma decimal**: `formatMoney` usa
`Intl.NumberFormat('es-VE')`, así que el resultado es `Desde $20,00` con coma.

- [ ] **Step 4: Ejecutar el test (debe pasar)**

```bash
npm run test -- src/app/lib/catalogCode.test.ts
```
Expected: PASS (3 tests).

- [ ] **Step 5: Ampliar `src/app/types/supabase.ts`**

Añade a `Database['public']['Tables']`:
- `catalog_categories`: `Row`, `Insert`, `Update`, `Relationships` con las columnas de la spec
  §5.1.1. En `Insert`, `slug`, `name` obligatorios; `sort_order`, `is_active`,
  `created_at` opcionales (tienen DEFAULT).
- `payment_methods`: `Row`, `Insert`, `Update`, `Relationships`. En `Insert`, `slug` y `name`
  obligatorios; `instructions`, `sort_order`, `is_active`, `created_at` opcionales.
- `catalog_items`: añade `category_id: string | null` en `Row`, `category_id?: string | null`
  en `Insert` y `Update`, y `tags: string[]` en los tres (columna `TEXT[]`).

En `Relationships` de `catalog_items` añade la FK a `catalog_categories`.

- [ ] **Step 6: Ampliar `src/app/lib/catalog.ts`**

`listCatalogItems(options: ListCatalogItemsOptions = {})`:
- `.select('*, folder:design_folders!inner(slug)')` — **NO** `.eq('folder.slug', …)`: esa forma
  falla en runtime con PGRST108 (el brief original estaba mal). El `!inner` es obligatorio y
  hace que la RLS de `design_folders` aplique al embed.
- `.eq('is_public', true)`, `.order('sort_order')`.
- Con `collection`: `.eq('folder.slug', options.collection)` — se mantiene igual que hoy.
- Con `categorySlug`: el embed de `catalog_categories` es `category:categories!inner(slug)`, y
  el filtro es `.eq('category.slug', options.categorySlug)`. Hay que **añadir el embed al
  `select`**: `'.select("*, folder:design_folders!inner(slug), category:categories!inner(slug)")'`.
  Sin el embed, el filtro no puede existir.
- Con `limit`: `.limit(options.limit)`.
- Mantén el mapeo `toCatalogItem` (snake→camel) existente y añade `categorySlug` y
  `categoryName` al tipo `CatalogItem` (nullable).

`listCatalogCategories()`: consulta `catalog_categories` activas ordenadas por `sort_order`, y
para cada una cuenta sus items públicos con `catalog_items` (`count: 'exact'`, filtrando
`is_public = true` y `category_id = id`). **Devuelve `count: 0` para las categorías sin
items**, no las omitas: los chips con contador en cero son información.

- [ ] **Step 7: Crear `src/app/hooks/useFeaturedCatalog.ts`**

Un único hook que hace **las dos consultas** (items + categorías) en un `useEffect` y
devuelve el estado. Aplica el mismo guardián `isCatalogConfigured()` que ya usa
`CatalogPage` (spec §5.3): sin `VITE_CATALOG_ASSET_BASE`, `configured` es `false` y los
items se devuelven vacíos, para que la home caiga al estado degradado y no enseñe cards
mudas. `total` es el número de items públicos (para el recuento del hero).

- [ ] **Step 8: Test de `useFeaturedCatalog`**

`src/app/hooks/useFeaturedCatalog.test.ts`: usa el mismo patrón de mock de
`src/app/lib/catalog.test.ts` (lee cómo mockea el cliente de Supabase **antes de escribir**;
no inventes un mock nuevo). Casos: (a) con items devuelve items ordenados y `total`; (b) sin
asset base devuelve `configured: false` y `items: []`; (c) con error devuelve `error: true`.

- [ ] **Step 9: Crear `src/app/hooks/usePaymentMethods.ts`**

Lectura de `payment_methods` activas ordenadas por `sort_order`, mapeadas al tipo
`PaymentMethod`. Si la tabla no existe todavía (la Task 1 no se aplicó), el error se captura
y se devuelve `methods: []` con `loading: false` — **la banda de confianza no puede romper
la página**.

- [ ] **Step 10: Typecheck y tests**

```bash
export npm_config_cache="$PWD/.npm-cache"
npm run typecheck && npm run test
```
Expected: typecheck 0 errores; los 38 tests anteriores + los nuevos en verde.

- [ ] **Step 11: Commit**

```bash
git add src/app/types/supabase.ts src/app/lib/catalog.ts src/app/lib/catalogCode.ts src/app/lib/catalogCode.test.ts src/app/hooks/useFeaturedCatalog.ts src/app/hooks/useFeaturedCatalog.test.ts src/app/hooks/usePaymentMethods.ts
git commit -m "feat(catalog): adds categories, short codes and the featured catalog hook"
```

---

### Task 3: Tokens y copy

**Ficheros:**
- Modificar: `src/styles/theme.css`
- Modificar: `src/i18n/locales/es/landing.json`

**Interfaces:**
- Produce: tokens `--radius: 14px`, `--radius-sm: 8px`, `--ease: cubic-bezier(0.4, 0, 0.2, 1)`
  en `theme.css`, y todas las claves de copy nuevas en `landing.json` (las consume la Task 6,
  7 y 8 — la lista exacta está abajo).

- [ ] **Step 1: Añadir los tokens**

En el bloque `:root` de `src/styles/theme.css`, junto a los tokens existentes, **sin tocar
ningún color**:
```css
  --radius: 14px;
  --radius-sm: 8px;
  --ease: cubic-bezier(0.4, 0, 0.2, 1);
```

- [ ] **Step 2: Escribir el copy**

Amplía `src/i18n/locales/es/landing.json` con estas claves (el copy literal está en la spec
§6; usa esas frases, no otras):

```json
{
  "hero": {
    "eyebrow": "Hecho en Mérida, Venezuela · Impresión DTF a todo color",
    "title": "Tu diseño. Tu franela.",
    "subtitle": "Elige un diseño de nuestro catálogo, mira cómo queda sobre la prenda en 3D y personalízalo antes de pedirlo.",
    "promise": "Envíos a toda Venezuela",
    "promiseWithDays": "Envíos a toda Venezuela · {{days}}",
    "ctaPrimary": "Explorar los diseños",
    "ctaPrimaryCount": "Explorar los {{count}} diseños",
    "ctaSecondary": "Diseñar en 3D desde cero"
  },
  "designs": {
    "title": "Elige tu diseño",
    "subtitle": "Elige el que más te guste y mira cómo queda en la prenda.",
    "subtitleCount": "{{count}} diseños listos para estampar. Elige el que más te guste y mira cómo queda en la prenda.",
    "ctaAll": "Ver todos los diseños",
    "emptyTitle": "El catálogo se está preparando",
    "emptyText": "Estamos imprimiendo los primeros diseños. Mientras tanto, puedes diseñar tu franela en 3D desde cero.",
    "emptyCta": "Diseñar en 3D desde cero"
  },
  "how": {
    "title": "¿Cómo funciona?",
    "step1Title": "Elige tu diseño",
    "step1Text": "Explora el catálogo y mira el diseño sobre la prenda.",
    "step2Title": "Personalízalo en 3D",
    "step2Text": "Sube tu foto o elige uno de nuestros diseños y colócalo donde quieras. Ves el precio al instante.",
    "step3Title": "Lo imprimimos y te llega",
    "step3Text": "Impresión DTF a todo color, sin mínimo de unidades. Pagas como te quede cómodo y lo enviamos a toda Venezuela."
  },
  "business": {
    "title": "Para tu empresa",
    "personalTitle": "Uso personal",
    "personalText": "Cumpleaños, aniversarios y fechas especiales: tu frase, tu foto o tu diseño en una franela que no existe en ningún otro clóset.",
    "corporateTitle": "Uso corporativo",
    "corporateText": "Uniformes, merchandising y franelas para eventos, con tu logo o el diseño de tu empresa.",
    "creativeTitle": "Uso creativo",
    "creativeText": "Tu marca de ropa, tu banda o tu emprendimiento: lleva tu idea del boceto a la franela y mírala en 3D antes de pedir.",
    "cta": "Escríbenos por WhatsApp"
  },
  "trust": {
    "title": "Por qué comprar aquí",
    "shippingTitle": "Envío a toda Venezuela",
    "shippingText": "Te lo enviamos a la puerta de tu casa.",
    "techniquesTitle": "DTF y sublimación",
    "techniquesText": "Impresión a todo color, resistente a los lavados.",
    "paymentTitle": "Pagas como te quede cómodo",
    "paymentText": "{{methods}}",
    "guaranteeTitle": "Sin mínimo de unidades",
    "guaranteeText": "Una franela o un pedido completo: tú decides."
  },
  "finalCta": {
    "title": "¿Listo para tu franela?",
    "text": "Elige un diseño de nuestro catálogo o empieza en blanco y hazlo tuyo.",
    "button": "Explorar los diseños"
  }
}
```

`products` y `hero` ya existen: **fusiona**, no reemplaces. El namespace `landing` es el que
usan `HeroSection` y `ProductGrid` (`useTranslation('landing')`).

- [ ] **Step 3: Validar el JSON**

```bash
node -e "const j=require('./src/i18n/locales/es/landing.json'); console.log(Object.keys(j).join(','))"
```
Expected: `hero,designs,how,business,trust,finalCta,products` (o `products` primero; lo que
importe es que `hero` y `products` sigan existiendo).

- [ ] **Step 4: Commit**

```bash
git add src/styles/theme.css src/i18n/locales/es/landing.json
git commit -m "feat(web): adds the landing tokens and the new copy"
```

---

### Task 4: Scripts de siembra

**Ficheros:**
- Crear: `scripts/seed-products.mjs`
- Crear: `scripts/seed-payment-methods.mjs`
- Modificar: `scripts/seed-catalog.mjs`
- Crear: `scripts/__tests__/seed-products.test.ts`

**Interfaces:**
- Consume: `catalog-items.navidad.json` (manifiesto, que la Task 5 enriquece).
- Produce: `scripts/seed-products.mjs` (sembrar `products` + `product_categories`),
  `scripts/seed-payment-methods.mjs` (sembrar `payment_methods`),
  `scripts/seed-catalog.mjs` actualizado (sembrar `catalog_items` con `category_id`).

- [ ] **Step 1: `scripts/seed-products.mjs`**

Espejo del `scripts/seed-catalog.mjs` existente: mismo estilo (comentarios en español, `throw`
explícito, `console.error` + `process.exit(1)` en errores de configuración, nunca imprimir
la key).

- Siembra `product_categories` que falten: `Franelas`, `Tazas`, `Termos` (con `slug`
  `franelas`/`tazas`/`termos`, `icon` vacío, `sort_order` 0/1/2). **Idempotente**: si la
  categoría ya existe, la reutiliza.
- Siembra los 3 `products`: Franela sencilla, Taza, Termo. **`is_customizable`**: `true` solo
  para la franela. **`model_3d_url`: `NULL`** (nadie lo lee; el modelo vive en
  `product_models.model_url`, spec §5.1.2). `print_techniques: ['DTF']` para la franela.
- **Los precios NO se inventan**: el script lee `base_price` de un fichero de datos
  `scripts/seed-data/products.json` con la forma
  `{ "products": [{ "name": "Franela sencilla", "category": "franelas", "base_price": 0, "description": "", "print_techniques": ["DTF"] }], "sizes": ["S", "M", "L", "XL", "XXL"] }`.
  El fichero se crea en esta tarea **con los precios en 0 y `sizes` vacío**: es un estado
  deliberadamente inválido que hace fallar al script, para que nadie publique «$0,00» por
  descuido. Si el precio es `0`, el script **falla con un error explícito** («faltan los
  precios del negocio») y no siembra. Si el fichero no existe, el script falla con el mismo
  error. `sizes` es la lista de tallas del negocio; si está vacía, `catalog_items.sizes` se
  siembra como `NULL`.
- Upsert por nombre (no hay `slug` en `products`): busca por `name` y actualiza, o inserta.

- [ ] **Step 2: `scripts/seed-payment-methods.mjs`**

Siembra `payment_methods` con `pago_movil` (Pago Móvil), `zelle` (Zelle), `binance` (Binance
Pay), `efectivo` (Efectivo). El `instructions` de cada uno sale de
`scripts/seed-data/payment-methods.json`, con la misma regla: si el fichero no existe, el
script falla con un error explícito y no siembra. `sort_order` 0..3. Idempotente por `slug`.

- [ ] **Step 3: Actualizar `scripts/seed-catalog.mjs`**

Añade al `rows` el mapeo de campos:
- `title: entry.title` (ya estaba; ahora traerá el nombre real de la Task 5).
- `category_id`: se resuelve con `entry.category` (slug) contra `catalog_categories`; si la
  categoría no existe, `null` (y un aviso por `console.warn`, no un fallo).
- `tags: entry.tags ?? null`.
- `price_cents: entry.price_cents ?? null` (ya estaba).
- El resto igual: `folder_id`, `slug`, `artwork_url`, `mockup_url`, `product_id`,
  `design_id`, `sizes`, `sort_order`, `is_public`.

**No cambies** la lógica de carpeta (`design_folders` con `slug = 'navidad'` e
`is_public = true`) ni el `upsert(rows, { onConflict: 'slug' })`: son correctos y revisados.

- [ ] **Step 4: Test de `scripts/seed-products.mjs`**

`scripts/__tests__/seed-products.test.ts`: comprueba (a) que el script **falla** si el
fichero de precios no existe, (b) que falla si un precio es 0, (c) que el mapeo de
`product_categories` produce slugs correctos. Usa el mismo patrón de mock que
`scripts/__tests__/ingest-navidad.test.ts` (léelo antes; no inventes otro).

- [ ] **Step 5: `node --check` y tests**

```bash
export npm_config_cache="$PWD/.npm-cache"
node --check scripts/seed-products.mjs && node --check scripts/seed-payment-methods.mjs && node --check scripts/seed-catalog.mjs
npm run test -- scripts/__tests__/seed-products.test.ts
```
Expected: los tres `node --check` sin salida (OK) y el test en verde.

- [ ] **Step 6: Commit**

```bash
git add scripts/seed-products.mjs scripts/seed-payment-methods.mjs scripts/seed-catalog.mjs scripts/__tests__/seed-products.test.ts scripts/seed-data/
git commit -m "feat(catalog): adds the product and payment method seeds"
```

---

## Ola 2 — Enriquecimiento y landing (4 tareas en paralelo)

### Task 5: Enriquecimiento con visión artificial de los 292 designs

**Ficheros:**
- Crear: `scripts/enrich-navidad.mjs`
- Modificar: `catalog-items.navidad.json`

**Interfaces:**
- Consume: `catalog-items.navidad.json` (292 entradas con `slug` y `mockup_url`).
- Produce: el mismo manifiesto con `title` (nombre real), `category` (slug de la taxonomía) y
  `tags` (string[]) por entrada, y `scripts/enrich-navidad.mjs` reproducible.

- [ ] **Step 1: Fijar la taxonomía en el script**

`scripts/enrich-navidad.mjs` define las **12 ranuras cerradas** (spec §5.2.2):
`regalos`, `santa`, `renos`, `arbol`, `nacimiento`, `angeles`, `estrellas`, `invierno`,
`familia`, `tipografia`, `animales`, `otros`. Escribe el taxón en `catalog_categories`
(12 filas) con `name` en español y `sort_order` según el orden de la lista.

- [ ] **Step 2: Localizar las imágenes**

Las imágenes están en `~/Google Drive/My Drive/JGraficos-Groups/navidad/` (350 JPG). El
manifiesto guarda la **clave relativa** `na/<slug>.jpg`; la ruta local se reconstruye como
`<HOME>/Google Drive/My Drive/JGraficos-Groups/navidad/<archivo>`. Los nombres de archivo
originales (`photo_2026-10-05_06-33-34_26389.jpg`) **no** están en el manifiesto: el script
debe resolver `slug → fichero` por el id numérico del slug (`navidad-26389` → el fichero
cuyo nombre termina en `_26389.jpg`). Hay 350 ficheros y 292 ids: puede haber duplicados;
**el script debe elegir uno de forma determinista** (ordena por nombre y coge el primero).

- [ ] **Step 3: Lote de humo de 10 imágenes**

Pide al modelo de visión, para las 10 primeras entradas, un JSON estricto:
`{ "slug": string, "title": string, "category": string, "tags": string[] }` con las reglas de
nombre de la spec §5.2.3 (español, máx. 30 caracteres, sin emoji, sin empezar por «Navidad»,
describe el sujeto, sin repetir).

Herramienta: **el CLI de `mcode-tools`** (understanding de imágenes). Carga la skill
`mcode-tools-master` antes de invocarlo. Si el CLI no expone understanding de imágenes en
esta máquina, la vía alternativa es el subagente `aiyou-team-mcode:coding-multimodal-looker`,
que lee las imágenes y devuelve el JSON. **No inventes un sustituto**: si ninguna vía
funciona, para la tarea y anótalo en el informe; la landing se publica con los slugs.

- [ ] **Step 4: Revisar el lote de humo tú mismo**

Mira los 10 nombres y las 10 categorías. Si el estilo no es el esperado (genérico,
repetido, en inglés), **corrige el prompt y repite el lote de humo** antes de seguir. No
pases al lote completo sin que los 10 nombres sean buenos.

- [ ] **Step 5: Lote completo**

Mismo esquema y mismas reglas, en grupos de ~20. El script es idempotente: si el manifiesto
ya trae `title` que **no** es igual al slug, no lo reescribe (re-enriquecer es un acto
explícito con `--force`).

- [ ] **Step 6: Merge en el manifiesto y validación**

El manifiesto queda con `title`, `category` y `tags` por entrada. Valida:
```bash
node -e "
const m=require('./catalog-items.navidad.json');
const t=m.map(e=>e.title);
console.log('entradas',m.length,'titulos unicos',new Set(t).size);
console.log('sin categoria',m.filter(e=>!e.category).length);
console.log('titulos que siguen siendo slug',t.filter(x=>/^navidad-\d+$/.test(x)).length);
"
```
Expected: 292 entradas, 292 títulos únicos, 0 sin categoría, 0 títulos-slug.

- [ ] **Step 7: Commit**

```bash
git add scripts/enrich-navidad.mjs catalog-items.navidad.json
git commit -m "feat(catalog): names and categorises the 292 Navidad designs"
```

---

### Task 6: Hero, página de inicio y CTA final

**Ficheros:**
- Crear: `src/app/components/landing/HeroSection.tsx`
- Crear: `src/app/components/landing/FinalCta.tsx`
- Crear: `src/app/components/landing/heroActions.ts`
- Crear: `src/app/components/landing/heroActions.test.ts`
- Crear: `src/app/components/landing/landing.css`? — **no**: los estilos van en clases de Tailwind
  con tokens, no en un CSS propio.
- Borrar: `src/app/components/HeroSection.tsx` (el viejo)
- Modificar: `src/app/pages/LandingPage.tsx`

**Interfaces:**
- Consume: `useFeaturedCatalog` (Task 2), el copy de `landing.json` (Task 3).
- Produce:
  ```ts
  // src/app/components/landing/heroActions.ts
  export const HERO_ROUTES = { catalog: '/catalogo', configurator: '/configurator/franela-sencilla' } as const;
  export const HERO_ACTIONS = {
    primary: { labelKey: 'hero.ctaPrimary', countLabelKey: 'hero.ctaPrimaryCount', href: HERO_ROUTES.catalog },
    secondary: { labelKey: 'hero.ctaSecondary', href: HERO_ROUTES.configurator },
  } as const;
  ```

- [ ] **Step 1: Test de las rutas de los CTA (falla primero)**

`src/app/components/landing/heroActions.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { HERO_ACTIONS, HERO_ROUTES } from './heroActions';

describe('CTA del hero', () => {
  it('el CTA primario lleva al catalogo', () => {
    expect(HERO_ACTIONS.primary.href).toBe('/catalogo');
  });
  it('el CTA secundario lleva al configurador 3D', () => {
    expect(HERO_ACTIONS.secondary.href).toBe('/configurator/franela-sencilla');
  });
  it('las rutas son las del router', () => {
    expect(HERO_ROUTES.catalog).toBe('/catalogo');
    expect(HERO_ROUTES.configurator).toBe('/configurator/franela-sencilla');
  });
});
```

- [ ] **Step 2: Ejecutar el test (debe fallar)**

```bash
npm run test -- src/app/components/landing/heroActions.test.ts
```
Expected: FAIL por módulo inexistente.

- [ ] **Step 3: Crear `heroActions.ts`**

Exactamente las interfaces de arriba, con un comentario que explique que estas rutas son
la fuente de verdad y que el test las fija: **los CTA del heroMortos son el bug que motivó
este trabajo**.

- [ ] **Step 4: Ejecutar el test (debe pasar)**

```bash
npm run test -- src/app/components/landing/heroActions.test.ts
```
Expected: PASS (3 tests).

- [ ] **Step 5: `HeroSection.tsx` nuevo**

Estructura (spec §6.1):
- `<section>` con `bg-background`.
- Eyebrow: `t('hero.eyebrow')`, con `--vibrant-orange` para el texto (patrón ya establecido
  en el hero viejo).
- `<h1>`: `t('hero.title')` en `text-foreground`, con `font-bold`.
- `<p>`: `t('hero.subtitle')` en `text-muted-foreground`.
- Promesa: `t('hero.promise')` + `t('hero.promiseWithDays', { days })` **solo si** hay días
  configurados; si no, solo `promise`. Los días vienen de la configuración del negocio y
  **no se inventan**.
- **CTA primario**: `<Link to={HERO_ACTIONS.primary.href}>` con la etiqueta
  `t('hero.ctaPrimaryCount', { count })` si `total > 0`, si no `t('hero.ctaPrimary')`.
  Estilo: `bg-[var(--vibrant-orange)] text-[var(--dark-text)]` — el texto casi negro sobre
  naranja es lo que fija el token `--dark-text` (contraste 6,30:1, AA).
- **CTA secundario**: `<Link to={HERO_ACTIONS.secondary.href}>` con `t('hero.ctaSecondary')`,
  estilo secundario (borde `--border`, texto `--foreground`).
- **Visual**: en lugar de la foto genérica de Unsplash, un mockup del catálogo
  (`catalogAsset(item.mockupUrl)` del primer item de `useFeaturedCatalog`) o, si no hay
  items, el mismo bloque con un mensaje y sin imagen. **Nunca** una foto de stock.

- [ ] **Step 6: `FinalCta.tsx`**

Banda de cierre: `t('finalCta.title')`, `t('finalCta.text')` y un `<Link>` a
`HERO_ROUTES.catalog` con `t('finalCta.button')`.

- [ ] **Step 7: `LandingPage.tsx`**

```
<Navbar />
<HeroSection />
<HowItWorks />          (Task 7)
<FeaturedDesigns />     (Task 8)
<ProductGrid />
<ForBusiness />         (Task 7)
<TrustStrip />          (Task 7)
<FinalCta />
<Footer />
<CartDrawer />          ← EL FIX: el carrito no abría porque faltaba esto
```
**`<CartDrawer />` es obligatorio** (spec §1.2). Es un import de
`../components/CartDrawer`.

- [ ] **Step 8: Borrar el hero viejo**

```bash
git rm src/app/components/HeroSection.tsx
```
Comprueba con `grep -rn "components/HeroSection" src/` que nadie lo importa.

- [ ] **Step 9: Typecheck y tests**

```bash
npm run typecheck && npm run test
```
Expected: 0 errores, todo en verde. `HowItWorks`, `FeaturedDesigns`, `ForBusiness` y
`TrustStrip` todavía no existen: **créalos como stubs mínimos en esta tarea** o, mejor,
**implementa la Task 6 después de la 7 y la 8**. Si el implementador va en paralelo, deja
`LandingPage.tsx` importando solo lo que exista y ajústalo en la Ola 3.

- [ ] **Step 10: Commit**

```bash
git add src/app/components/landing/ src/app/pages/LandingPage.tsx src/app/components/HeroSection.tsx
git commit -m "feat(web): gives the landing a working hero and a real cart"
```

---

### Task 7: Secciones de contenido

**Ficheros:**
- Crear: `src/app/components/landing/HowItWorks.tsx`
- Crear: `src/app/components/landing/TrustStrip.tsx`
- Crear: `src/app/components/landing/ForBusiness.tsx`

**Interfaces:**
- Consume: el copy de `landing.json` (Task 3), `usePaymentMethods` (Task 2),
  `company_info` vía `useCompanyInfo()` (el hook ya existe en `src/app/hooks/`).
- Produce: tres componentes sin props obligatorias, importables por `LandingPage`.

- [ ] **Step 1: `HowItWorks.tsx`**

Tres pasos en rejilla (`grid-cols-1 md:grid-cols-3`), cada uno con un número grande
(`text-4xl font-bold text-[var(--vibrant-orange)]`), un título (`t('how.stepNTitle')`) y un
texto (`t('how.stepNText')`). Título de sección `t('how.title')`.

- [ ] **Step 2: `TrustStrip.tsx`**

Cuatro bloques con icono, título y texto, desde `t('trust.*')`. El bloque de pagos usa
`t('trust.paymentText', { methods })` con `methods` = nombres de `usePaymentMethods()`
separados por «·». **Si no hay métodos, se omite ese bloque** (nunca un hueco).

- [ ] **Step 3: `ForBusiness.tsx`**

Tres tarjetas: personal, corporativo, creativo. Cada una con su título y texto, y un CTA a
WhatsApp: `https://wa.me/${info.phone}` con `info.phone` de `useCompanyInfo()`. El CTA es un
`<a href>` con `rel="noreferrer"` y `target="_blank"`.

- [ ] **Step 4: Typecheck**

```bash
npm run typecheck
```
Expected: 0 errores.

- [ ] **Step 5: Commit**

```bash
git add src/app/components/landing/
git commit -m "feat(web): adds the how it works, trust and business sections"
```

---

### Task 8: Destacados, chips y grid de productos

**Ficheros:**
- Crear: `src/app/components/landing/FeaturedDesigns.tsx`
- Crear: `src/app/components/landing/CategoryChips.tsx`
- Modificar: `src/app/components/catalog/CatalogCard.tsx`
- Modificar: `src/app/components/ProductGrid.tsx`

**Interfaces:**
- Consume: `useFeaturedCatalog` (Task 2), `catalogCode`/`catalogPriceLabel` (Task 2),
  `catalogAsset` (existe en `src/app/lib/catalogAssets.ts`), el copy (Task 3).
- Produce: `FeaturedDesigns` y `CategoryChips` importables por `LandingPage`.

- [ ] **Step 1: `CatalogCard.tsx` — nombre, código y precio**

Añade a la card: el **nombre real** (`item.title`), el **código corto**
(`catalogCode(item.slug)`) en un `<span>` pequeño y monoespaciado, y el **precio**
(`catalogPriceLabel(item.priceCents)`), que devuelve `null` si no hay precio → en ese caso
**no se pinta nada** (nunca «$0,00»). Mantén el `loading="lazy"` que ya tiene y el
`onError` → `/placeholder.jpg`.

- [ ] **Step 2: `CategoryChips.tsx`**

Una fila de chips, uno por categoría, con el **contador** real (`category.count`).
`aria-pressed` en el activo. Al pulsar, filtran la tira de destacados (estado local del
componente). Si `categories` está vacío, el componente **no se pinta**.

- [ ] **Step 3: `FeaturedDesigns.tsx`**

Sección con título `t('designs.title')`, subtítulo con o sin recuento según `total > 0`, la
tira de `CategoryChips` y una rejilla de **8-12 cards** (`grid-cols-2 lg:grid-cols-4`) de
`CatalogCard`. Al final, un enlace «Ver todos los diseños» → `/catalogo`.

**Estados:** si `configured` es `false` o `items` está vacío, la sección muestra el estado
vacío de la spec §7: `t('designs.emptyTitle')`, `t('designs.emptyText')` y un CTA a
`/configurator/franela-sencilla`. **Nunca una rejilla vacía sin explicación.**

- [ ] **Step 4: `ProductGrid.tsx` — dos correcciones**

1. **`is_customizable`**: la card de un producto no personalizable **no** muestra el botón
   «Personalizar» (o lo muestra deshabilitado con texto explicativo). Hoy el CTA va siempre
   al configurador, que solo tiene franela: una taza llevaría a un configurador que no la
   representa.
2. **Precio**: usa `formatMoney(product.base_price, 'USD')` de `src/app/lib/money.ts` en vez
   de `product.base_price.toFixed(2)` (mismo valor, formato de moneda correcto: `$20,00`).
3. **Estado vacío**: si `products` no devuelve nada, la sección muestra un estado con CTA al
   catálogo, no un encabezado pelado.

- [ ] **Step 5: Typecheck y tests**

```bash
npm run typecheck && npm run test
```
Expected: 0 errores, todo en verde.

- [ ] **Step 6: Commit**

```bash
git add src/app/components/landing/ src/app/components/catalog/CatalogCard.tsx src/app/components/ProductGrid.tsx
git commit -m "feat(web): adds the featured designs, category chips and a live product grid"
```

---

## Ola 3 — Catálogo, checkout y tests (2 tareas en paralelo)

### Task 9: Página de catálogo con categorías reales

**Ficheros:**
- Modificar: `src/app/pages/CatalogPage.tsx`
- Modificar: `src/app/components/catalog/CatalogFilters.tsx`
- Modificar: `src/app/components/catalog/CatalogEmpty.tsx`

**Interfaces:**
- Consume: `listCatalogCategories` y `listCatalogItems` (Task 2), `useFeaturedCatalog` (Task 2).
- Produce: un catálogo que filtra por **categoría real**, no por el prefijo del slug.

- [ ] **Step 1: Cambiar el filtrado**

`CatalogPage` pasa a pedir las categorías a `listCatalogCategories()` (o a
`useFeaturedCatalog().categories`) y a filtrar por `categorySlug` real. **El filtrado por
prefijo de slug (`item.slug.startsWith('navidad-')`) desaparece**: era un no-op que hoy
muestra un chip inútil.

- [ ] **Step 2: `CatalogFilters.tsx`**

Los chips salen de las categorías reales con su contador. Mantén la prioridad de estados
vacíos que ya existe (`not-configured` > `error` > `no-results` > `no-items`) y el botón
«Ver todos los diseños» que resetea filtros.

- [ ] **Step 3: `CatalogEmpty.tsx`**

Mantén los cuatro motivos. El motivo `no-results` debe ofrecer el reset de filtros.

- [ ] **Step 4: Typecheck y tests**

```bash
npm run typecheck && npm run test
```
Expected: 0 errores, todo en verde (los tests de `catalog.ts` de la Task 2 se adaptan).

- [ ] **Step 5: Commit**

```bash
git add src/app/pages/CatalogPage.tsx src/app/components/catalog/
git commit -m "feat(catalog): filters the catalog by real categories"
```

---

### Task 10: Checkout con métodos de pago

**Ficheros:**
- Modificar: `src/app/pages/CheckoutPage.tsx`

**Interfaces:**
- Consume: `usePaymentMethods` (Task 2).
- Produce: el checkout muestra los métodos de pago desde la tabla, no campos sueltos de
  `company_info`.

- [ ] **Step 1: Cambiar la fuente de los métodos de pago**

`CheckoutPage` deja de interpolar `info.bank_rif` / `info.zelle_email` sueltos y usa
`usePaymentMethods()`: cada método con su nombre y sus `instructions`. Si no hay métodos,
la sección de pago muestra un aviso con el WhatsApp de la empresa (que es el camino de
respaldo que ya usa el resto del sitio), no un hueco.

- [ ] **Step 2: Typecheck**

```bash
npm run typecheck
```
Expected: 0 errores.

- [ ] **Step 3: Commit**

```bash
git add src/app/pages/CheckoutPage.tsx
git commit -m "feat(checkout): shows the payment methods as data"
```

---

## Ola 4 — Verificación

### Task 11: Verificación final en navegador real

**Ficheros:** ninguno (solo verificación). Si algo falla, se arregla en el fichero que
corresponda y se commitea aparte.

- [ ] **Step 1: Gates automáticos**

```bash
export npm_config_cache="$PWD/.npm-cache"
npm run typecheck && npm run test && npm run build
```
Expected: 0 errores de tipos, todos los tests en verde, build OK. Tras el build:
`git checkout -- dist/` si `dist/` apareciera en `git status`.

- [ ] **Step 2: Recorrido en navegador real**

Con el MCP de REA (`mcp__rea__capture_browser_scenario`, Brave headless en
`/Applications/Brave Browser.app/Contents/MacOS/Brave Browser`) o el navegador embebido,
con el servidor de desarrollo levantado (`npm run dev`):

1. La home carga sin errores de consola.
2. **El CTA primario del hero navega a `/catalogo`.**
3. **El CTA secundario navega a `/configurator/franela-sencilla`.**
4. El botón del carrito **abre el drawer**.
5. La tira de destacados muestra cards con **nombre real y código** (`NA-…`).
6. Los chips de categoría muestran contador y filtran de verdad.
7. «Elige tu prenda» muestra 3 productos con precio.
8. La banda de confianza muestra los métodos de pago.
9. `/catalogo` filtra por categoría.
10. Con el catálogo vacío (o sin `VITE_CATALOG_ASSET_BASE`), **ninguna sección queda
    pelada**: el hero sigue con su CTA y las secciones muestran su estado vacío.

- [ ] **Step 3: Revisión formal**

Un subagente revisor independiente (rol `verifier`) audita el diff completo de la rama
contra los criterios de aceptación de la spec §13, con el ledger de rulings. Los hallazgos
Críticos e Importantes se corrigen en la misma ronda; los menores se anotan.

- [ ] **Step 4: Commit de las correcciones**

Si la revisión finde algo, corrige y commitea con un mensaje que describa el arreglo sin
afirmar más de lo que el commit hace.

---

## Resumen de fases y bloqueos

| Ola | Tareas | Depende de | Bloqueo |
|---|---|---|---|
| 1 | 1-4 | — | Task 1 (aplicar migraciones) necesita `SUPABASE_ACCESS_TOKEN`; el resto no |
| 2 | 5-8 | Ola 1 | Task 5 necesita las 292 imágenes en Google Drive (disponibles) y un modelo de visión |
| 3 | 9-10 | Ola 1 | — |
| 4 | 11 | Olas 1-3 | — |

**Lo que sigue bloqueado por credenciales** (y por tanto se hace al final): sembrar
`catalog_items`/`catalog_categories`/`payment_methods`/`products` en el remoto, subir las 292
imágenes a R2 y definir `VITE_CATALOG_ASSET_BASE` en Vercel. **La web se puede construir y
verificar enteramente sin eso**; lo que no se puede es *sembrar los datos*.
