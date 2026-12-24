# Catálogo dinámico desde el bucket — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que la lista pública del catálogo salga del árbol del bucket (vía el Worker `cyf-r2-labels`) y se enriquezca con `catalog_items`, de modo que subir una foto la haga aparecer y borrar una foto la haga desaparecer, sin scripts ni escrituras.

**Architecture:** el Worker ya devuelve el árbol por design; la web pasa a construir la lista desde ese árbol y a usar `catalog_items` solo como enriquecimiento por `slug`. Una capa nueva (`bucketCatalog.ts`) hace la unión; `useR2Labels` deja de devolver un mapa y devuelve el árbol con sus estados; `useFeaturedCatalog` y las tres páginas que resuelven un design por slug pasan por ahí. El Worker añade una caché de 60 s en el borde.

**Tech Stack:** React 18 + TypeScript + Vite, Supabase (solo lectura), Cloudflare Workers + R2, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-catalogo-dinamico-desde-bucket-design.md`

## Global Constraints

- Todo en español (código, comentarios, copy); los identificadores en inglés.
- Nunca hardcodear colores: solo tokens `var(--…)`; fuente Urbanist.
- Errores con `throw new Error(...)` explícito; nunca `catch {}` mudo; nunca `any` sin justificar.
- Máximo 500 líneas por fichero.
- Nunca commitear secretos; `.envrc.secrets` está ignorado y no se lee su contenido en tests.
- Los precios no se inventan: sin precio, la card no pinta nada y la ficha dice «Consultar precio».
- Gates antes de cada commit: `npm run typecheck && npm test && npm run build`.
- TDD estricto: test rojo primero, luego implementación.
- **No se toca el bucket, no se despliega nada y no se hace push ni merge a `main`** hasta que el Worker esté desplegado (ver §4.3 del spec).
- `npm` necesita `export npm_config_cache="$PWD/.npm-cache"` en esta máquina (el caché global es root-owned).

## Review Focus

Entradas que el spec implica y que ningún test de la lista cubriría por defecto:

1. **Un design del bucket sin fila en `catalog_items`** — se ve, con título derivado y sin precio. Test en la Tarea 3.
2. **Un arte plano sin foto (`arte-sin-foto`)** — no genera card ni ficha. Test en la Tarea 3.
3. **Un slug sin id numérico** (`navidad-grinch`) — el título derivado no puede inventar un id. Test en la Tarea 3.
4. **Worker sin configurar o caído** — el catálogo entero cae al estado «no se pudo cargar», no a la lista antigua. Tests en las Tareas 4 y 5.
5. **Supabase caído con el árbol disponible** — se ve la lista del bucket sin enriquecer. Test en la Tarea 5.

---

### Tarea 1: Worker con caché de 60 s en el borde

**Files:**
- Modify: `workers/r2-labels/src/index.ts`
- Modify: `docs/superpowers/specs/2026-12-24-catalogo-dinamico-desde-bucket-design.md` (§5.1)
- Test: `scripts/__tests__/r2-labels-worker.test.ts`

**Interfaces:**
- Consumes: `groupListingByEtiqueta`, `legacyKeys`, `listingWarnings` de `scripts/lib/catalog-layout.mjs` (sin cambios).
- Produces: `GET /` sigue devolviendo `{ count, tree, warnings, legacy }`; añade `cache-control: public, max-age=60` y usa la Cache API del Worker cuando existe.

- [ ] **Paso 1: crear la rama y el libro de progreso**

```bash
git switch -c feature/catalogo-dinamico
mkdir -p .superpowers/sdd/2026-12-24-catalogo-dinamico
```

Crear `.superpowers/sdd/2026-12-24-catalogo-dinamico/progress.md` con una línea por tarea y el estado `pendiente`.

- [ ] **Paso 2: escribir el test que falla**

En `scripts/__tests__/r2-labels-worker.test.ts`, añadir dos casos:

```ts
it('cachea la respuesta 60 s en el borde', async () => {
  // stubs: globalThis.caches = { default: { match: async () => undefined, put: async () => undefined } }
  // y un contador de put
  const worker = await cargarWorker();
  await worker.fetch(new Request('https://x/'), { CATALOG: bucketCon(['catalog/navidad/grinch/10.png']) });
  expect(puts).toBe(1);
  // y la cabecera de la respuesta que se guarda
  expect(cacheControl).toBe('public, max-age=60');
});

