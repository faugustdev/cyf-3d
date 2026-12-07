# Catálogo de Navidad — Diseño

**Fecha:** 2026-12-07
**Proyecto:** cyf-3d (CYF Custom — landing + configurador 3D + ecommerce manual)
**Alcance:** revivir el backend, construir el catálogo de designs de Navidad y cerrar los huecos visibles de la web.

---

## 1. Contexto y hallazgos

### 1.1 Estado real del proyecto (auditado, no supuesto)

El núcleo funcional está construido y es sólido:

- Configurador 3D Babylon.js (modelos desde Supabase Storage, colores, capas, screenshot, fullscreen, LOD).
- Ecommerce manual completo: `products` → detalle → carrito persistido → checkout (RHF+zod) → comprobante de pago con upload → `my-orders` con Realtime → vista pública de pedido → admin de pedidos con transiciones.
- Layout system: `AdminLayout` (sidebar + bottom-nav + drawer) y `ConsumerLayout` (navbar + carrito).
- Calculadoras: 9 módulos + `calculator_configs` versionado + `config_audit_log` + `calculation_history`.
- Auth con MFA TOTP, 3 roles, permisos por módulo.
- Biblioteca de diseños: `saved_designs` + `design_folders` + bucket `design-images` + RLS de lectura anónima.
- Campaña "Juntos a Seúl": página pública + visor 3D + picker + pre-orden por tanda.

El commit `fbf2ff3` ("feat(designs): public folders + RLS for anonymous curation reads") ya construyó
exactamente la primitiva que necesita un catálogo público: una carpeta (`design_folders`) marcada
`is_public = true` con un `slug`, leída por visitantes anónimos sin login. El catálogo encaja sobre
esa base, no la reemplaza.

### 1.2 El bloqueo real: el backend no existe

Verificado con DNS-over-HTTPS de Google (resolver independiente de la red local):

| Proyecto Supabase | Ref | Estado DNS | Fuente en el repo |
|---|---|---|---|
| CYF (el que usa la web) | `uifptzhwkdknmqkdjopy` | **NXDOMAIN** | `.env`, `supabase/.temp/project-ref` |
| CYF (documentado) | `jushzjpeetegcjyikclb` | **NXDOMAIN** | `docs/SUPABASE_AUTH_SETUP.md:191`, `.github/SUPABASE_KEEPALIVE_SETUP.md:24` |
| (control A) otro proyecto | `kwarbetldkfcyuljwiwk` | resuelve → REST 401 | otro repo |
| (control B) otro proyecto | `txnibwiyyzfngkbvtwxp` | resuelve → REST 401 | otro repo |

Los dos controles prueban que el DNS de Supabase funciona desde esta máquina y que NXDOMAIN en
estos dos refs significa proyecto **eliminado**, no pausado. La diferencia clave: un proyecto
pausado conserva su DNS y responde con un error de autenticación (401), no con NXDOMAIN.

Corroboración independiente: el workflow `keep-supabase-active.yml` **tuvo éxito hasta el 2026-05-18**
y **falló desde el 2026-05-21**; su último run fue el 2026-06-11 y dejó de ejecutarse (los cron de
GitHub se desactivan tras 60 días de inactividad del repo). El repo tuvo commits hasta el 2026-09-20.
Los proyectos Free de Supabase se pausan a los 7 días de inactividad y se **borran a los ~90 días**.

**Consecuencia:** `https://cyf-landing-page.vercel.app` (el sitio vivo, HTTP 200) sigue sirviendo el
bundle, pero todo lo que Supabase alimenta está muerto: productos, órdenes, diseños, carpetas,
calculadoras, `company_info`, canales de contacto. El sitio carga; el contenido no llega.

**El plan asume un proyecto Supabase nuevo** (el usuario está creándolo). El ref cambia, y con él
`.env`, `.env.example`, `supabase/.temp/`, los secretos de GitHub Actions y las URLs de `index.html`.
El esquema y las semillas no se pierden: viven en las 14 migraciones de `supabase/migrations/`.

### 1.3 Inventario del material de Navidad

`~/Google Drive/My Drive/JGraficos-Groups/navidad/`