it('si el borde ya tiene la respuesta, no lista el bucket', async () => {
  // match devuelve una Response ya hecha
  const worker = await cargarWorker();
  const bucket = bucketCon(['catalog/navidad/grinch/10.png']);
  const response = await worker.fetch(new Request('https://x/'), { CATALOG: bucket });
  expect(bucket.prefijos).toEqual([]);
  expect(response.status).toBe(200);
});
```

El `pedir()` actual devuelve `response.json()`; estos dos casos necesitan la `Response`, así que se llama a `worker.fetch` directamente. Restaurar `globalThis.caches` en un `afterEach`.

- [ ] **Paso 3: ejecutar el test y comprobar que falla**

Run: `npm test -- scripts/__tests__/r2-labels-worker.test.ts`
Expected: FAIL — el Worker no consulta `caches` y la cabecera sigue siendo `no-store`.

- [ ] **Paso 4: implementar la caché**

En `workers/r2-labels/src/index.ts`:

```ts
/** Segundos que el borde guarda el listado. */
const CACHE_TTL_SECONDS = 60;

/** Cabecera de la respuesta cacheada. */
const CACHE_CONTROL = `public, max-age=${CACHE_TTL_SECONDS}`;
```

En `fetch`, antes de listar: `const cache = typeof caches === 'undefined' ? undefined : caches.default;` — si `cache` existe y `await cache.match(request)` devuelve una respuesta, se devuelve tal cual. Si no, se construye la respuesta de siempre con `'cache-control': CACHE_CONTROL` en lugar de `no-store`, y se hace `await cache.put(request, response.clone())` cuando `cache` existe.

El guard de `typeof caches === 'undefined'` es lo que permite que el test siga corriendo en Node.

- [ ] **Paso 5: ejecutar el test y comprobar que pasa**

Run: `npm test -- scripts/__tests__/r2-labels-worker.test.ts`
Expected: PASS, incluidos los dos casos nuevos.

- [ ] **Paso 6: ajustar el spec a lo implementado**

En §5.1 del spec, sustituir «con `stale-while-revalidate` para que la respuesta no se detenga mientras se revalida» por «con la Cache API del Worker (TTL de 60 s, sin `stale-while-revalidate`, que la Cache API no soporta de forma nativa)».

- [ ] **Paso 7: gates y commit**

```bash
export npm_config_cache="$PWD/.npm-cache"
npm run typecheck && npm test && npm run build
git add workers/r2-labels/src/index.ts scripts/__tests__/r2-labels-worker.test.ts docs/superpowers/specs/2026-12-24-catalogo-dinamico-desde-bucket-design.md
git commit -m "feat(worker): el listado se cachea 60 s en el borde"
```

---

### Tarea 2: el listado del Worker pasa a ser una lista de designs

**Files:**
- Modify: `src/app/lib/r2Labels.ts`
- Test: `src/app/lib/r2Labels.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces:

```ts
export interface BucketDesign {
  catalog: string;
  label: string;
  slug: string;
  mockupKey: string | null;
  artworkKey: string | null;
}

/** Lanza si el payload no trae un `tree` que sea array. */
export function parseBucketListing(payload: unknown): BucketDesign[];
```

Se eliminan `R2Design`, `R2DesignMap`, `parseR2Listing` y `applyR2Design` **en la Tarea 6**, cuando migre el último consumidor: quitarlos aquí rompería el tipado de `useFeaturedCatalog` y de las tres páginas que aún los usan.

- [ ] **Paso 1: escribir los tests que fallan**

Añadir a `src/app/lib/r2Labels.test.ts` un bloque `describe('parseBucketListing', …)` con estos casos (los bloques de `parseR2Listing` y `applyR2Design` se quedan hasta la Tarea 6):

```ts
it('convierte el árbol del Worker en una lista de designs', async () => {
  const { parseBucketListing } = await importR2Labels();
  expect(parseBucketListing(ARBOL)).toEqual([
    { catalog: 'navidad', label: 'santa-claus', slug: 'navidad-26389',
      mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
      artworkKey: 'art/navidad/santa-claus/navidad-26389.png' },
  ]);
});

it('descarta las entradas sin slug o sin etiqueta', async () => {
  const { parseBucketListing } = await importR2Labels();
  expect(parseBucketListing({ tree: [{ slug: 'navidad-1' }, { label: 'grinch' }] })).toEqual([]);
});

it('un arte sin foto se queda en la lista, con mockupKey null', async () => {
  const { parseBucketListing } = await importR2Labels();
  expect(parseBucketListing({ tree: [{ catalog: 'navidad', label: 'grinch', slug: 'navidad-01', mockupKey: null, artworkKey: 'art/navidad/grinch/x.png' }] })[0]?.mockupKey).toBeNull();
});

it('lanza si la respuesta no es un listado', async () => {
  const { parseBucketListing } = await importR2Labels();
  expect(() => parseBucketListing(null)).toThrow(/listado/i);
  expect(() => parseBucketListing({})).toThrow(/listado/i);
  expect(() => parseBucketListing({ tree: 'nope' })).toThrow(/listado/i);
});
```

- [ ] **Paso 2: ejecutar y comprobar que falla**

Run: `npm test -- src/app/lib/r2Labels.test.ts`
Expected: FAIL — `parseBucketListing` no existe.

- [ ] **Paso 3: implementar**

`src/app/lib/r2Labels.ts` añade `BucketDesign` y `parseBucketListing`: valida que `body.tree` sea un array (si no, `throw new Error('La respuesta del Worker no es un listado de R2.')`), y por cada entrada devuelve el objeto solo si `slug` y `label` son cadenas no vacías; `catalog` es cadena (vacía si falta), `mockupKey` y `artworkKey` son cadena o `null`.

Lo viejo (`R2Design`, `R2DesignMap`, `parseR2Listing`, `applyR2Design`) se queda intacto hasta la Tarea 6.

- [ ] **Paso 4: ejecutar y comprobar que pasa**

Run: `npm test -- src/app/lib/r2Labels.test.ts`
Expected: PASS.

- [ ] **Paso 5: gates y commit**

```bash
npm run typecheck && npm test && npm run build
git add src/app/lib/r2Labels.ts src/app/lib/r2Labels.test.ts
git commit -m "refactor(catalogo): el listado de R2 es una lista de designs"
```

---

### Tarea 3: la lista unida

**Files:**
- Create: `src/app/lib/bucketCatalog.ts`
- Test: `src/app/lib/bucketCatalog.test.ts`

**Interfaces:**
- Consumes: `BucketDesign` de `./r2Labels`; `CatalogItem` de `./catalog`; `bucketAsset` de `./catalogAssets`; `humanizeLabel` de `./catalogCode`.
- Produces:

```ts
/** Un design del bucket que tiene foto de venta: los únicos que llegan a la web. */
export type BucketDesignConFoto = BucketDesign & { mockupKey: string };

/** Título de un design que no tiene fila: «Grinch 10». */
export function derivedTitle(entry: BucketDesign): string;

/** El design del árbol como CatalogItem, enriquecido con la fila si la hay. */
export function bucketDesignToItem(entry: BucketDesignConFoto, row: CatalogItem | null): CatalogItem;

/** La entrada con foto de ese slug, o null. */
export function findBucketDesign(tree: BucketDesign[] | null, slug: string): BucketDesignConFoto | null;

/** La lista pública: solo entradas con foto, unidas con las filas. */
export function mergeBucketCatalog(tree: BucketDesign[], rows: CatalogItem[]): CatalogItem[];
```

El tipo `BucketDesignConFoto` es lo que hace imposible pintar una card sin foto: quien llama tiene que narrowingarlo antes, y `findBucketDesign` y `mergeBucketCatalog` ya lo hacen.

- [ ] **Paso 1: escribir los tests que fallan**

En `src/app/lib/bucketCatalog.test.ts` (con `VITE_CATALOG_ASSET_BASE` fijada por `vi.stubEnv` e import dinámico, como en `r2Labels.test.ts`):

```ts
it('con fila, manda el bucket en etiqueta y rutas y la fila en lo demás', …);
// entry: catalog/navidad/grinch/10.png + art/…/10.png; row: title 'Grinch con vestido', priceCents 1200, label 'otra'
// espera: label 'grinch', mockupUrl `${BASE}/catalog/navidad/grinch/10.png`,
// artworkUrl `${BASE}/art/navidad/grinch/10.png`, title 'Grinch con vestido', priceCents 1200

it('sin fila, título derivado y sin precio', …);
// espera: title 'Grinch 10', priceCents null, sizes null, productId null, designId null,
// id 'r2:navidad-10', sortOrder Number.MAX_SAFE_INTEGER

it('un slug sin id numérico no inventa id en el título', …);
// slug 'navidad-grinch', label 'grinch' → title 'Grinch'

it('sin arte plano en el bucket, artworkUrl es null aunque la fila traiga uno', …);

it('un arte sin foto no entra en la lista', …);
// tree con una entrada mockupKey null → mergeBucketCatalog devuelve []

it('una fila sin fichero no entra en la lista', …);
// rows con un slug que no está en el tree → no aparece

it('ordena por sort_order y luego los designs sin fila por slug', …);
// filas con sortOrder 2 y 1 → 1, 2; luego los sin fila por slug ascendente

it('findBucketDesign ignora las entradas sin foto', …);
// entrada con mockupKey null y ese slug → null
```