- **350 JPG**, 69,8 MB en total (mediana 176 KB, máx 390 KB).
- **292 únicos** — 58 duplicados exactos (mismo MD5, nombres distintos). Se deduplican por checksum.
- Resoluciones mezcladas: 1275×1014, 1024×1280, 1280×1280, 800×800, 1254×1254, 1000×1000.
  La retícula debe tolerar proporciones distintas (sin `aspect-square` duro).
- Cuatro lotes por fecha de captura: `2026-10-05` (77), `2026-10-22` (93), `2026-10-30` (18), `2026-11-11` (162).
- Contenido: **mockups de producto** — la prenda con el diseño ya estampado (camiseta, suéter, franela
  sobre modelo o en flat lay, en interior natal). Son la foto de venta, no el arte plano.

Arte plano imprimible (PNG con alfa) vive en otro sitio, dentro de los export del chat:

- `ChatExport_JGraficos👍_2/files/27197_Navideño.zip` → `png/` (6 PNG con alfa, 4855×5625) + `mkp/` (7 mockups).
- `ChatExport_JGraficos👍_2/files/27232_- DTF_PRO.zip` → `PNG/` (15 PNG con alfa, 3000×3000) + `MOCK UP/` (11 mockups).
- `ChatExport_JGraficos👍_2/files/27093-27106_Grinch agenda.png/.psd` (4 pares).

**Y el dato que define el alcance del CTA (c):** esos PNG planos **no emparejan 1:1** con los mockups
de `navidad/`. Los mockups de `navidad/` vienen de los mensajes 26389–27089; el `files/` del primer
export cubre los mensajes 2–7232 y el segundo export cubre 27092+. Los intervalos **no se solapan**.
Comprobado por MD5: 30 fotos del export 2 coinciden con `navidad/`, 0 mockups de `DTF_PRO` coinciden.

Es decir: **de los 292 designs únicos de Navidad tenemos el mockup de venta de todos, y el arte plano
imprimible de solo ~25**. Para la mayoría no hay PNG listo para estampar.

### 1.4 Deuda visible detectada (en alcance según decisión del usuario)

| # | Problema | Ubicación |
|---|---|---|
| D1 | Sin ruta 404 (ruta `*` inexistente) | `src/app/App.tsx` |
| D2 | `/favicon.svg` referenciado y ausente | `index.html:39` |
| D3 | `/apple-touch-icon.png` referenciado y ausente | `index.html:40` |
| D4 | `og-image.jpg` / `twitter-image.jpg` / `logo.jpg` ausentes | `index.html:21,30,53,140` |
| D5 | `/placeholder.jpg` ausente | `ProductDetailPage.tsx:295` |
| D6 | Cero scripts de test/lint/typecheck; `tsconfig.json` con `strict: false` | `package.json:11-14` |
| D7 | Tipos Supabase faltantes para `product_categories`, `product_models`, `company_info` | `types/supabase.ts` vs `useProductCatalog.ts:36-44` |
| D8 | Credenciales de Supabase en claro en docs | `docs/ADMIN_SYSTEM_README.md`, `docs/SUPABASE_AUTH_SETUP.md`, `docs/supabase-admin-setup.sql` |
| D9 | GCC congelado en 2026-03-23 | `.GCC/` |
| D10 | README obsoleto (solo `npm i` / `npm run dev`) | `README.md` |
| D11 | HeroSection con 2 CTAs muertos | `HeroSection.tsx:32-42` |
| D12 | Ningún `<img>` del repo usa `loading="lazy"` | grep `loading=` → 0 |

### 1.5 Restricciones de hosting

- **Cloudflare R2 (decidido):** `wrangler` está instalado (`/opt/homebrew/bin/wrangler`, v4.171.0) pero **su token expiró** y no hay `CLOUDFLARE_API_TOKEN` ni `~/.wrangler/config`. `wrangler login` es interactivo → **requiere la acción del usuario en su navegador**, con la cuenta de `cyfcustom@gmail.com` (confirmado por el usuario como la correcta para CYF).
- El DNS de `api.cloudflare.com` es resoluble pero las credenciales son el bloqueo, no la red.
- Precedente en el repo: `scripts/upload-campaign-r2.sh` + `VITE_CAMPAIGN_ASSET_BASE` (`src/app/lib/campaignAssets.ts:8`) para servir desde CDN con fallback al bundle.