- [ ] **Paso 2: ejecutar y comprobar que falla**

Run: `npm test -- src/app/lib/bucketCatalog.test.ts`
Expected: FAIL — el módulo no existe.

- [ ] **Paso 3: implementar**

```ts
export function derivedTitle(entry: BucketDesign): string {
  const base = humanizeLabel(entry.label);
  const id = entry.slug.split('-').pop() ?? '';
  if (!base) return entry.slug;
  return /^\d+$/.test(id) ? `${base} ${id}` : base;
}
```

`bucketDesignToItem`: si `row` es null, construye el item con `id: \`r2:${entry.slug}\``, `title: derivedTitle(entry)`, `priceCents: null`, `sizes: null`, `productId: null`, `designId: null`, `sortOrder: Number.MAX_SAFE_INTEGER`, `label: entry.label`, `categorySlug: undefined`, `categoryName: undefined`; si hay fila, `{ ...row, label: entry.label, mockupUrl: bucketAsset(entry.mockupKey!), artworkUrl: entry.artworkKey ? bucketAsset(entry.artworkKey) : null }`.

`findBucketDesign`: devuelve la primera entrada cuyo `slug` coincide **y** cuyo `mockupKey` no es null.

`mergeBucketCatalog`: filtra las entradas con foto, las une con un `Map` de filas por slug, y ordena: primero las que tienen fila por `(sortOrder, slug)`, después las que no por `slug`.

- [ ] **Paso 4: ejecutar y comprobar que pasa**

Run: `npm test -- src/app/lib/bucketCatalog.test.ts`
Expected: PASS.

- [ ] **Paso 5: gates y commit**

```bash
npm run typecheck && npm test && npm run build
git add src/app/lib/bucketCatalog.ts src/app/lib/bucketCatalog.test.ts
git commit -m "feat(catalogo): la lista publica se construye desde el bucket"
```

---

### Tarea 4: `useR2Labels` expone el árbol y sus estados

**Files:**
- Modify: `src/app/hooks/useR2Labels.ts`
- Test: `src/app/hooks/useR2Labels.test.ts` (nuevo)

**Interfaces:**
- Consumes: `parseBucketListing`, `BucketDesign` de `../lib/r2Labels`.
- Produces:

```ts
export interface R2ListingState {
  /** El árbol del bucket. `null` cuando no se pudo leer. */
  tree: BucketDesign[] | null;
  loading: boolean;
  /** `VITE_R2_LABELS_URL` está definida. */
  configured: boolean;
  /** La lectura falló (o la respuesta no era un listado). */
  error: boolean;
}

export function useR2Labels(): R2ListingState;
```

- [ ] **Paso 1: escribir los tests que fallan**

`src/app/hooks/useR2Labels.test.ts`, con `// @vitest-environment jsdom`, el mismo `renderHook` de `useFeaturedCatalog.test.ts` y `fetch` simulado con `vi.stubGlobal`:

```ts
it('sin VITE_R2_LABELS_URL no hace fetch y devuelve configured false', …);
// fetch no llamado; tree null; configured false; error false; loading false

it('con el Worker responde el árbol y deja de cargar', …);
// fetch → { ok: true, json: { tree: [ENTRADA] } } → tree con 1 entrada, loading false, error false

it('si el Worker responde 500, error true y tree null', …);

it('si la respuesta no es un listado, error true', …);
// json: {} → parseBucketListing lanza → error true

it('el listado se pide una sola vez por sesion', …);
// dos montajes del hook → un solo fetch
```

- [ ] **Paso 2: ejecutar y comprobar que falla**

Run: `npm test -- src/app/hooks/useR2Labels.test.ts`
Expected: FAIL — el hook devuelve `designs`, no `tree`.

- [ ] **Paso 3: implementar**

El hook pasa a devolver `R2ListingState`. La caché de módulo sigue siendo una promesa por sesión, pero ahora guarda `{ tree } | { error }`; en el caso de error se limpia la caché (`cache = null`) para reintentar en el siguiente montaje. `loading` arranca en `isR2LabelsConfigured()` y baja cuando la promesa se resuelve. `configured` es `isR2LabelsConfigured()`.

- [ ] **Paso 4: ejecutar y comprobar que pasa**

Run: `npm test -- src/app/hooks/useR2Labels.test.ts`
Expected: PASS.

- [ ] **Paso 5: gates y commit**

```bash
npm run typecheck && npm test && npm run build
git add src/app/hooks/useR2Labels.ts src/app/hooks/useR2Labels.test.ts
git commit -m "feat(catalogo): el hook de R2 expone el arbol y el error"
```

---

### Tarea 5: `useFeaturedCatalog` construye la lista unida

**Files:**
- Modify: `src/app/hooks/useFeaturedCatalog.ts`
- Modify: `src/app/lib/catalog.ts` (añade `listCatalogCategoryRefs`)
- Test: `src/app/hooks/useFeaturedCatalog.test.ts` (se reescribe), `src/app/lib/catalog.test.ts` (un caso nuevo)

**Interfaces:**
- Consumes: `useR2Labels`, `mergeBucketCatalog` de `../lib/bucketCatalog`, `listCatalogItemsWithTotal`, `listCatalogCategoryRefs` de `../lib/catalog`, `isCatalogConfigured`.
- Produces: `useFeaturedCatalog(limit?)` sigue devolviendo `{ items, categories, total, loading, error, configured }`, donde:
  - `items` = la lista unida recortada a `limit`;
  - `total` = el número de cards de la lista unida **completa** (no el de `items`);
  - `categories` = las categorías activas con el contador recalculado sobre la lista unida completa;
  - `error` = el listado del bucket no se pudo leer (sin configurar o caído);
  - `configured` = `isCatalogConfigured()`.

- [ ] **Paso 1: escribir el test que falla en `catalog.test.ts`**

```ts
it('lista las categorías activas sin contar nada', async () => {
  // respuesta de catalog_categories con una fila
  // espera: [{ id, slug, name }] y que NO se haya consultado catalog_items
});
```

- [ ] **Paso 2: escribir los tests que fallan en `useFeaturedCatalog.test.ts`**

El archivo se reescribe: el cliente de Supabase simulado se mantiene, y se añade `vi.stubGlobal('fetch', …)` para el Worker. Casos:

```ts
it('sin VITE_R2_LABELS_URL devuelve error true y no consulta la base de datos', …);
// error true, items [], total 0, y callsOf('from') vacío

it('une el árbol con las filas y recalcula los contadores', …);
// árbol con 2 designs (uno con fila, uno sin); filas con una categoría
// espera: items con el título de la fila y el derivado; categories[0].count = los que tienen esa categoría

it('el total cuenta la lista completa aunque limit recorte los items', …);
// limit 1 con 2 designs → items.length 1, total 2

it('si el Worker falla, error true y lista vacía', …);

it('si Supabase falla, devuelve la lista del bucket sin enriquecer y sin error', …);
// error false; items con títulos derivados; priceCents null
```

- [ ] **Paso 3: ejecutar y comprobar que fallan**

Run: `npm test -- src/app/hooks/useFeaturedCatalog.test.ts src/app/lib/catalog.test.ts`
Expected: FAIL.

- [ ] **Paso 4: implementar `listCatalogCategoryRefs`**

En `src/app/lib/catalog.ts`:

```ts
/** Categorías activas, sin contador: el contador lo pone quien conoce la lista. */
export async function listCatalogCategoryRefs(): Promise<Omit<CatalogCategory, 'count'>[]>
```

Misma consulta que `listCatalogCategories()` pero sin el `countPublicCatalogItems` por fila. `listCatalogCategories()` no se toca.

- [ ] **Paso 5: implementar el hook**

```ts
const ROWS_LIMIT = 500;
```

Estado: `rows`, `categoryRefs`, `rowsLoading`. Un `useEffect` que solo corre cuando `tree` no es null: pide `listCatalogItemsWithTotal({ limit: ROWS_LIMIT, includeCategory: true })` y `listCatalogCategoryRefs()`; si algo falla, `console.error` y sigue con `rows = []` y `categoryRefs = []` (lista sin enriquecer, sin `error`).