---

## 2. Decisiones tomadas

| Decisión | Elección | Consecuencia de diseño |
|---|---|---|
| Backend | **Revivir Supabase primero** | El proyecto nuevo es un acierto: el esquema se reconstruye con las 14 migraciones. El ref cambia. |
| CTA del catálogo | **Los tres: (a) galería + WhatsApp, (b) producto comprable, (c) cargar en el configurador 3D** | El catálogo necesita una capa de datos propia, no solo `design_folders`. El CTA (c) queda limitado a los designs con arte plano disponible (~25 de 292) — se marca explícitamente en la UI. |
| Hosting de imágenes | **Cloudflare R2 con URL propia** | Las imágenes NO se commitean. Se suben a R2 y se sirven por `VITE_CATALOG_ASSET_BASE`. |
| Alcance de "terminarla" | **Catálogo + 404 + assets rotos + typecheck** | D1–D7 entran; D8–D12 quedan para otra ronda. |

**Requisito explícito del usuario:** *"mira que ya tenemos una infraestructura mejorable"*. El
catálogo **no introduce una tabla paralela** — se apoya en `design_folders` + `saved_designs` +
`products`, que ya existen, y los extiende con lo mínimo necesario.

---

## 3. Arquitectura

### 3.1 Principio de encaje

El catálogo es **una carpeta pública con slug**, igual que la campaña de Seúl. La diferencia es que
una entrada de catálogo necesita **más metadatos** que un `saved_design` (precio, tallas, mockup de
venta vs. arte plano, disponibilidad). Extender `saved_designs` con esas columnas mezcla dos
preocupaciones; crear `catalog_items` desde cero desperdicia el mecanismo de carpetas públicas ya
probado.

**Solución: tabla `catalog_items` como índice ligero + `design_folders` como contenedor.**

```
catalog_items            ← una fila por design publicable (metadatos de venta)
  id            uuid pk
  folder_id     uuid → design_folders.id   (contenedor; la carpeta pública sigue siendo el gate)
  slug          text unique                (para deep-link /catalogo/:slug)
  title         text
  artwork_url   text   ← PNG plano con alfa (nullable: solo ~25 designs lo tienen)
  mockup_url    text   ← foto de venta (R2)  [obligatorio]
  product_id    uuid → products.id  nullable  (CTA b: comprar)
  design_id     uuid → saved_designs.id nullable  (CTA c: cargar en 3D)
  price_cents   int   nullable
  sizes         text[] nullable
  sort_order    int
  is_public     boolean default false
  created_at    timestamptz
```

Por qué esta forma:

- **Reutiliza el gate de lectura anónima que ya existe.** `catalog_items` tiene su propia policy
  `USING (is_public = true)`, igual que `public_select_public_folders`. No se toca la RLS de
  `saved_designs`.
- **`design_id` enlaza con el CTA (c) sin duplicar capas.** Un design de catálogo que además es
  `saved_design` se carga con el `applyDesign` que ya existe (`useDesignLibrary.ts:169-181`).
- **`product_id` enlaza con el CTA (b) sin reescribir el carrito.** El `product` ya tiene precio,
  disponibilidad y `print_techniques` (`types/supabase.ts:395-412`).
- **`folder_id` mantiene la semántica de "colección".** Navidad es una carpeta; mañana "Día del
  Padre" o "Diseños de la empresa" son otras carpetas con el mismo `slug`.
- **Orden explícito** con `sort_order` (no dependemos del orden de un `uuid[]`).

### 3.2 Migración nueva

`supabase/migrations/20260915000000_catalog_items.sql`

```sql
CREATE TABLE IF NOT EXISTS catalog_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folder_id    UUID REFERENCES design_folders(id) ON DELETE SET NULL,
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  artwork_url  TEXT,
  mockup_url   TEXT NOT NULL,
  product_id   UUID REFERENCES products(id) ON DELETE SET NULL,
  design_id    UUID REFERENCES saved_designs(id) ON DELETE SET NULL,
  price_cents  INTEGER,
  sizes        TEXT[],
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_public    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS catalog_items_public_sort_idx
  ON catalog_items (sort_order, created_at DESC) WHERE is_public = TRUE;

ALTER TABLE catalog_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_catalog_items" ON catalog_items;
CREATE POLICY "public_select_catalog_items" ON catalog_items
  FOR SELECT USING (is_public = TRUE);

DROP POLICY IF EXISTS "admins_manage_catalog_items" ON catalog_items;
CREATE POLICY "admins_manage_catalog_items" ON catalog_items
  FOR ALL USING (get_user_role(auth.uid()) = 'admin')
  WITH CHECK (get_user_role(auth.uid()) = 'admin');
```