Derivados:

```ts
const all = useMemo(() => (tree ? mergeBucketCatalog(tree, rows) : []), [tree, rows]);
const items = all.slice(0, limit);
const categories = useMemo(() => categoryRefs.map((ref) => ({ ...ref, count: all.filter((i) => i.categorySlug === ref.slug).length })), [categoryRefs, all]);
const unavailable = !listing.configured || listing.error;
const loading = !unavailable && (listing.loading || rowsLoading);
```

`error` es `unavailable`. `configured` es `isCatalogConfigured()`. Cuando `unavailable`, no se consulta nada. Y si `!isCatalogConfigured()`, tampoco: sin base de assets no hay imágenes que enseñar, así que `items` vuelve vacío sin tocar Supabase ni el Worker (es lo que ya hace el hook hoy).

- [ ] **Paso 6: ejecutar y comprobar que pasan**

Run: `npm test -- src/app/hooks/useFeaturedCatalog.test.ts src/app/lib/catalog.test.ts`
Expected: PASS.

- [ ] **Paso 7: gates y commit**

```bash
npm run typecheck && npm test && npm run build
git add src/app/hooks/useFeaturedCatalog.ts src/app/lib/catalog.ts src/app/hooks/useFeaturedCatalog.test.ts src/app/lib/catalog.test.ts
git commit -m "feat(catalogo): el hook destacado lee la lista unida"
```

---

### Tarea 6: ficha, maquetador y producto resuelven el design por el bucket

**Files:**
- Modify: `src/app/pages/CatalogDetailPage.tsx`
- Modify: `src/app/pages/MaquetadorPage.tsx`
- Modify: `src/app/pages/ProductDetailPage.tsx`

**Interfaces:**
- Consumes: `useR2Labels` (Tarea 4), `findBucketDesign` y `bucketDesignToItem` (Tarea 3), `getCatalogItem` (sin cambios).
- Produces: nada nuevo; las tres páginas dejan de usar `applyR2Design`.

Esta tarea es cableado: no hay infraestructura de tests de páginas en el repo, así que la verificación es el tipado, la suite completa y el build.

- [ ] **Paso 1: `CatalogDetailPage`**

Sustituir `const { designs } = useR2Labels()` y el `applyR2Design` por:

```ts
const { tree, configured, error, loading: listingLoading } = useR2Labels();
const entry = useMemo(() => findBucketDesign(tree, slug ?? ''), [tree, slug]);
const item = useMemo(() => (entry ? bucketDesignToItem(entry, rawItem) : null), [entry, rawItem]);
```

`loading` pasa a ser `listingLoading || (entry !== null && loading)` — la fila solo se pide si el design existe en el bucket. Cuando `!configured || error`, la página muestra un bloque nuevo: «No pudimos cargar el catálogo» con los mismos dos CTA que el bloque de «no encontramos ese diseño». El bloque de «No encontramos ese diseño» se queda para cuando el listado sí se leyó y el slug no está.

- [ ] **Paso 2: `MaquetadorPage`**

Mismo criterio: `findBucketDesign(tree, designSlug)` + `bucketDesignToItem(entry, item)`. Si no hay entrada, no se toca el átomo (el panel ya muestra su estado vacío).

- [ ] **Paso 3: `ProductDetailPage`**

Mismo criterio en el efecto que carga `design` desde `?design=`.

- [ ] **Paso 4: verificar**

```bash
npm run typecheck && npm test && npm run build
```

Expected: 0 errores de tipos, toda la suite en verde, build OK.

- [ ] **Paso 4 bis: borrar la API vieja**

Con las tres páginas y el hook ya migrados, en `src/app/lib/r2Labels.ts` se eliminan `R2Design`, `R2DesignMap`, `parseR2Listing` y `applyR2Design`, y en `src/app/lib/r2Labels.test.ts` los bloques `describe('parseR2Listing', …)` y `describe('applyR2Design', …)`. Comprobar con `grep -rn "applyR2Design\|parseR2Listing" src` que no queda ninguna referencia, y volver a pasar los gates.

- [ ] **Paso 5: commit**

```bash
git add src/app/pages/CatalogDetailPage.tsx src/app/pages/MaquetadorPage.tsx src/app/pages/ProductDetailPage.tsx
git commit -m "feat(catalogo): las fichas resuelven el design desde el bucket"
```

---

### Tarea 7: los estados vacíos distinguen «no hay diseños» de «no se pudo cargar»

**Files:**
- Modify: `src/i18n/locales/es/landing.json`
- Modify: `src/i18n/locales/es/maquetador.json`
- Modify: `src/app/components/landing/FeaturedDesigns.tsx`
- Modify: `src/app/components/maquetador/panels/MaquetadorDesignsPanel.tsx`
- Modify: `src/app/components/catalog/CatalogFilters.tsx`

**Interfaces:**
- Consumes: el `error` del hook (Tarea 5).
- Produces: claves i18n nuevas.

- [ ] **Paso 1: añadir las claves**

`src/i18n/locales/es/landing.json`, dentro de `designs`:

```json
"unavailableTitle": "No pudimos cargar el catálogo",
"unavailableText": "Inténtalo de nuevo en un momento, o escríbenos y te atendemos por WhatsApp."
```

`src/i18n/locales/es/maquetador.json`, dentro de `designs`:

```json
"unavailable": "No pudimos cargar el catálogo. Inténtalo de nuevo en un momento."
```

- [ ] **Paso 2: usarlas**

En `FeaturedDesigns.tsx`, el estado vacío usa `t('designs.unavailableTitle')` y `t('designs.unavailableText')` cuando `error` es true, y los textos de siempre cuando no.

En `MaquetadorDesignsPanel.tsx`, el `<p>` del estado vacío usa `t('designs.unavailable')` cuando `error` es true y `t('designs.empty')` cuando no.

`CatalogPage` no cambia: su `emptyReason` ya distingue `error` de `no-items` y `CatalogEmpty` ya tiene el copy de «No pudimos cargar el catálogo».

- [ ] **Paso 2 bis: deshabilitar los chips de categoría a cero**

En `src/app/components/catalog/CatalogFilters.tsx`, el chip de categoría añade `disabled={category.count === 0}` y las clases `disabled:cursor-not-allowed disabled:opacity-50`, igual que ya hace `CategoryChips`. Es lo que pide §5.5 del spec: con el bucket de hoy las 12 categorías quedan a cero y un chip que solo puede devolver una lista vacía no debe ser pulsable.

- [ ] **Paso 3: verificar y commit**

```bash
npm run typecheck && npm test && npm run build
git add src/i18n/locales/es/landing.json src/i18n/locales/es/maquetador.json src/app/components/landing/FeaturedDesigns.tsx src/app/components/maquetador/panels/MaquetadorDesignsPanel.tsx
git commit -m "feat(catalogo): el estado vacio distingue fallo de catalogo vacio"
```

---

### Tarea 8: verificación final, Worker listo para desplegar y revisión fresca

**Files:**
- Modify: `.superpowers/sdd/2026-12-24-catalogo-dinamico/progress.md`

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: la rama verificada y el comando de despliegue del Worker.

- [ ] **Paso 1: gates completos**

```bash
export npm_config_cache="$PWD/.npm-cache"
npm run typecheck && npm test && npm run build
```

- [ ] **Paso 2: empaquetar el Worker sin desplegarlo**

```bash
export TMPDIR="$PWD/.preview/tmp" WRANGLER_LOG_PATH="$PWD/.preview/wrangler-logs"
wrangler deploy --config workers/r2-labels/wrangler.toml --dry-run --outdir .preview/tmp/wtest-out
```

Expected: empaqueta sin error. Si falla por credenciales, es el token: el de esta cuenta solo tiene R2 y hace falta uno con `Workers Scripts: Edit`.

- [ ] **Paso 3: revisión fresca de la rama**

Lanzar un agente `verifier` sobre `main..HEAD` con el spec y el plan como autoridad, y con la instrucción de no tocar ficheros. Recoger los hallazgos, arreglar los importantes en un solo pase y volver a pasar los gates.

- [ ] **Paso 4: cerrar el libro de progreso**

Marcar cada tarea con su commit y anotar lo que queda fuera (desplegar el Worker, poner `VITE_R2_LABELS_URL`, desplegar la web).

- [ ] **Paso 5: commit final**

```bash
git add .superpowers/sdd/2026-12-24-catalogo-dinamico/progress.md
git commit -m "docs(sdd): cierre del catalogo dinamico"
```

**No hay push ni merge en este plan.** El spec exige que el Worker esté desplegado antes que la web (§4.3): desplegar la rama sin el Worker deja el catálogo de producción en blanco.