Además: un `folder` público con `slug = 'navidad'` para que la navegación por colección
(`/catalogo?coleccion=navidad`) tenga una fuente única.

### 3.3 Rutas

```
/catalogo                      → página pública del catálogo (ConsumerLayout)
/catalogo/:slug                → detalle de un design (CTA b y c)
```

Se añade `<Route path="/catalogo" element={<ConsumerLayout><CatalogPage /></ConsumerLayout>} />` y
`<Route path="/catalogo/:slug" element={<ConsumerLayout><CatalogDetailPage /></ConsumerLayout>} />`
en `src/app/App.tsx`, siguiendo el patrón exacto de `/product/:id` y `/juntos-a-seul`.

### 3.4 Dónde viven las imágenes

```
R2:  cyf-catalog/na/<slug>.<ext>      mockups de venta (69,8 MB → ~290 tras deduplicar)
R2:  cyf-catalog/art/<slug>.png       arte plano con alfa (solo los ~25 que existen)
URL: {VITE_CATALOG_ASSET_BASE}/catalog/na/<slug>.<ext>
```

**El manifiesto y la tabla guardan la clave RELATIVA** (`na/<slug>.<ext>`,
`art/<slug>.png`), no una URL absoluta. El dominio del bucket todavía no está
configurado (`cdn.cyfcustom.site` no resuelve), así que congelarlo obligaría a
re-ejecutar la ingesta —y por tanto a pedir `wrangler login`— cada vez que
cambiara. La resolución ocurre en la capa de datos, con
`VITE_CATALOG_ASSET_BASE` decidido en el despliegue.

El cliente resuelve contra `VITE_CATALOG_ASSET_BASE` con el mismo patrón que
`campaignAssets.ts`:

```ts
// src/app/lib/catalogAssets.ts
export const CATALOG_ASSET_BASE =
  (import.meta.env.VITE_CATALOG_ASSET_BASE ?? '').replace(/\/$/, '');

export function catalogAsset(path: string): string {
  return `${CATALOG_ASSET_BASE}/catalog/${path}`;
}
```

**El catálogo no tiene fallback al bundle**, a diferencia de la campaña: las 292 imágenes sumarían
69,8 MB a cada build de Vercel y el repo ya establece que `public/` está reservado para assets
pequeños (9 archivos). Si `VITE_CATALOG_ASSET_BASE` no está definido, la página degrada a un
estado vacío con mensaje explícito, no a imágenes rotas.

### 3.5 Pipeline de ingesta

Script de Node (`scripts/ingest-navidad.mjs`), ejecutable bajo demanda, no en el build:

1. Lee `navidad/` del Drive (ruta configurable por flag).
2. Calcula MD5 → deduplica (350 → 292).
3. Sube el archivo original a R2 con `wrangler r2 object put --remote` (mismo patrón que
   `upload-campaign-r2.sh`), con `cache-control: public, max-age=31536000, immutable`
   (el nombre del archivo lleva el id, así que la URL cambia cuando cambia el contenido).
   **El flag `--remote` es obligatorio**: sin él, wrangler 4 escribe en el store local
   (`.wrangler/state/v3/r2/`) y sale con código 0 sin subir nada a la nube.
   **Los derivados por tamaño (WebP, thumbnail de 600 px) quedan para una ronda
   posterior**: los originales son JPEG de mediana 176 KB y 69,8 MB en total, que
   R2 sirve bien; añadir una cadena de conversión sin `sharp`/`cwebp` instalados
   añadiría una dependencia del sistema a cambio de poco.
4. Genera un slug estable desde el nombre del archivo (`photo_2026-10-05_06-33-34_26389` →
   `navidad-26389`).
5. Emite `catalog-items.navidad.json` — el manifiesto con slug, título, mockup_url, sort_order y
   flags (`has_artwork`, `has_product`, `has_design`).
6. Con `--seed` opcionalmente hace `INSERT` de las filas en `catalog_items` vía la service-role key
   (nunca en el repo: variable de entorno).

**Los metadatos no se inventan.** `title` sale del nombre del archivo; si el nombre no lo describe
(los nombres son `photo_<fecha>_<id>`), el título mostrado se deriva del slug y el admin lo edita
desde el panel. No se escriben descripciones de marketing ficticias ni "precios de referencia"
sin base — `price_cents` queda `NULL` y la UI muestra "Consultar precio" hasta que se fije.

### 3.6 El CTA (c) y su límite real

`/catalogo/:slug` ofrece:

- **Personalizar en 3D** — solo si `design_id` está resuelto. Lleva a
  `/configurator/<model_slug>?design=<saved_design_id>`, que el configurador aplica con el
  `applyDesign` existente. Requiere que el `saved_design` tenga `model_slug` y `layers` (capa con
  `thumbnail` = PNG plano).
- **Añadir al carrito** — solo si `product_id` está resuelto (CTA b).
- **Consultar por WhatsApp** — siempre (CTA a). Es el CTA de reserva para los ~267 designs sin
  arte plano: el cliente ve el mockup, pregunta y CYF confirma disponibilidad.

**La UI no promete lo que no puede hacer.** Cada design muestra su estado real: si no hay arte
plano, el botón de 3D no aparece (no aparece deshabilitado ni con un tooltip que confunda); si no
hay producto, el de comprar tampoco. Un badge discreto marca el arte plano como disponible en
*"Personalizable"*.

### 3.7 Sincronización mockup ↔ arte plano

Los ~25 designs con arte plano (de `Navideño.zip` y `DTF_PRO.zip`) **no** tienen mockup propio en
`navidad/`. Para que el CTA (c) funcione en ellos hay que emparejarlos. Se hace por **similitud
visual**, no por nombre:

- El mockup y el arte plano comparten composición (el diseño centrado en el pecho). Se recorta la
  zona central superior de cada mockup y se compara con el arte plano reescalado.
- Se puntúa por histograma/perceptual hash; por encima de umbral se empareja y se registra.
- Los emparejamientos dudosos quedan **sin emparejar** (mejor un CTA ausente que uno que cargue
  el arte equivocado en la prenda).
- Cada pareja validada se materializa como un `saved_designs` (capa = PNG plano, `preview_url` =
  mockup) para que el `applyDesign` funcione sin cambios.

Este emparejamiento es un **paso opcional y aparte, fuera de esta ronda**: el catálogo con
(a) y (b) no lo necesita. Los ~25 designs con arte plano se cargarán en el configurador en
cuanto se haga el emparejamiento; hasta entonces, el CTA (c) simplemente no aparece para ellos,
que es el comportamiento correcto y ya está diseñado.

### 3.8 La web en R2 vs. la web en Supabase

El sitio vive en Vercel (`cyf-landing-page.vercel.app`, repo `cyfcustom/cyf-3d`). Vercel sigue
siendo el host de la app; **R2 es solo la CDN de imágenes**. No se replica el sitio en R2.

---

## 4. Componentes

```
src/app/pages/CatalogPage.tsx          — grilla + filtros + carga
src/app/pages/CatalogDetailPage.tsx    — detalle de un design + los 3 CTAs
src/app/components/catalog/
  CatalogGrid.tsx      — retícula responsive, lazy-load, skeleton
  CatalogCard.tsx      — tarjeta de design (mockup + título + badges)
  CatalogFilters.tsx   — por colección / tipo de prenda / disponibilidad
  CatalogEmpty.tsx     — estado vacío y de error
src/app/lib/catalog.ts                 — cliente Supabase: listar / detalle / seed
src/app/lib/catalogAssets.ts           — resolución de URLs de R2
src/app/hooks/useCatalog.ts            — hook de carga con estados
```

Todos < 500 líneas, interfaces públicas tipadas, `import type` para tipos-only, y el patrón de
errores del repo: `throw new Error(...)` explícito en la capa de datos, nunca `catch {}` mudo.

**Ids y slugs**: `catalog_items.id` es uuid interno; el slug es la clave pública y estable. Los
enlaces usan el slug (legible, compartible, no filtra ids).

---

## 5. Diseño visual

Se aplica el sistema existente del proyecto (`src/styles/theme.css`), no uno nuevo.

- **Tokens**: `--background` (#EDDADA blush cream en claro), `--foreground` (#2C2B1F deep bark),
  `--primary` (#CB8587 rose), `--secondary` (#8E8B63 olive), `--accent` (#D6D4AD beige),
  `--vibrant-orange` (#FF6B35), `--electric-blue` (#00B4D8). Modo oscuro con el set
  "Estudio Nocturno".
- **Tipografía**: `font-urbanist` (ya en `ConsumerLayout`), escala existente.
- **Retícula**: `max-w-7xl`, `px-4 sm:px-6 lg:px-8`, `gap-6 sm:gap-8` — igual que `ProductGrid`.
- **Proporciones variables**: los mockups mezclan 4:5, 1:1 y 5:4. La tarjeta usa
  `aspect-[4/5]` con `object-cover` y el mockup **centrado** — nunca `object-top`, porque los
  diseños están en el pecho de la prenda y un recorte superior los decapita.
- **Hover**: `hover:-translate-y-2 hover:shadow-2xl` + `group-hover:scale-105` en la imagen, que
  es el patrón ya establecido en `ProductGrid.tsx:70-77`.
- **Referencias de taste-skill aplicadas**: sin título de sección redundante; un botón principal por
  pantalla; los bordes de contenido alineados a izquierda y derecha; micro-interacciones de 2 px;
  nada de carruseles ni tilt; iconos de `lucide-react` a tamaño real.

Se **no** replican los efectos de shader/escena de taste-skill: la regla del propio skill es que
los efectos de ese tipo son para páginas de tipo tech, y CYF Custom es un producto físico →
fotografías, tipografía y color planos.

**Carga diferida**: cada `<img>` del catálogo lleva `loading="lazy"` y `decoding="async"` (hoy
cero en todo el repo — D12). La primera tanda usa `fetchpriority="high"`.

---

## 6. Revivir Supabase

El proyecto nuevo (ref distinto) se reconstruye así:

1. `supabase link --project-ref <nuevo-ref>` (el usuario, tras crearlo).
2. `supabase db push` → aplica las 15 migraciones (las 14 existentes + la de `catalog_items`).
3. Verificar buckets: las migraciones crean `models` (público) y `payment-proofs` (privado). Falta
   crear **`design-images`** — en las migraciones solo están sus *policies*, no el `INSERT` del
   bucket. Se añade al script de bootstrap.
4. Re-subir los binarios que no viven en el repo: `public/campaign/model.glb` (13 MB) y los `.glb`
   de `modelos/` a los buckets `models`.
5. Re-seedar lo que las migraciones siembran: `company_info` (000), rates de calculadora (001),
   canales de contacto (003).
6. Actualizar `.env` (VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY), `.env.example`,
   `supabase/.temp/project-ref`, los secretos `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` de
   GitHub, y las URLs de `index.html`.
7. Reactivar el keepalive: el cron `0 9 * * 1,4` está bien, pero GitHub lo desactivó por
   inactividad. Requiere `workflow_dispatch` manual para volver a armarse.

**El `.env` local y los secretos quedan en el gestor de contraseñas, nunca en el repo** (regla de
`AGENTS.md` y del vault).

---

## 7. Cierre de deuda (en alcance)

| # | Acción | Verificación |
|---|---|---|
| D1 | Ruta `*` → `NotFoundPage` con enlace a inicio | navegar a `/ruta-inexistente` |
| D2 | Crear `public/favicon.svg` (icono circular CYF) | sin 404 en `/favicon.svg` |
| D3 | Crear `public/apple-touch-icon.png` (180×180) | sin 404 |
| D4 | Crear `og-image.jpg` (1200×630) y `twitter-image.jpg`; revisar `logo.jpg` | sin 404 + `og:image` resuelve |
| D5 | Reemplazar `/placeholder.jpg` por un placeholder real en `public/` | sin 404 |
| D6 | Añadir `typecheck` (`tsc --noEmit`) y `lint` (`eslint`), y subir `strict` a `true` | `npm run typecheck` con 0 errores |
| D7 | Completar `Database` con `product_categories`, `product_models`, `company_info`, `catalog_items` | `npm run typecheck` verde tras el cambio |

D6 y D7 van juntos: subir `strict: true` sin los tipos faltantes rompe el build, y con
`strict: false` los tipos faltantes no se ven. Se arreglan los tipos primero, luego se sube `strict`,
luego se corrigen los errores que aparecen.

---

## 8. Datos y errores

- **Catálogo vacío** (sin `VITE_CATALOG_ASSET_BASE`, o sin filas públicas): mensaje explícito
  "El catálogo se está preparando" con enlace a contacto/WhatsApp. Nunca una grilla vacía sin
  explicación ni imágenes rotas.
- **Item sin mockup**: imposible por diseño (`mockup_url` es NOT NULL).
- **Imagen que no carga en R2**: `onError` de `<img>` → muestra un bloque con el título y el CTA de
  WhatsApp, no el ícono de imagen rota.
- **Supabase caído**: la página de catálogo degrada a estado vacío con mensaje y CTA de WhatsApp.
  El sitio **sigue funcionando** (es estático en el shell), que es justo lo que faltó en junio.
- **RLS**: `catalog_items` solo es legible con `is_public = true`. El seeding escribe con
  service-role, nunca desde el cliente.

---

## 9. Verificación

**Build y tipos**
- `npm run build` sin errores.
- `npm run typecheck` con 0 errores con `strict: true`.

**Backend**
- `supabase db push` aplica 15 migraciones sin error.
- `curl` a `GET /rest/v1/catalog_items?is_public=eq.true` con la anon key devuelve filas.
- Con la anon key, `GET /rest/v1/catalog_items?is_public=eq.false` devuelve `[]` (RLS efectiva).

**Assets**
- `wrangler r2 bucket list` muestra `cyf-catalog`, y
  `wrangler r2 object get cyf-catalog/catalog/na/navidad-26389.jpg --remote --file /dev/null`
  termina con "Download complete." (código 0). En wrangler 4 no existe
  `wrangler r2 object list`; bajo `r2 object` solo hay `get`, `put` y `delete`.
- La primera imagen de la retícula carga con HTTP 200 desde `cdn.cyfcustom.site`.

**UI (a 1440 / 1024 / 768 / 390)**
- La retícula no desborda en ninguna anchura.
- Las tarjetas con mockup 1:1 y 4:5 se ven bien (proporciones mezcladas).
- Los tres CTAs aparecen solo cuando su dato existe.
- `loading="lazy"` confirmado en el HTML.

**Regresión**
- `/`, `/product/:id`, `/checkout`, `/juntos-a-seul`, `/configurator/_` siguen funcionando.
- El configurador sigue cargando modelos desde el bucket `models`.

---

## 10. Fuera de alcance (próxima ronda)

D8 (rotar credenciales expuestas en `docs/`), D9 (actualizar `.GCC/`), D10 (README real),
D11 (CTAs del hero), D12 (`loading="lazy"` global, más allá del catálogo).

También fuera: la migración de las ~267 designs sin arte plano (requiere el arte del grupo de
Telegram), el emparejamiento automático mockup↔arte más allá de los ~25 ya identificados, y la
publicación en Vercel (la hace el usuario).

---

## 11. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| El proyecto Supabase nuevo tarda en aprovisionarse | Bloquea todo | La página del catálogo se construye y compila sin datos; el seed es un paso aparte |
| `wrangler login` no se completa | Sin CDN, sin imágenes | `catalogAsset()` degrada a estado vacío explícito, no a 404s |
| El arte plano de los ~25 no empareja bien con su mockup | CTA (c) carga el diseño equivocado | Umbral alto de similitud; sin pareja, sin CTA (c). La unión se valida a ojo antes de sembrar |
| El subidón de 292 objetos a R2 es lento | Tarda | Por lotes, con reintento; el script es idempotente |
| Subir `strict: true` rompe el build | Deploy bloqueado | Los tipos (D7) se completan antes; `npm run build` se verifica antes de commitear |
| El grupo de Telegram aporta más material con el tiempo | El catálogo crece | La ingesta es incremental e idempotente por MD5: re-ejecutarla solo añade lo nuevo |
