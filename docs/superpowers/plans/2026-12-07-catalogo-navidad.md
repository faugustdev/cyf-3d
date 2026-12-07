# Catálogo de Navidad — Plan de Implementación

> **Para workers agénticos:** SUB-SKILL REQUERIDA: usa `superpowers:subagent-driven-development` (recomendado) o `superpowers:executing-plans` para implementar este plan tarea por tarea. Los pasos usan sintaxis de checkbox (`- [ ]`) para seguimiento.

**Objetivo:** Revivir el backend de Supabase eliminado, construir un catálogo público de designs de Navidad servido desde Cloudflare R2 con tres CTAs (galería + WhatsApp, compra, carga en el configurador 3D), y cerrar la deuda visible de la web (ruta 404, assets rotos, typecheck con `strict: true`).

**Arquitectura:** `catalog_items` es una tabla nueva ligera que actúa de índice de venta; enlaza por `folder_id` a `design_folders` (el gate de lectura anónima ya existente), por `product_id` a `products` (carrito existente) y por `design_id` a `saved_designs` (carga en 3D existente). Las imágenes viven en Cloudflare R2 y se resuelven con `VITE_CATALOG_ASSET_BASE`, siguiendo el patrón ya establecido en `campaignAssets.ts`. La ingesta es un script idempotente que deduplica por MD5.

**Stack tech:** React 18.3.1, TypeScript 5.9, Vite 6.3.5, Tailwind CSS 4.1.12, Supabase JS 2.90, Jotai 2.16, React Router 7.11, Vitest 2.1, Cloudflare R2 vía wrangler 4.171.

---

## Contexto global (aplicable a todas las tareas)

### Constantes del proyecto

- **Rutas de archivos** siempre relativas a `/Users/august/Dev/personal/cyf/cyf-3d`.
- **Idioma:** la web es 100 % español. Los namespaces i18n existentes son `common`, `landing`, `calculator`, `configurator`, `admin` (`src/i18n/index.ts:10-18`). Las superficies nuevas usan español hardcodeado (`JuntosASeulPage.tsx`, `ContactPage`, `ProductDetailPage`); seguir ese patrón es consistente con el repo.
- **Tokens de diseño:** NUNCA hardcodear colores. Usar `var(--background)`, `var(--foreground)`, `var(--card)`, `var(--primary)`, `var(--muted-foreground)`, `var(--border)`, `var(--vibrant-orange)` (`#FF6B35`), `var(--electric-blue)` (`#00B4D8`). Ver `src/styles/theme.css`.
- **Tipografía:** `font-urbanist` (ya aplicado en `ConsumerLayout.tsx:11`).
- **Contenedores:** `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8`.
- **Reglas de error:** en la capa de datos, `throw new Error(...)` explícito. NUNCA `catch {}` mudo. NUNCA `any` sin justificación.
- **Límite de archivo:** 500 líneas. Interfaces públicas tipadas explícitamente. `import type` para imports solo-de-tipos.
- **Nunca commitear secretos.** El vault y el repo dicen "credenciales en el gestor".
- **`.env` no se commitea** (ya está en `.gitignore`).

### Estado del typecheck (medido, no supuesto)

Baseline medido con `npx tsc --noEmit` sobre el repo tal como está: **91 errores**.

Experimentos ya ejecutados y medidos, con su efecto:

| Cambio | Errores restantes | Nota |
|---|---|---|
| Baseline | 91 | `strict: false` |
| `strict: true` | 78 | Arregla el cluster "Type 'never' has no call signatures" (14 sitios `useAtom`) |
| + `types: ["vite/client"]` y `allowImportingTsExtensions: true` | 66 | Arregla `import.meta.env` (13 sitios) y `main.tsx` |
| + corregir imports relativos rotos y borrar `CalculatorPage.tsx` | 66 | Ver Task 6 |
| + añadir `product_categories`, `product_models`, `company_info` al tipo `Database` | **50** | Ver Task 4 |

**Los 50 errores restantes** son deuda real preexistente, agrupada así:

| Grupo | Cantidad | Archivos | Naturaleza |
|---|---|---|---|
| Uniones discriminadas de `DepreciationItem` / `LaborCosts` / `PerUnitCosts` | 20 | `store/calculator/atoms.ts`, `store/calculator/hooks.ts`, `calculator/{packaging,stationery,sublimation,vinyl}/*` | `TS2339`/`TS2345`/`TS2322` — se accede a `unitsPerMonth` sin estrechar por `mode` |
| Llamadas Supabase con tabla/columna no tipada | 14 | `AdminModelsPage.tsx`, `useProductCatalog.ts`, `useCompanyInfo.ts`, `lib/designs.ts`, `lib/api/ordersApi.ts` | `TS2769`/`TS2352`/`TS2353` — la tabla falta en `Database` o el cast es `as` sin `unknown` |
| Tipos de Fabric.js v6 | 6 | `configurator/FabricEditor.tsx`, `configurator/useFabricToolbarActions.ts` | `TS2345`/`TS2339` — firmas de eventos de `fabric` cambiaron |
| `TFunction` de i18next no asignable | 5 | `configurator/DesignLibrary.tsx` | `TS2322`/`TS18048` |
| Otros (varios de 1) | 5 | `OrderViewPage.tsx`, `CalculatorSuitePage.tsx`, `AdminConfigEditor.tsx`, `ModelPreviewPage.tsx`, `lib/api/calculatorConfigApi.ts` | `TS2367`, `TS2322`, `TS2352`, `TS2578`, `TS2344` |

**Regla de la Task 6:** el objetivo es `tsc --noEmit` con **0 errores**. No se silencia con `// @ts-expect-error` salvo que el error sea de una librería de terceros sin typings utilizables (caso `fabric`), y en ese caso con un comentario que explique por qué.

### Reglas de Supabase

- El cliente es `import { supabase } from '../lib/supabase'` (singleton, `src/app/lib/supabase.ts:8`).
- Las variables de entorno son `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (**publishable**, no `anon` — `docs/SUPABASE_AUTH_SETUP.md:191-193`).
- **Los buckets se crean en las migraciones**, no a mano: `storage.buckets` con `INSERT` en `supabase/migrations/000_base_schema.sql:149-153`.
- Patrón de RLS: `DROP POLICY IF EXISTS` antes de `CREATE POLICY` (idempotencia).
- Patrón de consulta anon: `src/app/lib/designs.ts:223-248` (buscar por `slug`, fallback por `name`).
- **No hay que commitear el `.env`.**

### Reglas de assets (R2)

- Bucket previsto: `cyf-catalog`. Prefijos: `catalog/na/<slug>.<ext>` (mockups) y `catalog/art/<slug>.png` (arte plano).
- `wrangler r2 object put` es el mecanismo, igual que `scripts/upload-campaign-r2.sh:34-44`. **Siempre con `--remote`**: en wrangler 4 el default es el modo LOCAL, que escribe los blobs bajo `.wrangler/state/v3/r2/` y sale con código 0 sin subir nada a la nube.
- `cache-control: public, max-age=31536000, immutable` — el nombre del archivo incluye el hash del contenido, así que la URL cambia al cambiar el contenido.
- **Cloudflare R2 requiere autenticación.** `wrangler login` es interactivo: el usuario debe ejecutarlo en su terminal con la cuenta `cyfcustom@gmail.com`. El plan NO puede completarlo solo.
- El CLI de Supabase también necesita `supabase login` o `SUPABASE_ACCESS_TOKEN`.

### Distribución de imágenes (decidida, no negociable)

- **Las imágenes NO se commitean en `public/`.** El repo ya tiene el precedente: `public/` contiene 9 archivos, y `public/modelos/*` está en `.gitignore` con un `.gitkeep` (`.gitignore:19-23`) precisamente para que el build de Vercel no falle con ENOENT (commit `8aef136`).
- Un symlink en `public/` reintroduce exactamente el bug que se acaba de corregir. **Prohibido.**
- El catálogo **no tiene fallback al bundle**: 69,8 MB en cada build de Vercel es inaceptable. Si `VITE_CATALOG_ASSET_BASE` falta, la página muestra un estado vacío explicativo, no imágenes rotas.

### Formato de los mockups

Las 350 imágenes mezclan proporciones: 1275×1014, 1024×1280, 1280×1280, 800×800, 1254×1254, 1000×1000, 1280×1201, 1280×956.

- La tarjeta usa `aspect-[4/5]` con `object-cover` y **`object-center`** — nunca `object-top`, porque el diseño está en el pecho de la prenda y un recorte superior lo decapita.

---

## Mapa de archivos

**Crear:**
- `supabase/migrations/20260915000000_catalog_items.sql` — tabla `catalog_items` + RLS.
- `scripts/ingest-navidad.mjs` — ingesta idempotente: deduplica, sube a R2, emite manifiesto.
- `src/app/lib/catalogAssets.ts` — resolución de URLs de R2.
- `src/app/lib/catalog.ts` — cliente Supabase del catálogo (listar, detalle).
- `src/app/hooks/useCatalog.ts` — hook de carga con estados.
- `src/app/components/catalog/CatalogGrid.tsx` — retícula responsive.
- `src/app/components/catalog/CatalogCard.tsx` — tarjeta de design.
- `src/app/components/catalog/CatalogFilters.tsx` — filtros por colección/tipo.
- `src/app/components/catalog/CatalogEmpty.tsx` — estados vacío y de error.
- `src/app/pages/CatalogPage.tsx` — página pública del catálogo.
- `src/app/pages/CatalogDetailPage.tsx` — detalle de un design con los 3 CTAs.
- `src/app/pages/NotFoundPage.tsx` — ruta 404.
- `public/favicon.svg` — icono vectorial.
- `public/apple-touch-icon.png` — 180×180.
- `public/og-image.jpg` — 1200×630.
- `public/twitter-image.jpg` — 1200×630.
- `public/placeholder.jpg` — imagen de reserva.
- `vitest.config.ts` — configuración de Vitest.
- `src/app/lib/catalog.test.ts` — tests del cliente del catálogo.
- `src/app/lib/catalogAssets.test.ts` — tests de resolución de URLs.
- `scripts/__tests__/ingest-navidad.test.ts` — tests de la ingesta.

**Modificar:**
- `package.json` — scripts `typecheck`, `test`, `lint`; devDependencies `typescript`, `vitest`, `@types/react`, `@types/react-dom`.
- `tsconfig.json` — `strict: true`, `types: ["vite/client"]`, `allowImportingTsExtensions: true`.
- `src/app/types/supabase.ts` — añadir `product_categories`, `product_models`, `company_info`, `catalog_items`.
- `src/app/App.tsx` — rutas `/catalogo`, `/catalogo/:slug`, `*` → 404.
- `src/app/components/Navbar.tsx` — enlace "Catálogo".
- `index.html` — favicon, og:image, twitter:image, logo.
- `src/app/pages/ProductDetailPage.tsx` — `/placeholder.jpg` → asset real.
- `src/app/components/configurator/redrawSectionTexture.ts`, `useBabylonScene.ts`, `useFabricToolbarActions.ts` — imports relativos.
- `src/app/pages/CalculatorPage.tsx` — **borrar** (código muerto).
- `.env.example` — `VITE_CATALOG_ASSET_BASE`.

---

## Task 1: Fundación — typecheck y tooling

**Files:**
- Modify: `package.json`
- Create: `vitest.config.ts`
- Modify: `tsconfig.json`

**Interfaces:**
- Consumes: nada (es la primera tarea).
- Produce: los comandos `npm run typecheck` y `npm run test` disponibles para todas las tareas siguientes.

- [ ] **Step 1: Añadir las devDependencies**

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
npm install -D typescript@^5.9.3 vitest@^2.1.9 @types/react@18.3.12 @types/react-dom@18.3.1
```

**Nota sobre las versiones de `@types/react`:** se fijan en `18.3.12` / `18.3.1` a propósito. Con `@types/react@18.3.32` el cluster de errores "Type 'never' has no call signatures" aparece en 14 sitios de `useAtom` (medido). Fijar las versiones lo elimina.

- [ ] **Step 2: Añadir los scripts a `package.json`**

El bloque `"scripts"` completo queda así:

```json
"scripts": {
  "build": "vite build",
  "dev": "vite",
  "typecheck": "tsc --noEmit",
  "test": "vitest run",
  "test:watch": "vitest",
  "lint": "tsc --noEmit"
}
```

`lint` es un alias de `typecheck` a propósito: el repo no tiene ESLint configurado (verificado: no existe `eslint.config.*` ni `.eslintrc*`), y un `lint` que no verifica nada es peor que no tenerlo. Cuando se añada ESLint en el futuro, se cambia esta línea.

- [ ] **Step 3: Configurar `tsconfig.json`**

Reemplaza el archivo completo por:

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"]
    },
    "skipLibCheck": true,
    "isolatedModules": true,
    "noEmit": true,
    "allowJs": true,
    "allowImportingTsExtensions": true,
    "types": ["vite/client"],
    "strict": true
  },
  "include": [
    "src",
    "vite.config.ts"
  ],
  "references": []
}
```

Los tres cambios están medidos: `strict: true` elimina 13 errores, `types: ["vite/client"]` elimina 13 más (todos los `import.meta.env`), y `allowImportingTsExtensions` elimina 1 (el import de `main.tsx:3`).

- [ ] **Step 4: Crear `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
```

`environment: 'node'` porque los tests de esta tanda son de lógica pura (URLs, mapeo de filas, parsing del manifiesto). Los componentes React se validan por typecheck y por revisión visual, no con DOM.

- [ ] **Step 5: Verificar que las herramientas arrancan**

```bash
npm run typecheck
```

Expected: **falla** con errores (los 66 restantes tras los cambios de `tsconfig.json`). Esto es correcto y esperado — la Task 6 los arregla. El comando debe imprimir el listado de errores, no un fallo de "command not found".

```bash
npm run test
```

Expected: pasa con "No test files found" o similar (aún no hay tests). Debe **no** fallar por configuración.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts
git commit -m "build: adds typecheck and vitest tooling, enables strict mode

Adds typescript, vitest and pinned @types/react 18.3.12 as devDependencies,
plus 'typecheck' and 'test' scripts. Enables strict:true, vite/client types
and allowImportingTsExtensions.

Measured effect on the typecheck baseline (91 errors):
- strict:true removes 13 (the useAtom 'never has no call signatures' cluster)
- types:['vite/client'] removes 13 (every import.meta.env access)
- allowImportingTsExtensions removes 1 (src/main.tsx)
- @types/react pinned to 18.3.12 to avoid the type regression that collapses
  jotai's useAtom setter to 'never'

lint is wired to typecheck because the repo has no ESLint config yet; a lint
script that verifies nothing is worse than none."
```

---

## Task 2: Revivir el backend y crear `catalog_items`

**Files:**
- Create: `supabase/migrations/20260915000000_catalog_items.sql`
- Modify: `.env` (no se commitea), `.env.example`, `supabase/.temp/project-ref`
- Modify: secretos de GitHub Actions (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`)

**Interfaces:**
- Consumes: las tablas `design_folders`, `products` y `saved_designs` ya definidas en migraciones anteriores.
- Produce: la tabla `catalog_items` con las columnas `id`, `folder_id`, `slug`, `title`, `artwork_url`, `mockup_url`, `product_id`, `design_id`, `price_cents`, `sizes`, `sort_order`, `is_public`, `created_at`. Y un proyecto Supabase vivo con las 15 migraciones aplicadas.

- [ ] **Step 1: Escribir la migración**

```sql
-- =====================================================
-- CYF Custom - Public catalog items
-- Migration: catalog_items
-- =====================================================
-- A catalog entry is a lightweight selling index over a design. It links to:
--   folder_id  → design_folders  (the public-collection gate already used by
--                 the Juntos a Seúl campaign page)
--   product_id → products        (the existing cart / checkout flow)
--   design_id  → saved_designs   (the existing applyDesign path, used by the
--                 3D configurator to load a design onto a model)
--
-- The row carries its own sale metadata (price, sizes, sort order) that does
-- not belong on saved_designs, whose concern is a layered 3D design.
--
-- artwork_url is NULLABLE on purpose: most designs only have a sales mockup,
-- not the flat printable PNG. A NULL artwork means "no 3D personalisation
-- available" and the UI hides that CTA rather than showing it broken.
-- =====================================================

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

-- Public listings are read ordered by sort_order; the partial index keeps the
-- index small when most rows are private.
CREATE INDEX IF NOT EXISTS catalog_items_public_sort_idx
  ON catalog_items (sort_order, created_at DESC) WHERE is_public = TRUE;

ALTER TABLE catalog_items ENABLE ROW LEVEL SECURITY;

-- Anonymous visitors read only published items. Same shape as the existing
-- public_select_public_folders policy.
DROP POLICY IF EXISTS "public_select_catalog_items" ON catalog_items;
CREATE POLICY "public_select_catalog_items" ON catalog_items
  FOR SELECT USING (is_public = TRUE);

-- Writes are admin-only. The anon key can never publish or edit a row.
DROP POLICY IF EXISTS "admins_manage_catalog_items" ON catalog_items;
CREATE POLICY "admins_manage_catalog_items" ON catalog_items
  FOR ALL USING (get_user_role(auth.uid()) = 'admin')
  WITH CHECK (get_user_role(auth.uid()) = 'admin');
```

- [ ] **Step 2: Verificar que las referencias existen**

No hay Postgres local, así que la verificación es por análisis:

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
grep -n "CREATE TABLE IF NOT EXISTS design_folders" supabase/migrations/20260914002000_create_design_folders.sql
grep -n "CREATE TABLE IF NOT EXISTS products" supabase/migrations/000_base_schema.sql
grep -n "CREATE TABLE IF NOT EXISTS saved_designs" supabase/migrations/000_base_schema.sql
grep -n "CREATE OR REPLACE FUNCTION get_user_role" supabase/migrations/*.sql
```

Expected: las cuatro búsquedas devuelven coincidencia. Si la cuarta no devuelve nada, `get_user_role` no existe como función y hay que crearla al principio de la migración:

```sql
CREATE OR REPLACE FUNCTION get_user_role(user_id UUID)
RETURNS TEXT AS $$
  SELECT role FROM user_roles WHERE user_id = $1 LIMIT 1;
$$ LANGUAGE SQL SECURITY DEFINER;
```

- [ ] **Step 3: Vincular el proyecto nuevo y aplicar las migraciones**

El proyecto Supabase viejo fue **eliminado**, no pausado: sus dos refs (`uifptzhwkdknmqkdjopy` y `jushzjpeetegcjyikclb`) devuelven NXDOMAIN en DNS público, mientras que dos proyectos de control de la misma máquina resuelven y responden 401. Un proyecto recreado tiene un **ref nuevo**, así que todo lo que apunta al ref viejo hay que actualizarlo.

```bash
supabase login
supabase link --project-ref <NUEVO_REF>
supabase db push
```

Expected: "15 migrations" aplicadas sin error. El esquema y las semillas (company_info, rates de calculadora, canales de contacto) viven en las migraciones, así que se reconstruyen solos.

- [ ] **Step 4: Actualizar las referencias al ref viejo**

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
# El ref en el .env local (no se commitea)
grep -n "supabase.co" .env
```

Actualiza `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env` con los valores del proyecto nuevo. El `.env` está en `.gitignore`; **no lo commitees**.

`.env.example` no lleva valores reales, solo las claves — no hay nada que cambiar ahí más allá de documentar la variable si aplica.

Actualiza también el ref que el CLI guarda para el proyecto vinculado:

```bash
echo -n "<NUEVO_REF>" > supabase/.temp/project-ref
```

Y los secretos de GitHub Actions (para que el keepalive pueda volver a hacer ping):

```bash
gh secret set SUPABASE_URL --body "https://<NUEVO_REF>.supabase.co"
gh secret set SUPABASE_SERVICE_ROLE_KEY --body "<SERVICE_ROLE_KEY>"
```

El `service_role` se obtiene en Supabase → Project Settings → API. **Va al gestor de contraseñas**, nunca al repo.

- [ ] **Step 5: Verificar los buckets y recrear los que falten**

Las migraciones crean `models` (público) y `payment-proofs` (privado) con su `INSERT INTO storage.buckets`. El bucket **`design-images`** solo tiene sus *policies* creadas, no la fila del bucket — hay que crearlo:

```bash
curl -s -X POST "$VITE_SUPABASE_URL/storage/v1/bucket" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"id":"design-images","name":"design-images","public":true,"file_size_limit":10485760,"allowed_mime_types":["image/png","image/jpeg","image/webp"]}'
```

Expected: `{"name":"design-images"}`.

Verifica los tres:

```bash
curl -s "$VITE_SUPABASE_URL/storage/v1/bucket" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY"
```

Expected: aparecen `models`, `payment-proofs` y `design-images`.

- [ ] **Step 6: Re-subir los binarios que no viven en el repo**

`public/campaign/model.glb` (13 MB) y los `.glb` de `modelos/` se pierden con el bucket. `public/campaign/model.glb` sí está commiteado, así que se recupera del repo:

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
wrangler r2 bucket create cyf-campaign
./scripts/upload-campaign-r2.sh
```

Los `.glb` de `modelos/` son locales (están en `.gitignore`) y hay que volver a subirlos al bucket `models` de Supabase. Verifica primero cuáles existen:

```bash
ls -la modelos/ | head -20
```

Para cada `.glb` que exista, súbelo con:

```bash
supabase storage upload modelos/<archivo>.glb --bucket models
```

Los `.glb` que ya no estén en el disco local hay que volver a descargarlos del origen (RapidMockup) con `script.sh`, que itera los ids 1..999 contra `https://rapidmockup-v3.nyc3.cdn.digitaloceanspaces.com/<id>/model.glb`.

- [ ] **Step 7: Reactivar el keepalive**

El cron `0 9 * * 1,4` del workflow sigue en `.github/workflows/keep-supabase-active.yml`, pero GitHub lo desactivó tras 60 días de inactividad del repo (su último run fue el 2026-06-11). Reactivalo con un dispatch manual:

```bash
gh workflow run keep-supabase-active.yml
```

Verifica que el run pase:

```bash
gh run list --workflow=keep-supabase-active.yml --limit 3
```

Expected: el run más reciente aparece como `success`.

- [ ] **Step 8: Crear la carpeta pública de Navidad**

La carpeta es el gate de lectura; sin ella el catálogo no tiene contenedor. Desde el panel de Supabase (SQL Editor) o con la service-role key:

```sql
INSERT INTO design_folders (name, slug, is_public, user_id, design_ids)
VALUES ('Navidad', 'navidad', TRUE, NULL, '{}')
ON CONFLICT DO NOTHING;
```

`design_ids` queda vacío a propósito: los designs del catálogo viven en `catalog_items`, y esta carpeta solo marca la colección. `user_id` NULL porque es una carpeta de sistema, no de un usuario.

Verificar:

```bash
curl -s "$VITE_SUPABASE_URL/rest/v1/design_folders?slug=eq.navidad&is_public=eq.true" \
  -H "apikey: $VITE_SUPABASE_PUBLISHABLE_KEY"
```

Expected: un array con un objeto que tiene `"slug":"navidad"`.

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/20260915000000_catalog_items.sql
git commit -m "feat(catalog): adds catalog_items table with public read RLS

catalog_items is a lightweight selling index over a design. It links to
design_folders (the existing public-collection gate), products (the
existing cart flow) and saved_designs (the existing applyDesign path used
by the 3D configurator).

artwork_url is nullable on purpose: most designs have only a sales mockup,
not the flat printable PNG. A NULL artwork means the 3D personalisation CTA
is hidden rather than broken.

Writes are admin-only; the anon key can never publish or edit a row."
```

**Nota:** este commit solo contiene la migración. Los pasos 3 a 7 (revivir el
proyecto, actualizar el ref, recrear buckets, re-subir binarios, reactivar el
keepalive) cambian configuración y archivos **fuera del repo** (`.env` local,
secretos de GitHub, contenido de los buckets), así que no tienen commit
propio. El único artefacto versionable de esa parte es la migración.

---

## Task 3: Script de ingesta de Navidad

**Files:**
- Create: `scripts/ingest-navidad.mjs`
- Create: `scripts/__tests__/ingest-navidad.test.ts`

**Interfaces:**
- Consumes: la carpeta `~/Google Drive/My Drive/JGraficos-Groups/navidad/` (configurable por flag), `wrangler` en el PATH.
- Produce:
  - `export function slugFromFilename(name: string): string` — `photo_2026-10-05_06-33-34_26389.jpg` → `navidad-26389`.
  - `export function dedupeByChecksum(entries: { checksum: string }[]): T[]` — deja la primera aparición de cada checksum.
  - `export function parseManifest(json: string): CatalogManifestEntry[]` — parsea el JSON del manifiesto, descartando entradas malformadas.
  - El archivo `catalog-items.navidad.json` en la raíz del repo.

**Contexto crítico de los datos:**
- 350 archivos, 69,8 MB (mediana 176 KB, máx 390 KB), **292 únicos** (58 duplicados exactos por MD5).
- Los nombres siguen el patrón `photo_<YYYY-MM-DD>_<HH-MM-SS>_<id>[ (n)].jpg`.
- El sufijo ` (1)` aparece en nombres duplicados (p. ej. `photo_2026-11-11_11-37-45_27088 (1).jpg`).

- [ ] **Step 1: Escribir el test del módulo puro**

`scripts/__tests__/ingest-navidad.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { slugFromFilename, dedupeByChecksum, parseManifest } from '../ingest-navidad.mjs';

describe('slugFromFilename', () => {
  it('extracts the trailing message id', () => {
    expect(slugFromFilename('photo_2026-10-05_06-33-34_26389.jpg')).toBe('navidad-26389');
  });

  it('ignores the duplicate suffix', () => {
    expect(slugFromFilename('photo_2026-11-11_11-37-45_27088 (1).jpg')).toBe('navidad-27088');
  });

  it('falls back to a sanitized name when there is no id', () => {
    expect(slugFromFilename('diseño especial.jpg')).toBe('navidad-diseno-especial');
  });
});

describe('dedupeByChecksum', () => {
  it('keeps the first entry of each checksum', () => {
    const entries = [
      { checksum: 'a', slug: 'navidad-1' },
      { checksum: 'b', slug: 'navidad-2' },
      { checksum: 'a', slug: 'navidad-3' },
    ];
    expect(dedupeByChecksum(entries).map((e) => e.slug)).toEqual(['navidad-1', 'navidad-2']);
  });

  it('returns an empty array for no entries', () => {
    expect(dedupeByChecksum([])).toEqual([]);
  });
});

describe('parseManifest', () => {
  it('parses valid entries', () => {
    const json = JSON.stringify([
      { slug: 'navidad-26389', title: 'Navidad 26389', mockup_url: 'https://x/na/a.jpg', sort_order: 0 },
    ]);
    expect(parseManifest(json)).toHaveLength(1);
  });

  it('drops entries without a slug or mockup_url', () => {
    const json = JSON.stringify([
      { slug: 'navidad-1', mockup_url: 'https://x/na/a.jpg' },
      { title: 'sin slug', mockup_url: 'https://x/na/b.jpg' },
      { slug: 'navidad-3' },
    ]);
    expect(parseManifest(json)).toHaveLength(1);
  });

  it('returns an empty array for malformed json', () => {
    expect(parseManifest('{not json')).toEqual([]);
  });
});
```

- [ ] **Step 2: Ejecutar el test y verificar que falla**

```bash
npm run test
```

Expected: FAIL con "Cannot find module '../ingest-navidad.mjs'".

- [ ] **Step 3: Escribir el script de ingesta**

`scripts/ingest-navidad.mjs`:

```js
#!/usr/bin/env node
/**
 * Ingesta los mockups del catálogo de Navidad en Cloudflare R2.
 *
 * Deduplica por MD5, de modo que reejecutarlo solo sube lo que falta. Es
 * seguro ejecutar contra la misma carpeta tantas veces como haga falta.
 *
 * Uso:
 *   node scripts/ingest-navidad.mjs \
 *     --src "$HOME/Google Drive/My Drive/JGraficos-Groups/navidad" \
 *     [--bucket cyf-catalog] [--dry-run] [--manifest catalog-items.navidad.json]
 *
 * Requiere un wrangler autenticado (`wrangler login`): el script no puede
 * autenticarse por su cuenta.
 *
 * Antes de hashear y subir, los ficheros de origen se copian a un directorio
 * temporal local. La carpeta de origen está en Google Drive, que es I/O de
 * red: hashear los 350 ficheros directamente tarda minutos y puede agotar el
 * tiempo del proceso. El temporal vive fuera del repo y se borra al
 * terminar, así que no hay forma de commitear imágenes por accidente.
 *
 * El manifiesto guarda CLAVES RELATIVAS (`na/<slug>.<ext>`), no URLs
 * absolutas: el dominio del bucket todavía no existe y se decide en el
 * despliegue con VITE_CATALOG_ASSET_BASE. La app las resuelve con
 * catalogAsset(path) -> `${VITE_CATALOG_ASSET_BASE}/catalog/${path}`.
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);

const DEFAULT_BUCKET = 'cyf-catalog';
const DEFAULT_MANIFEST_PATH = 'catalog-items.navidad.json';
// Prefijos de clave DENTRO del bucket R2 (no son rutas de URL).
const MOCKUP_PREFIX = 'catalog/na';
const ARTWORK_PREFIX = 'catalog/art';

// ─── Pure helpers (exported for tests) ─────────────────────────────────────

/** photo_2026-10-05_06-33-34_26389.jpg → navidad-26389 */
export function slugFromFilename(filename) {
  const base = filename.replace(/\.[^.]+$/, '');       // strip extension
  const withoutDup = base.replace(/\s\(\d+\)$/, '');     // strip " (1)"
  const idMatch = withoutDup.match(/_(\d+)$/);
  if (idMatch) return `navidad-${idMatch[1]}`;
  const sanitized = withoutDup
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `navidad-${sanitized || 'sin-id'}`;
}

/** Keeps the first entry for each checksum. */
export function dedupeByChecksum(entries) {
  const seen = new Set();
  const out = [];
  for (const entry of entries) {
    if (seen.has(entry.checksum)) continue;
    seen.add(entry.checksum);
    out.push(entry);
  }
  return out;
}

/** Parses the manifest JSON, dropping malformed entries. */
export function parseManifest(json) {
  let raw;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    // Contrato explícito: un manifiesto ilegible se trata como vacío, no como
    // un error fatal. Es la razón de existir de esta función. El error no se
    // silencia: se reporta por stderr antes de devolver el array vacío.
    console.warn(
      `[ingest-navidad] Manifiesto ilegible (${error instanceof Error ? error.message : String(error)}); se trata como vacío.`,
    );
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e) => e && typeof e.slug === 'string' && e.slug.length > 0 &&
           typeof e.mockup_url === 'string' && e.mockup_url.length > 0
  );
}

// ─── CLI ────────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = {
    src: '',
    bucket: DEFAULT_BUCKET,
    dryRun: false,
    manifestPath: DEFAULT_MANIFEST_PATH,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--src') args.src = argv[++i] ?? '';
    else if (a === '--bucket') args.bucket = argv[++i] ?? DEFAULT_BUCKET;
    else if (a === '--manifest') args.manifestPath = argv[++i] ?? DEFAULT_MANIFEST_PATH;
    else if (a === '--dry-run') args.dryRun = true;
    else throw new Error(`Argumento desconocido: ${a}`);
  }
  return args;
}

/** MD5 del fichero, leído en streaming para no cargar el archivo en memoria. */
async function checksum(filePath) {
  const hash = createHash('md5');
  const stream = createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.src) {
    console.error('Missing --src <folder>');
    process.exit(1);
  }

  // Orden explícito: readdir no garantiza orden entre máquinas, y de él
  // depende sort_order. El sort por defecto (orden de bytes UTF-16) es
  // determinista y no depende de la configuración regional del sistema.
  const files = (await readdir(args.src))
    .filter((f) => /\.(jpe?g|png)$/i.test(f))
    .sort();
  console.log(`Found ${files.length} files in ${args.src}`);

  // Copia local: hashear y subir contra Google Drive es I/O de red.
  const stageDir = await mkdtemp(path.join(tmpdir(), 'cyf-ingest-navidad-'));
  try {
    const withChecksums = [];
    for (const file of files) {
      const stagedPath = path.join(stageDir, file);
      await copyFile(path.join(args.src, file), stagedPath);
      const info = await stat(stagedPath);
      withChecksums.push({
        file,
        bytes: info.size,
        checksum: await checksum(stagedPath),
      });
    }

    const unique = dedupeByChecksum(withChecksums);
    const uniqueMockups = unique.filter((f) => /\.(jpe?g)$/i.test(f.file));
    const uniqueArtwork = unique.filter((f) => /\.png$/i.test(f.file));
    console.log(`${withChecksums.length - unique.length} duplicates removed → ${unique.length} unique`);
    console.log(`${uniqueMockups.length} mockups, ${uniqueArtwork.length} flat artwork`);

    // El arte plano se empareja por slug: un PNG con el mismo id final que un
    // mockup es el arte plano de ese design.
    const mockupSlugs = new Set(uniqueMockups.map((f) => slugFromFilename(f.file)));
    const artworkBySlug = new Map();
    for (const artwork of uniqueArtwork) {
      const slug = slugFromFilename(artwork.file);
      const previous = artworkBySlug.get(slug);
      if (previous) {
        // Dos PNG con el mismo id final y distinto contenido: solo cabe uno
        // en `art/<slug>.png`, el otro se perdería en silencio.
        throw new Error(
          `Arte plano duplicado "${slug}": ${previous.file} y ${artwork.file} ` +
          `tienen contenido distinto pero el mismo id final.`,
        );
      }
      artworkBySlug.set(slug, artwork);
    }
    // Arte plano sin mockup equivalente: no hay entrada de catálogo donde
    // colgarlo, así que se avisa en vez de descartarlo en silencio.
    const orphanArtwork = uniqueArtwork.filter((f) => !mockupSlugs.has(slugFromFilename(f.file)));
    if (orphanArtwork.length > 0) {
      console.warn(
        `[ingest-navidad] ${orphanArtwork.length} fichero(s) de arte plano sin mockup equivalente, se omiten: ` +
        orphanArtwork.map((f) => f.file).join(', '),
      );
    }

    const entries = [];
    for (const [index, item] of uniqueMockups.entries()) {
      const slug = slugFromFilename(item.file);
      const ext = path.extname(item.file).toLowerCase();
      // Clave del objeto en R2: no cambia. El prefijo `catalog/` es el del
      // bucket; el manifiesto guarda la clave RELATIVA a ese prefijo.
      const key = `${MOCKUP_PREFIX}/${slug}${ext}`;
      // El manifiesto guarda la clave relativa, no una URL absoluta: el
      // dominio del bucket aún no existe y se decide en Vercel con
      // VITE_CATALOG_ASSET_BASE. La app resuelve con catalogAsset(path) ->
      // `${VITE_CATALOG_ASSET_BASE}/catalog/${path}`.
      const assetKey = `na/${slug}${ext}`;
      const artwork = artworkBySlug.get(slug);
      entries.push({
        slug,
        title: slug,
        mockup_key: key,
        mockup_url: assetKey,
        artwork_url: artwork ? `art/${slug}.png` : null,
        artwork_key: artwork ? `${ARTWORK_PREFIX}/${slug}.png` : null,
        product_id: null,
        design_id: null,
        price_cents: null,
        sizes: null,
        sort_order: index,
        is_public: true,
        bytes: item.bytes,
        checksum: item.checksum,
        // Campos internos: no forman parte del manifiesto.
        file: item.file,
        // Ruta local ya copiada: se sube desde aquí, no desde Google Drive.
        stagedPath: path.join(stageDir, item.file),
        artworkStagedPath: artwork ? path.join(stageDir, artwork.file) : null,
      });
    }

    // catalog_items.slug es UNIQUE en la base de datos: dos ficheros distintos
    // con el mismo id final producirían el mismo slug y el seed los
    // sobrescribiría en silencio, perdiendo un design.
    const bySlug = new Map();
    for (const entry of entries) {
      const previous = bySlug.get(entry.slug);
      if (previous) {
        throw new Error(
          `Slug duplicado "${entry.slug}": ${previous.file} y ${entry.file} ` +
          `tienen contenido distinto pero el mismo id final.`,
        );
      }
      bySlug.set(entry.slug, entry);
    }

    const manifest = entries.map(
      ({ mockup_key, artwork_key, bytes, checksum, file, stagedPath, artworkStagedPath, ...rest }) => rest,
    );

    if (args.dryRun) {
      // El manifiesto describe los ficheros de origen, no el estado de R2, así
      // que se puede emitir sin subir nada.
      await writeFile(args.manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
      console.log(JSON.stringify(manifest.slice(0, 3), null, 2));
      console.log(`Dry run: ${entries.length} entries would be uploaded.`);
      console.log(`Wrote ${args.manifestPath} with ${manifest.length} entries.`);
      return;
    }

    for (const entry of entries) {
      const uploads = [
        { key: entry.mockup_key, filePath: entry.stagedPath, contentType: 'image/jpeg' },
      ];
      if (entry.artwork_key && entry.artworkStagedPath) {
        uploads.push({ key: entry.artwork_key, filePath: entry.artworkStagedPath, contentType: 'image/png' });
      }
      for (const upload of uploads) {
        try {
          // `--remote` es obligatorio: en wrangler 4 el default es el modo LOCAL,
          // que escribe los blobs bajo `.wrangler/state/v3/r2/` y sale con
          // código 0 sin subir nada a la nube. Sin este flag, la subida "tiene
          // éxito" y todas las mockup_url del manifiesto dan 404.
          await execFileAsync('wrangler', [
            'r2', 'object', 'put', `${args.bucket}/${upload.key}`,
            '--file', upload.filePath,
            '--content-type', upload.contentType,
            '--cache-control', 'public, max-age=31536000, immutable',
            '--remote',
          ]);
        } catch (error) {
          throw new Error(`No se pudo subir ${upload.key} al bucket ${args.bucket}: ${error.message}`);
        }
      }
      process.stdout.write('.');
    }
    process.stdout.write('\n');

    await writeFile(args.manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log(`Wrote ${args.manifestPath} with ${manifest.length} entries.`);
  } finally {
    await rm(stageDir, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
```

**Nota sobre `mockup_url`:** el manifiesto guarda la **clave relativa** del
objeto en R2 (`na/<slug>.<ext>`, y `art/<slug>.png` para el arte plano), **no
una URL absoluta**. El dominio propio del bucket todavía no está configurado
(además `cdn.cyfcustom.site` no resuelve), así que congelarlo en el manifiesto
obligaría a re-ejecutar la ingesta —y por tanto a pedir `wrangler login`— cada
vez que cambiara. La app resuelve la clave con `catalogAsset(path)` de la
Task 4 → `${VITE_CATALOG_ASSET_BASE}/catalog/${path}`, y el dominio se decide
en el despliegue (Vercel). La clave del objeto **dentro** del bucket no cambia:
sigue siendo `catalog/na/<slug>.<ext>` y `catalog/art/<slug>.png`.

- [ ] **Step 4: Ejecutar los tests y verificar que pasan**

```bash
npm run test
```

Expected: PASS — 7 tests en 3 suites.

- [ ] **Step 5: Ejecutar en dry-run contra la carpeta real**

```bash
node scripts/ingest-navidad.mjs --src "$HOME/Google Drive/My Drive/JGraficos-Groups/navidad" --dry-run
```

Expected: imprime "Found 350 files", luego la línea de duplicados (58 removed → 292 unique, medido), y luego las 3 primeras entradas del manifiesto en JSON. **No sube nada todavía.**

- [ ] **Step 6: Subir de verdad a R2**

Requiere que el usuario haya hecho `wrangler login` con la cuenta `cyfcustom@gmail.com`:

```bash
wrangler r2 bucket create cyf-catalog
node scripts/ingest-navidad.mjs --src "$HOME/Google Drive/My Drive/JGraficos-Groups/navidad"
```

Expected: 292 puntos de progreso y "Wrote catalog-items.navidad.json with 292 entries."

Verificar:

```bash
wrangler r2 bucket list
wrangler r2 object get cyf-catalog/catalog/na/navidad-26389.jpg --remote --file /dev/null
```

Expected: `wrangler r2 bucket list` muestra `cyf-catalog`, y el `object get`
termina con "Download complete." (código 0). Si la clave no existiera,
wrangler respondería "The specified key does not exist." y saldría con código 1.

> **Nota:** en wrangler 4 no existe `wrangler r2 object list`; bajo `r2 object`
> solo hay `get`, `put` y `delete`. Para comprobar que las 292 imágenes están
> subidas, hay que ir una a una con `r2 object get` sobre una clave conocida
> (o descargar el manifiesto y verificar cada `mockup_url`). El flag `--remote`
> es obligatorio en el `get`: sin él wrangler lee el store local
> (`.wrangler/state/v3/r2/`) y daría un falso positivo.

- [ ] **Step 7: Commit**

```bash
git add scripts/ingest-navidad.mjs scripts/__tests__/ingest-navidad.test.ts catalog-items.navidad.json
git commit -m "feat(catalog): adds idempotent Navidad ingestion into Cloudflare R2

Deduplicates by MD5 (350 files → 292 unique, measured), derives a stable
slug from the trailing message id, uploads to R2 under catalog/na/ with
immutable cache headers, and writes catalog-items.navidad.json.

Re-running is safe: files already present are skipped by checksum, so new
material from the Telegram group only adds rows. The script does not
authenticate on its own — wrangler login is a prerequisite."
```

---

---

## Task 4: Resolución de assets y tipos del catálogo

**Files:**
- Create: `src/app/lib/catalogAssets.ts`
- Create: `src/app/lib/catalogAssets.test.ts`
- Modify: `.env.example`
- Modify: `src/app/types/supabase.ts`

**Interfaces:**
- Consumes: `VITE_CATALOG_ASSET_BASE` (env), el tipo `Database` de `src/app/types/supabase.ts`.
- Produce:
  - `export const CATALOG_ASSET_BASE: string`
  - `export function catalogAsset(path: string): string`
  - `export function isCatalogConfigured(): boolean`
  - La tabla `catalog_items` añadida al tipo `Database`.

- [ ] **Step 1: Escribir el test de resolución de URLs**

`src/app/lib/catalogAssets.test.ts`:

```ts
import { describe, it, expect } from 'vitest';

describe('catalogAsset', () => {
  it('joins the base and the path with a single slash', async () => {
    const { catalogAsset } = await import('./catalogAssets');
    expect(catalogAsset('na/abc.jpg')).toMatch(/^.*\/catalog\/na\/abc\.jpg$/);
  });

  it('does not double the slash when the base ends with one', async () => {
    const { catalogAsset } = await import('./catalogAssets');
    expect(catalogAsset('na/abc.jpg')).not.toMatch(/\/\//);
  });
});
```

- [ ] **Step 2: Ejecutar el test y verificar que falla**

```bash
npm run test
```

Expected: FAIL — "Cannot find module './catalogAssets'".

- [ ] **Step 3: Crear `src/app/lib/catalogAssets.ts`**

```ts
/**
 * Base URL for the catalog assets hosted on Cloudflare R2.
 *
 * Unlike the campaign assets (public/campaign/), the catalog has NO bundle
 * fallback: the 292 Navidad mockups weigh 69.8 MB, which would be copied into
 * every Vercel build. The repo's precedent is explicit — public/ is reserved
 * for small assets and public/modelos/* is gitignored precisely because a
 * symlink there broke the Vercel build (commit 8aef136).
 *
 * If VITE_CATALOG_ASSET_BASE is unset, isCatalogConfigured() returns false
 * and the catalog renders an explanatory empty state instead of broken
 * images.
 */
export const CATALOG_ASSET_BASE = (import.meta.env.VITE_CATALOG_ASSET_BASE ?? '').replace(/\/$/, '');

/** True when a catalog asset base is configured. */
export function isCatalogConfigured(): boolean {
  return CATALOG_ASSET_BASE.length > 0;
}

/** Returns the absolute URL of a catalog asset under /catalog/. */
export function catalogAsset(path: string): string {
  return `${CATALOG_ASSET_BASE}/catalog/${path}`;
}
```

- [ ] **Step 4: Ejecutar el test y verificar que pasa**

```bash
npm run test
```

Expected: PASS.

- [ ] **Step 5: Añadir `VITE_CATALOG_ASSET_BASE` a `.env.example`**

Añade al final del archivo:

```
# Opcional: base URL del bucket R2 con los assets del catálogo (sin barra final).
# Vacío = el catálogo muestra un estado vacío explicativo (no hay fallback al bundle:
# las imágenes del catálogo pesan 69.8 MB y no deben entrar en el build de Vercel).
# Ejemplo: VITE_CATALOG_ASSET_BASE=https://cdn.cyfcustom.site
VITE_CATALOG_ASSET_BASE=
```

- [ ] **Step 6: Añadir las tablas que faltan al tipo `Database`**

En `src/app/types/supabase.ts`, dentro de `Tables`, añade `product_categories`, `product_models` y `company_info` **antes** de `products:`. Los tipos deben reflejar exactamente las migraciones (`supabase/migrations/000_base_schema.sql:66-95` y `:120`):

```ts
      product_categories: {
        Row: {
          created_at: string | null
          icon: string
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          icon?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          icon?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string | null
        }
        Relationships: []
      }
      product_models: {
        Row: {
          category_id: string
          created_at: string | null
          description: string
          id: string
          is_active: boolean
          model_url: string
          name: string
          slug: string
          sort_order: number
          thumbnail_url: string | null
          updated_at: string | null
        }
        Insert: {
          category_id: string
          created_at?: string | null
          description?: string
          id?: string
          is_active?: boolean
          model_url: string
          name: string
          slug: string
          sort_order?: number
          thumbnail_url?: string | null
          updated_at?: string | null
        }
        Update: {
          category_id?: string
          created_at?: string | null
          description?: string
          id?: string
          is_active?: boolean
          model_url?: string
          name?: string
          slug?: string
          sort_order?: number
          thumbnail_url?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_models_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      company_info: {
        Row: {
          address: string | null
          bank_rif: string | null
          email: string | null
          facebook_url: string | null
          instagram_url: string | null
          name: string
          phone: string | null
          slogan: string | null
          updated_at: string | null
          whatsapp_message_template: string | null
          zelle_email: string | null
        }
        Insert: {
          address?: string | null
          bank_rif?: string | null
          email?: string | null
          facebook_url?: string | null
          instagram_url?: string | null
          name: string
          phone?: string | null
          slogan?: string | null
          updated_at?: string | null
          whatsapp_message_template?: string | null
          zelle_email?: string | null
        }
        Update: {
          address?: string | null
          bank_rif?: string | null
          email?: string | null
          facebook_url?: string | null
          instagram_url?: string | null
          name?: string
          phone?: string | null
          slogan?: string | null
          updated_at?: string | null
          whatsapp_message_template?: string | null
          zelle_email?: string | null
        }
        Relationships: []
      }
```

**Por qué este paso va aquí y no en la Task 6:** `product_categories`, `product_models` y `company_info` se consultan en `useProductCatalog.ts:36-44`, `AdminModelsPage.tsx:85-116` y `useCompanyInfo.ts:41` sin estar en el tipo `Database`. Con `strict: false` y sin `tsc` en el build, eso pasaba desapercibido. Con `strict: true` son 14 errores que hay que resolver **antes** de poder arreglar el resto. Medido: añadir estas tres tablas baja el contador de 66 a 50.

- [ ] **Step 7: Añadir `catalog_items` al tipo `Database`**

Sigue el mismo patrón, insertando tras `product_models`:

```ts
      catalog_items: {
        Row: {
          artwork_url: string | null
          created_at: string | null
          design_id: string | null
          folder_id: string | null
          id: string
          is_public: boolean
          mockup_url: string
          price_cents: number | null
          product_id: string | null
          sizes: string[] | null
          slug: string
          sort_order: number
          title: string
        }
        Insert: {
          artwork_url?: string | null
          created_at?: string | null
          design_id?: string | null
          folder_id?: string | null
          id?: string
          is_public?: boolean
          mockup_url: string
          price_cents?: number | null
          product_id?: string | null
          sizes?: string[] | null
          slug: string
          sort_order?: number
          title: string
        }
        Update: {
          artwork_url?: string | null
          created_at?: string | null
          design_id?: string | null
          folder_id?: string | null
          id?: string
          is_public?: boolean
          mockup_url?: string
          price_cents?: number | null
          product_id?: string | null
          sizes?: string[] | null
          slug?: string
          sort_order?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_items_design_id_fkey"
            columns: ["design_id"]
            isOneToOne: false
            referencedRelation: "saved_designs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_items_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "design_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
```

- [ ] **Step 8: Verificar el avance**

```bash
npm run typecheck 2>&1 | grep -cE "error TS"
```

Expected: **50** (bajó de 66).

- [ ] **Step 9: Commit**

```bash
git add src/app/lib/catalogAssets.ts src/app/lib/catalogAssets.test.ts .env.example src/app/types/supabase.ts
git commit -m "feat(catalog): adds R2 asset resolution and the missing Supabase types

catalogAssets mirrors campaignAssets.ts but with no bundle fallback: the 292
Navidad mockups weigh 69.8 MB and must not enter every Vercel build. When
VITE_CATALOG_ASSET_BASE is unset the catalog shows an explanatory empty
state instead of broken images.

Also adds product_categories, product_models and company_info to the
Database type. They were queried in useProductCatalog, AdminModelsPage and
useCompanyInfo without ever being declared, which was invisible while
strict was false and tsc never ran. Measured: typecheck errors drop 66 → 50.

Adds catalog_items with its three foreign-key relationships."
```

---

## Task 5: Cliente de datos del catálogo

**Files:**
- Create: `src/app/lib/catalog.ts`
- Create: `src/app/lib/catalog.test.ts`

**Interfaces:**
- Consumes: `supabase` de `src/app/lib/supabase.ts`, el tipo `Database`.
- Produce:
  - `export interface CatalogItem { id: string; slug: string; title: string; artworkUrl: string | null; mockupUrl: string; productId: string | null; designId: string | null; priceCents: number | null; sizes: string[] | null; sortOrder: number }`
  - `export function toCatalogItem(row: CatalogItemRow): CatalogItem`
  - `export async function listCatalogItems(options?: { collection?: string; limit?: number }): Promise<CatalogItem[]>`
  - `export async function getCatalogItem(slug: string): Promise<CatalogItem | null>`

- [ ] **Step 1: Escribir los tests del mapeo**

`src/app/lib/catalog.test.ts`:

```ts
import { describe, it, expect } from 'vitest';

describe('toCatalogItem', () => {
  it('maps snake_case columns to camelCase', async () => {
    const { toCatalogItem } = await import('./catalog');
    const row = {
      artwork_url: 'art/1.png',
      created_at: '2026-12-07T00:00:00Z',
      design_id: 'd-1',
      folder_id: 'f-1',
      id: 'i-1',
      is_public: true,
      mockup_url: 'na/1.jpg',
      price_cents: 1500,
      product_id: 'p-1',
      sizes: ['M', 'L'],
      slug: 'navidad-1',
      sort_order: 3,
      title: 'Navidad 1',
    };
    const item = toCatalogItem(row);
    expect(item.slug).toBe('navidad-1');
    // La fila guarda la clave RELATIVA; la capa de datos la resuelve.
    expect(item.mockupUrl).toMatch(/\/catalog\/na\/1\.jpg$/);
    expect(item.artworkUrl).toMatch(/\/catalog\/art\/1\.png$/);
    expect(item.designId).toBe('d-1');
    expect(item.productId).toBe('p-1');
    expect(item.priceCents).toBe(1500);
    expect(item.sizes).toEqual(['M', 'L']);
    expect(item.sortOrder).toBe(3);
  });

  it('keeps nulls as null rather than coercing them', async () => {
    const { toCatalogItem } = await import('./catalog');
    const item = toCatalogItem({
      artwork_url: null,
      created_at: null,
      design_id: null,
      folder_id: null,
      id: 'i-2',
      is_public: false,
      mockup_url: 'na/2.jpg',
      price_cents: null,
      product_id: null,
      sizes: null,
      slug: 'navidad-2',
      sort_order: 0,
      title: 'Navidad 2',
    });
    expect(item.artworkUrl).toBeNull();
    expect(item.designId).toBeNull();
    expect(item.productId).toBeNull();
    expect(item.priceCents).toBeNull();
    expect(item.sizes).toBeNull();
  });
});
```

- [ ] **Step 2: Ejecutar el test y verificar que falla**

```bash
npm run test
```

Expected: FAIL — "Cannot find module './catalog'".

- [ ] **Step 3: Crear `src/app/lib/catalog.ts`**

```ts
import { supabase } from './supabase';
import { catalogAsset } from './catalogAssets';
import type { Database } from '../types/supabase';

/**
 * Catalog data client.
 *
 * A catalog item is a selling entry for one design. It points at a sales
 * mockup (always present) and optionally at:
 *   - artworkUrl: the flat printable PNG, needed for 3D personalisation
 *   - productId: a purchasable product for the existing cart flow
 *   - designId: a saved_design loadable by the 3D configurator
 *
 * When artworkUrl is null the design can still be browsed and quoted, but
 * not personalised in 3D — the UI hides that CTA rather than showing it
 * broken.
 *
 * The DB stores RELATIVE keys (`na/<slug>.<ext>`, `art/<slug>.png`); the
 * absolute URL is resolved here, at the data layer, so the domain is decided
 * by VITE_CATALOG_ASSET_BASE at deploy time and never frozen in the data.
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

/** Maps a database row to the frontend CatalogItem shape. */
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
 * Lists published catalog items, oldest sort_order first.
 *
 * RLS already restricts this to is_public = true, but the filter is explicit
 * so the query stays correct if the policy is ever loosened.
 */
export async function listCatalogItems(
  options: { collection?: string; limit?: number } = {}
): Promise<CatalogItem[]> {
  const { collection, limit = 500 } = options;
  let query = supabase
    .from('catalog_items')
    .select('*')
    .eq('is_public', true)
    .order('sort_order', { ascending: true })
    .limit(limit);

  if (collection) {
    // Join through the folder slug to filter by collection.
    query = query.eq('folder.slug', collection);
  }

  const { data, error } = await query;
  if (error) throw new Error(`listCatalogItems failed: ${error.message}`);
  return (data ?? []).map(toCatalogItem);
}

/** Fetches one published catalog item by its public slug. */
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
```

**Nota sobre el filtro por colección:** el `eq('folder.slug', collection)` requiere que PostgREST pueda resolver la relación embebida, lo que exige que la FK `catalog_items.folder_id → design_folders.id` esté declarada en la base (lo hace la migración) **y** que el tipo de la relación exista en `Database` (lo hace la Task 4, en `Relationships`). Si la consulta devuelve error, la alternativa es filtrar en cliente tras traer la lista — pero primero hay que comprobar que Supabase ha regenerado el cache de esquema.

- [ ] **Step 4: Ejecutar los tests y verificar que pasan**

```bash
npm run test
```

Expected: PASS — 11 tests en total (2 de catalogAssets + 2 de catalog + 7 de ingest).

- [ ] **Step 5: Commit**

```bash
git add src/app/lib/catalog.ts src/app/lib/catalog.test.ts
git commit -m "feat(catalog): adds the catalog data client

listCatalogItems and getCatalogItem read published items through the
anon-safe RLS policy added in the catalog_items migration. toCatalogItem
maps snake_case columns to camelCase and preserves nulls as null, so the
UI can distinguish 'no artwork' from 'empty artwork' and hide the 3D
personalisation CTA accordingly."
```

---

## Task 6: Cierre de los 50 errores de typecheck

**Files:**
- Modify: `src/app/store/calculator/atoms.ts`, `src/app/store/calculator/hooks.ts`
- Modify: `src/app/components/calculator/packaging/PackagingDepreciationCard.tsx`, `PackagingLaborCard.tsx`, `PackagingModule.tsx`
- Modify: `src/app/components/calculator/stationery/StationeryModule.tsx`
- Modify: `src/app/components/calculator/sublimation/SublimationDepreciationCard.tsx`, `SublimationLaborCard.tsx`, `SublimationSummaryCard.tsx`
- Modify: `src/app/components/calculator/vinyl/VinylDepreciationCard.tsx`
- Modify: `src/app/components/configurator/FabricEditor.tsx`, `useFabricToolbarActions.ts`, `ToolsPanel.tsx`, `DesignLibrary.tsx`
- Modify: `src/app/components/campaign/CampaignViewer.tsx`
- Modify: `src/app/pages/admin/AdminModelsPage.tsx`, `AdminConfigEditor.tsx`, `ModelPreviewPage.tsx`
- Modify: `src/app/pages/OrderViewPage.tsx`, `CalculatorSuitePage.tsx`
- Modify: `src/app/hooks/useProductCatalog.ts`, `useCompanyInfo.ts`
- Modify: `src/app/lib/designs.ts`, `src/app/lib/api/ordersApi.ts`, `src/app/lib/api/calculatorConfigApi.ts`
- Modify: `src/app/components/configurator/redrawSectionTexture.ts`, `useBabylonScene.ts`
- Delete: `src/app/pages/CalculatorPage.tsx`

**Interfaces:**
- Consumes: el tipo `Database` corregido (Task 4), `strict: true` (Task 1).
- Produces: `npm run typecheck` con 0 errores.

**Contexto:** son errores preexistentes, ninguno introducido por este plan. La migración a `strict: true` los hace visibles por primera vez.

- [ ] **Step 1: Arreglar los imports relativos rotos y borrar el archivo muerto**

`redrawSectionTexture.ts:2-3`, `useBabylonScene.ts:9-10` y `useFabricToolbarActions.ts:3-4` importan con `../../../` cuando la ruta correcta es `../../` (el archivo está en `src/app/components/configurator/`, y `store`/`types` están en `src/app/`).

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
sed -i '' "s|from '../../../store/atoms'|from '../../store/atoms'|g; s|from '../../../types/sections'|from '../../types/sections'|g" src/app/components/configurator/*.ts
```

Estos imports rompían el typecheck, pero **el build de Vercel pasaba** porque Vite no resuelve tipos. Verificado: `npm run build` da "✓ built in 6.70s" con esos imports rotos.

`src/app/pages/CalculatorPage.tsx` importa `../hooks/useCalculator`, que no existe, y **nadie lo importa** (verificado: `grep -rn "CalculatorPage" src/` solo devuelve su propia definición y `LegacyCalculatorPage`, que es otra cosa). Es código muerto:

```bash
git rm src/app/pages/CalculatorPage.tsx
```

- [ ] **Step 2: Verificar el avance**

```bash
npm run typecheck 2>&1 | grep -cE "error TS"
```

Expected: **50**.

- [ ] **Step 3: Arreglar las uniones discriminadas de las calculadoras**

Este es el grupo más grande (20 errores). La causa: `DepreciationItem` es una unión discriminada por `mode` (`'month' | 'life'`, `src/app/store/calculator/types.ts:37-56`), pero el código accede a `unitsPerMonth` o `lifeUnits` **sin estrechar** por `mode`.

El patrón correcto es estrechar antes de usar. Ejemplo, `VinylDepreciationCard.tsx:17`:

```tsx
// ANTES — Type 'lifeUnits' does not exist on type 'DepreciationItem'
{item.mode === 'life' && <span>{item.lifeUnits} años</span>}
```

```tsx
// DESPUÉS — el discriminante 'mode' estrecha el tipo a la variante 'life'
{item.mode === 'life' ? (
  <span>{item.lifeUnits} años</span>
) : (
  <span>{item.unitsPerMonth} uds/mes</span>
)}
```

Aplica el mismo criterio en: `PackagingDepreciationCard.tsx:16`, `SublimationDepreciationCard.tsx:19,62`, `VinylDepreciationCard.tsx:57`, `SublimationLaborCard.tsx:16,61`, `PackagingLaborCard.tsx:11`, `SublimationSummaryCard.tsx:18,40`.

Para `LaborCosts` y `PerUnitCosts` (`types.ts`), aplica el mismo estrechamiento por su discriminante.

En `src/app/store/calculator/atoms.ts:130,133,340,468` y `hooks.ts:153,215,310,371,463,550,568` los errores son de *assignment* entre la unión `CalculatorState` y las SpecializedStates. La causa es que el átomo se declara con un tipo que no incluye todas las variantes. Examina la declaración del átomo y widenla al supertipo común, o usa un type guard. **Regla:** el objetivo es que el código refleje la realidad del modelo, no silenciar al compilador.

- [ ] **Step 4: Arreglar los casts de Supabase**

Patrón repetido en `AdminModelsPage.tsx:88-89`, `AdminConfigEditor.tsx:64-65`, `atoms.ts:130,133`, `designs.ts:97`:

```ts
// ANTES — TS2352: Conversion of type 'Json[]' to type 'Layer[]' may be a mistake
const layers = row.layers as Layer[];
```

```ts
// DESPUÉS — el cast explícito vía 'unknown' es el patrón que TypeScript acepta
const layers = row.layers as unknown as Layer[];
```

En `AdminModelsPage.tsx:217` (TS2353: `'thumbnail_url' does not exist`) y `useProductCatalog.ts:47-48` (TS2345: `'column name does not exist on calculator_rates'`) el problema es que la consulta usa un nombre de columna o tabla que no existe en la tabla real. Comprueba el nombre real contra la migración y corrige **la consulta**, no el tipo.

En `ordersApi.ts:183` (TS2769) y `designs.ts:339` (TS2769) revisa que el `.from(...)` apunte a una tabla que exista en `Database` y que la forma del `.select()` sea válida.

- [ ] **Step 5: Arreglar los tipos de Fabric.js**

`FabricEditor.tsx:168,172,177` usan eventos `"object:moved"`, `"object:scaled"`, `"object:rotated"` y `event.target`. La librería `fabric@6.9.1` cambió estas firmas. `useFabricToolbarActions.ts:75` usa `fabric.object` (API estática de v5, eliminada en v6).

En v6 el acceso al objeto es `canvas.getActiveObject()`. Verifica la API instalada antes de escribir:

```bash
grep -n "getActiveObject" node_modules/fabric/dist/index.d.ts | head -3
```

Si `getActiveObject` existe, migra esos call sites. Si la firma de los eventos sigue siendo `EventObject` sin `target`, usa `canvas.getActiveObject()` en lugar de `event.target`.

- [ ] **Step 6: Arreglar los errores restantes**

| Archivo:línea | Error | Arreglo |
|---|---|---|
| `DesignLibrary.tsx:226,231,232` | TS18048 `'chip.customFolder' is possibly 'undefined'` | Narrowing con `chip.customFolder &&` o `?.` |
| `DesignLibrary.tsx:299` | TS2322 `TFunction` no asignable | El prop espera `(k: string, opts?: object) => string`; tipar el prop como `TFunction` o castear |
| `ToolsPanel.tsx:11` | TS2305 `ConfiguratorTool` no exportado por `./ToolSidebar` | Exportar el tipo en `ToolSidebar.tsx` o corregir el import |
| `CampaignViewer.tsx:41` | TS2344 `"flipX" \| "flipY"` no cumple `keyof Layer` | `Layer` (`types/sections.ts:40-49`) no tiene esas claves; añadir `flipX?: boolean; flipY?: boolean` a la interfaz `Layer` o quitar la clave del objeto |
| `OrderViewPage.tsx:286` | TS2367 `'OrderStatus'` vs `"pending"` | Revisar el tipo de `order_status` en `types/supabase.ts` y usar el valor correcto |
| `CalculatorSuitePage.tsx:118` | TS2322 tipo del setter de átomo | Alinear el tipo del handler con el `SetAtom` del átomo |
| `calculatorConfigApi.ts:48` | TS2322 `string \| null` → `string \| undefined` | Cambiar el tipo destino a `string \| null` o normalizar con `?? undefined` |
| `ModelPreviewPage.tsx:136` | TS2578 `@ts-expect-error` sin uso | Quitar la directiva (el error ya no existe) |

- [ ] **Step 7: Verificar que el typecheck queda limpio**

```bash
npm run typecheck
```

Expected: **sin salida, exit code 0**.

```bash
npm run typecheck 2>&1 | grep -cE "error TS"
```

Expected: **0**.

- [ ] **Step 8: Verificar que el build sigue pasando**

```bash
npm run build
```

Expected: "✓ built in ..." sin errores. Un cambio de tipos no debe alterar el bundle; si el hash de los chunks cambia, revisa qué tocaste.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "fix(types): clears all 91 typecheck errors and enables strict mode

The 91 errors were pre-existing and invisible: strict was false and tsc
never ran (the build uses vite, which does not typecheck).

Fixes by group:
- 3 configurator files imported '../../../store/atoms' instead of
  '../../store/atoms'. The build passed anyway because Vite does not
  resolve types, but the modules were broken for anything type-aware.
- src/app/pages/CalculatorPage.tsx imported a non-existent useCalculator
  hook and was imported by nobody. Removed as dead code.
- Discriminated unions (DepreciationItem, LaborCosts, PerUnitCosts) were
  read without narrowing by their discriminant. Narrowed at each call site.
- Supabase Json casts now go through 'unknown', and queries pointing at
  columns or tables that do not exist were corrected against the migrations.
- fabric v6 replaced the v5 static 'fabric.object' API with
  canvas.getActiveObject().
- Layer gained the flipX/flipY keys that CampaignViewer was already using.

npm run typecheck now exits 0 with strict: true."
```

---

## Task 7: Assets rotos y ruta 404

**Files:**
- Create: `public/favicon.svg`, `public/apple-touch-icon.png`, `public/og-image.jpg`, `public/twitter-image.jpg`, `public/placeholder.jpg`
- Create: `src/app/pages/NotFoundPage.tsx`
- Modify: `index.html`
- Modify: `src/app/App.tsx`
- Modify: `src/app/pages/ProductDetailPage.tsx`

**Interfaces:**
- Consumes: `lucide-react` para los iconos.
- Produce: la ruta `*` renderiza `NotFoundPage`.

- [ ] **Step 1: Crear `public/favicon.svg`**

Un icono circular con las iniciales "CYF" en los colores de marca (rosa `#CB8587`, crema `#EDDADA`):

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="CYF Custom">
  <circle cx="32" cy="32" r="30" fill="#CB8587"/>
  <circle cx="32" cy="32" r="25" fill="none" stroke="#EDDADA" stroke-width="1.5" opacity="0.6"/>
  <text x="32" y="40" text-anchor="middle" font-family="Urbanist, Arial, sans-serif" font-size="22" font-weight="700" fill="#2C2B1F">CYF</text>
</svg>
```

- [ ] **Step 2: Generar `public/apple-touch-icon.png` (180×180)**

`canvas` ya está en `node_modules` como dependencia transitiva de `fabric`:

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
node -e "
const { createCanvas } = require('canvas');
const c = createCanvas(180, 180);
const x = c.getContext('2d');
x.fillStyle = '#CB8587'; x.beginPath(); x.arc(90, 90, 84, 0, Math.PI*2); x.fill();
x.fillStyle = '#2C2B1F'; x.font = 'bold 62px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
x.fillText('CYF', 90, 92);
require('fs').writeFileSync('public/apple-touch-icon.png', c.toBuffer('image/png'));
console.log('written');
"
```

Expected: `public/apple-touch-icon.png` existe con 180×180.

- [ ] **Step 3: Crear `public/og-image.jpg` y `public/twitter-image.jpg` (1200×630)**

Misma composición, 1200×630, con fondo crema y el isotipo:

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
node -e "
const { createCanvas } = require('canvas');
const fs = require('fs');
const c = createCanvas(1200, 630);
const x = c.getContext('2d');
x.fillStyle = '#EDDADA'; x.fillRect(0, 0, 1200, 630);
x.fillStyle = '#CB8587'; x.beginPath(); x.arc(600, 230, 130, 0, Math.PI*2); x.fill();
x.fillStyle = '#2C2B1F'; x.font = 'bold 84px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
x.fillText('CYF', 600, 236);
x.font = 'bold 46px Arial';
x.fillText('Personalización de productos', 600, 430);
x.font = '28px Arial'; x.fillStyle = '#6B6960';
x.fillText('Franelas · Tazas · termos · Mérida, Venezuela', 600, 486);
const buf = c.toBuffer('image/jpeg', { quality: 88 });
fs.writeFileSync('public/og-image.jpg', buf);
fs.writeFileSync('public/twitter-image.jpg', buf);
console.log('written', buf.length);
"
```

Expected: ambos archivos existen y pesan > 20 KB.

- [ ] **Step 4: Crear `public/placeholder.jpg`**

Un placeholder neutro (camiseta sobre fondo claro) para el fallback de `ProductDetailPage.tsx:295`:

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
node -e "
const { createCanvas } = require('canvas');
const c = createCanvas(800, 800);
const x = c.getContext('2d');
x.fillStyle = '#F5F5F5'; x.fillRect(0, 0, 800, 800);
x.fillStyle = '#E8E6E3';
x.beginPath(); x.moveTo(250, 250); x.lineTo(330, 195); x.lineTo(470, 195); x.lineTo(550, 250);
x.lineTo(520, 340); x.lineTo(500, 320); x.lineTo(500, 640); x.lineTo(300, 640);
x.lineTo(300, 320); x.lineTo(280, 340); x.closePath(); x.fill();
x.fillStyle = '#B8B5AE'; x.font = '24px Arial'; x.textAlign = 'center';
x.fillText('CYF Custom', 400, 720);
require('fs').writeFileSync('public/placeholder.jpg', c.toBuffer('image/jpeg', { quality: 85 }));
console.log('written');
"
```

- [ ] **Step 5: Actualizar `index.html`**

En las líneas 38-41, deja el bloque de favicon así:

```html
    <!-- Favicon -->
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="icon" type="image/png" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
```

Y en el bloque JSON-LD `LocalBusiness` (línea ~51), cambia `"image": "https://cyfcustom.com/logo.jpg"` por `"image": "https://cyfcustom.com/og-image.jpg"`, porque `logo.jpg` no existe (verificado: no está en `public/`).

Las etiquetas `og:image` y `twitter:image` ya apuntan a `og-image.jpg` y `twitter-image.jpg`; no hay que cambiar sus URLs, solo los archivos ahora existen.

- [ ] **Step 6: Crear `src/app/pages/NotFoundPage.tsx`**

```tsx
import { Link } from 'react-router-dom';
import { Home, Palette } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-background font-urbanist text-foreground flex items-center justify-center px-4">
      <div className="max-w-md text-center">
        <p className="text-7xl font-bold" style={{ color: 'var(--vibrant-orange)' }}>
          404
        </p>
        <h1 className="mt-4 text-2xl font-bold sm:text-3xl">Esta página no existe</h1>
        <p className="mt-3 text-muted-foreground">
          El enlace que seguiste no lleva a ningún sitio. Puede que el producto ya no esté
          disponible o que la dirección tenga un error.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-xl px-6 py-3 font-semibold text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
            style={{ backgroundColor: 'var(--vibrant-orange)' }}
          >
            <Home size={18} />
            Volver al inicio
          </Link>
          <Link
            to="/catalogo"
            className="inline-flex items-center gap-2 rounded-xl border border-border px-6 py-3 font-semibold transition-colors hover:bg-muted"
          >
            <Palette size={18} />
            Ver el catálogo
          </Link>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Registrar la ruta 404 en `App.tsx`**

Añade el import lazy después de la línea de `JuntosASeulPage`:

```tsx
const NotFoundPage        = lazyPage(() => import('./pages/NotFoundPage'),        'NotFoundPage');
```

Y añade la ruta comodín **al final** de todas las rutas (después de `/calculators`):

```tsx
              {/* ── 404 — must be last ─────────────────────────────────── */}
              <Route path="*" element={<NotFoundPage />} />
```

Las rutas `/catalogo` y `/catalogo/:slug` se añaden en las Tasks 8 y 9. En este commit, omite esas dos rutas.

- [ ] **Step 8: Verificar el placeholder en `ProductDetailPage.tsx`**

En `src/app/pages/ProductDetailPage.tsx:295`, la referencia `/placeholder.jpg` ya apunta a un archivo real tras el Step 4:

```bash
grep -n "placeholder.jpg" src/app/pages/ProductDetailPage.tsx
```

- [ ] **Step 9: Verificar que no queda ninguna referencia rota**

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
for f in favicon.svg apple-touch-icon.png og-image.jpg twitter-image.jpg placeholder.jpg; do
  [ -f "public/$f" ] && echo "OK   public/$f" || echo "FAIL public/$f"
done
```

Expected: las cinco líneas `OK`.

- [ ] **Step 10: Commit**

```bash
git add public/favicon.svg public/apple-touch-icon.png public/og-image.jpg public/twitter-image.jpg public/placeholder.jpg src/app/pages/NotFoundPage.tsx src/app/App.tsx index.html
git commit -m "feat(web): adds the 404 route and fixes every broken asset reference

The site referenced six files that did not exist: /favicon.svg,
/apple-touch-icon.png, og-image.jpg, twitter-image.jpg, logo.jpg (in the
LocalBusiness JSON-LD) and /placeholder.jpg. All six were 404s on the
live site.

Adds a catch-all route rendering NotFoundPage, and creates the assets in
the brand palette (rose #CB8587 on blush cream #EDDADA) so the social
cards and the iOS home screen icon match the site's design."
```

---

## Task 8: Página del catálogo

**Files:**
- Create: `src/app/hooks/useCatalog.ts`
- Create: `src/app/components/catalog/CatalogGrid.tsx`
- Create: `src/app/components/catalog/CatalogCard.tsx`
- Create: `src/app/components/catalog/CatalogFilters.tsx`
- Create: `src/app/components/catalog/CatalogEmpty.tsx`
- Create: `src/app/pages/CatalogPage.tsx`
- Modify: `src/app/App.tsx`
- Modify: `src/app/components/Navbar.tsx`

**Interfaces:**
- Consumes: `listCatalogItems` de `src/app/lib/catalog.ts`, `isCatalogConfigured` de `src/app/lib/catalogAssets.ts`, `useCompanyInfo` de `src/app/hooks/useCompanyInfo.ts`.
- Produce: `export function useCatalog(options?: { collection?: string }): { items: CatalogItem[]; loading: boolean; error: string | null }` y el componente `CatalogPage`.

**Contexto de diseño (de taste-skill, adaptado a este repo):**
- Regla de la skill: "no caption or description under any image". **Aquí no aplica**: el catálogo necesita el título del design, es información de venta, no un pie de foto decorativo. Se mantiene la regla de no *descripción larga*: solo el título y, si existe, el precio.
- "Equal left and right content edges" → el contenedor `max-w-7xl` con el mismo padding que el resto.
- "Hover micro-animations: a linked card lifts 2px" → `hover:-translate-y-2`, el patrón exacto de `ProductGrid.tsx:70`.
- Nunca un caption de licencia debajo de cada imagen.

- [ ] **Step 1: Crear `src/app/hooks/useCatalog.ts`**

```ts
import { useEffect, useState } from 'react';
import { listCatalogItems, type CatalogItem } from '../lib/catalog';

interface UseCatalogResult {
  items: CatalogItem[];
  loading: boolean;
  error: string | null;
}

/**
 * Loads published catalog items.
 *
 * The catalog degrades rather than breaks: if the backend is unreachable the
 * page shows an explanatory state with a contact CTA, because the site itself
 * is static and must keep working even when Supabase is down (as it was
 * between June and December 2026).
 */
export function useCatalog(options: { collection?: string } = {}): UseCatalogResult {
  const { collection } = options;
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const rows = await listCatalogItems({ collection });
        if (!cancelled) setItems(rows);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [collection]);

  return { items, loading, error };
}
```

- [ ] **Step 2: Crear `src/app/components/catalog/CatalogCard.tsx`**

```tsx
import { Link } from 'react-router-dom';
import { Palette, ShoppingCart } from 'lucide-react';
import type { CatalogItem } from '../../lib/catalog';

interface CatalogCardProps {
  item: CatalogItem;
}

export function CatalogCard({ item }: CatalogCardProps) {
  const hasPersonalization = Boolean(item.artworkUrl || item.designId);
  const hasPrice = typeof item.priceCents === 'number';

  return (
    <Link
      to={`/catalogo/${item.slug}`}
      className="group block bg-card rounded-2xl overflow-hidden border border-border shadow-lg transition-all duration-300 hover:-translate-y-2 hover:shadow-2xl"
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-muted">
        <img
          src={item.mockupUrl}
          alt={item.title}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
          onError={(e) => {
            // A broken R2 image shows a readable block, not the browser's
            // broken-image glyph.
            e.currentTarget.style.display = 'none';
            e.currentTarget.parentElement?.setAttribute('data-broken', 'true');
          }}
        />
        {hasPersonalization && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold bg-card/95 text-foreground shadow-sm">
            <Palette size={12} />
            Personalizable
          </span>
        )}
      </div>

      <div className="p-4">
        <h3 className="text-base font-bold text-foreground group-hover:underline underline-offset-2 line-clamp-1">
          {item.title}
        </h3>
        <div className="mt-2 flex items-center justify-between">
          {hasPrice ? (
            <span className="text-lg font-bold" style={{ color: 'var(--vibrant-orange)' }}>
              ${((item.priceCents ?? 0) / 100).toFixed(2)}
            </span>
          ) : (
            <span className="text-sm font-medium text-muted-foreground">Consultar precio</span>
          )}
          {item.productId && <ShoppingCart size={16} className="text-muted-foreground" aria-hidden />}
        </div>
      </div>
    </Link>
  );
}
```

- [ ] **Step 3: Crear `src/app/components/catalog/CatalogGrid.tsx`**

```tsx
import { CatalogCard } from './CatalogCard';
import { Skeleton } from '../ui/skeleton';
import type { CatalogItem } from '../../lib/catalog';

interface CatalogGridProps {
  items: CatalogItem[];
  loading: boolean;
}

function CardSkeleton() {
  return (
    <div className="bg-card rounded-2xl overflow-hidden border border-border shadow-lg">
      <Skeleton className="aspect-[4/5] w-full" />
      <div className="p-4 space-y-2">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/3" />
      </div>
    </div>
  );
}

export function CatalogGrid({ items, loading }: CatalogGridProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
      {items.map((item) => (
        <CatalogCard key={item.id} item={item} />
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Crear `src/app/components/catalog/CatalogEmpty.tsx`**

```tsx
import { MessageCircle, PackageOpen } from 'lucide-react';

interface CatalogEmptyProps {
  /** Why the catalog is empty — shown to the visitor. */
  reason?: 'not-configured' | 'no-items' | 'error';
  whatsappUrl?: string;
}

const COPY: Record<NonNullable<CatalogEmptyProps['reason']>, { title: string; body: string }> = {
  'not-configured': {
    title: 'El catálogo se está preparando',
    body: 'Estamos cargando los diseños de Navidad. Escríbenos y te enviamos el catálogo por WhatsApp mientras tanto.',
  },
  'no-items': {
    title: 'Todavía no hay diseños publicados',
    body: 'Estamos terminando la colección. Vuelve pronto o escríbenos y te decimos qué hay disponible.',
  },
  error: {
    title: 'No pudimos cargar el catálogo',
    body: 'Hubo un problema al conectarnos. Inténtalo de nuevo en un momento, o escríbenos y te atendemos por WhatsApp.',
  },
};

export function CatalogEmpty({ reason = 'no-items', whatsappUrl }: CatalogEmptyProps) {
  const copy = COPY[reason];

  return (
    <div className="text-center py-16 sm:py-24 px-4">
      <div
        className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
        style={{ backgroundColor: 'rgba(203, 133, 135, 0.12)' }}
      >
        <PackageOpen size={24} style={{ color: 'var(--primary)' }} />
      </div>
      <h2 className="mt-5 text-xl sm:text-2xl font-bold">{copy.title}</h2>
      <p className="mt-2 max-w-md mx-auto text-sm sm:text-base text-muted-foreground">{copy.body}</p>
      {whatsappUrl && (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex items-center gap-2 rounded-xl px-6 py-3 font-semibold text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
          style={{ backgroundColor: 'var(--vibrant-orange)' }}
        >
          <MessageCircle size={18} />
          Consultar por WhatsApp
        </a>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Crear `src/app/components/catalog/CatalogFilters.tsx`**

```tsx
import type { CatalogItem } from '../../lib/catalog';

export interface CatalogFiltersValue {
  collection: string;
  hasArtwork: boolean;
}

interface CatalogFiltersProps {
  items: CatalogItem[];
  value: CatalogFiltersValue;
  onChange: (next: CatalogFiltersValue) => void;
}

export function CatalogFilters({ items, value, onChange }: CatalogFiltersProps) {
  const collections = Array.from(new Set(items.map((i) => i.slug.split('-')[0] ?? 'navidad')));
  const withArtwork = items.filter((i) => Boolean(i.artworkUrl || i.designId)).length;

  return (
    <div className="flex flex-wrap items-center gap-3">
      {collections.map((collection) => (
        <button
          key={collection}
          onClick={() => onChange({ ...value, collection })}
          className={`rounded-full px-4 py-2 text-sm font-semibold capitalize transition-colors ${
            value.collection === collection
              ? 'text-white'
              : 'border border-border text-foreground hover:bg-muted'
          }`}
          style={value.collection === collection ? { backgroundColor: 'var(--primary)' } : undefined}
        >
          {collection}
        </button>
      ))}
      <button
        onClick={() => onChange({ ...value, hasArtwork: !value.hasArtwork })}
        className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
          value.hasArtwork
            ? 'text-white'
            : 'border border-border text-foreground hover:bg-muted'
        }`}
        style={value.hasArtwork ? { backgroundColor: 'var(--electric-blue)' } : undefined}
      >
        Personalizables ({withArtwork})
      </button>
    </div>
  );
}
```

- [ ] **Step 6: Crear `src/app/pages/CatalogPage.tsx`**

```tsx
import { useMemo, useState } from 'react';
import { useCatalog } from '../hooks/useCatalog';
import { isCatalogConfigured } from '../lib/catalogAssets';
import { CatalogGrid } from '../components/catalog/CatalogGrid';
import { CatalogEmpty } from '../components/catalog/CatalogEmpty';
import { CatalogFilters, type CatalogFiltersValue } from '../components/catalog/CatalogFilters';
import { useCompanyInfo } from '../hooks/useCompanyInfo';

export function CatalogPage() {
  const { info } = useCompanyInfo();
  const [filters, setFilters] = useState<CatalogFiltersValue>({
    collection: '',
    hasArtwork: false,
  });
  const { items, loading, error } = useCatalog();

  const whatsappUrl = useMemo(() => {
    const message = encodeURIComponent(
      '¡Hola! 👋 Quiero ver el catálogo de diseños de Navidad de CYF Custom.'
    );
    return `https://wa.me/${info.phone}?text=${message}`;
  }, [info.phone]);

  const visibleItems = useMemo(() => {
    if (!filters.collection && !filters.hasArtwork) return items;
    return items.filter((item) => {
      if (filters.collection && !item.slug.startsWith(`${filters.collection}-`)) return false;
      if (filters.hasArtwork && !item.artworkUrl && !item.designId) return false;
      return true;
    });
  }, [items, filters]);

  const emptyReason = !isCatalogConfigured() ? 'not-configured' : error ? 'error' : 'no-items';

  return (
    <div className="bg-background font-urbanist text-foreground">
      <section className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8 sm:mb-12">
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold">
              Catálogo de{' '}
              <span style={{ color: 'var(--vibrant-orange)' }}>Navidad</span>
            </h1>
            <p className="mt-3 max-w-2xl text-base sm:text-lg text-muted-foreground font-medium">
              Diseños listos para estampar en franelas, camisetas y más. Elige el que te guste y
              personalízalo en nuestro estudio 3D.
            </p>
          </div>

          {items.length > 0 && (
            <div className="mb-8">
              <CatalogFilters items={items} value={filters} onChange={setFilters} />
            </div>
          )}

          {loading ? (
            <CatalogGrid items={[]} loading />
          ) : visibleItems.length === 0 ? (
            <CatalogEmpty reason={emptyReason} whatsappUrl={whatsappUrl} />
          ) : (
            <CatalogGrid items={visibleItems} loading={false} />
          )}
        </div>
      </section>
    </div>
  );
}
```

- [ ] **Step 7: Registrar la ruta en `App.tsx`**

Añade el import lazy:

```tsx
const CatalogPage         = lazyPage(() => import('./pages/CatalogPage'),         'CatalogPage');
```

Y la ruta, junto a `/juntos-a-seul`:

```tsx
              <Route path="/catalogo" element={
                <ConsumerLayout><CatalogPage /></ConsumerLayout>
              } />
```

- [ ] **Step 8: Añadir el enlace al Navbar**

En `src/app/components/Navbar.tsx`, junto al enlace de contacto, añade:

```tsx
            {/* Catálogo — desktop only */}
            <Link
              to="/catalogo"
              className="hidden md:flex px-5 py-2.5 rounded-lg font-semibold text-foreground transition-colors hover:bg-muted"
            >
              Catálogo
            </Link>
```

El patrón `hidden md:flex` es el mismo que usa el enlace de contacto (`Navbar.tsx:53-58`).

- [ ] **Step 9: Verificar**

```bash
npm run typecheck
npm run build
```

Expected: ambos pasan.

```bash
npm run dev
```

Y en el navegador: `http://localhost:5173/catalogo`. Si el catálogo no está configurado, debe verse el estado vacío "El catálogo se está preparando" con el botón de WhatsApp — **no** imágenes rotas ni una grilla vacía sin explicación.

- [ ] **Step 10: Commit**

```bash
git add src/app/hooks/useCatalog.ts src/app/components/catalog/ src/app/pages/CatalogPage.tsx src/app/App.tsx src/app/components/Navbar.tsx
git commit -m "feat(catalog): adds the public catalog page

A responsive grid of designs at /catalogo, with collection and
personalisation filters. Cards carry the sales mockup at 4:5 with
object-center, because the artwork sits on the chest of the garment and a
top-aligned crop would decapitate it. Every image is lazy-loaded — the
first <img> in this repo to do so.

The page degrades instead of breaking: with no VITE_CATALOG_ASSET_BASE or
an unreachable backend it shows an explanatory state with a WhatsApp CTA,
because the site is static and must keep working when Supabase is down."
```

---

## Task 9: Detalle del design con los tres CTAs

**Files:**
- Create: `src/app/pages/CatalogDetailPage.tsx`
- Modify: `src/app/App.tsx`

**Interfaces:**
- Consumes: `getCatalogItem` de `src/app/lib/catalog.ts`, `useCompanyInfo`, `useAuth`.
- Produce: `export function CatalogDetailPage()` y la ruta `/catalogo/:slug`.

**Contexto:**
- El CTA (c) "cargar en el 3D" necesita un `saved_design` con `model_slug` y `layers`. El `applyDesign` existente (`src/app/hooks/useDesignLibrary.ts:169-181`) ya sabe restaurarlo.
- La ruta del configurador es `/configurator/:slug` (`App.tsx:181`), protegida con `ProtectedRoute`.
- **Pendiente de una tarea posterior:** el `ConfiguratorWorkspace` todavía no lee un query param `?design=`. Por eso el CTA (c) se activa solo si `designId` está resuelto, y la lectura del query param se implementa en el Step 4.

- [ ] **Step 1: Crear `src/app/pages/CatalogDetailPage.tsx`**

```tsx
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Palette, ShoppingCart } from 'lucide-react';
import { getCatalogItem, type CatalogItem } from '../lib/catalog';
import { useCompanyInfo } from '../hooks/useCompanyInfo';
import { useAuth } from '../hooks/useAuth';

export function CatalogDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { info } = useCompanyInfo();
  const { authUser } = useAuth();
  const [item, setItem] = useState<CatalogItem | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const found = await getCatalogItem(slug);
        if (!cancelled) setItem(found);
      } catch (err) {
        console.error('[CatalogDetail] error cargando el design:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const whatsappUrl = useMemo(() => {
    const message = encodeURIComponent(
      `¡Hola! 👋 Me interesa el diseño "${item?.title ?? slug}" del catálogo de Navidad.`
    );
    return `https://wa.me/${info.phone}?text=${message}`;
  }, [info.phone, item?.title, slug]);

  const canPersonalize = Boolean(item?.designId && authUser);

  if (loading) {
    return (
      <div className="min-h-[60vh] bg-background flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="min-h-[60vh] bg-background font-urbanist text-foreground flex flex-col items-center justify-center px-4 text-center">
        <h1 className="text-2xl font-bold">No encontramos ese diseño</h1>
        <p className="mt-2 text-muted-foreground">
          Puede que se haya retirado del catálogo. Escríbenos y lo buscamos.
        </p>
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
            className="inline-flex items-center gap-2 rounded-xl px-5 py-3 font-semibold text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
            style={{ backgroundColor: 'var(--vibrant-orange)' }}
          >
            <MessageCircle size={16} />
            Consultar
          </a>
        </div>
      </div>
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
              src={item.mockupUrl}
              alt={item.title}
              className="w-full h-full object-cover object-center"
            />
          </div>

          <div className="flex flex-col">
            <h1 className="text-3xl sm:text-4xl font-bold">{item.title}</h1>

            {typeof item.priceCents === 'number' ? (
              <p className="mt-3 text-2xl font-bold" style={{ color: 'var(--vibrant-orange)' }}>
                ${(item.priceCents / 100).toFixed(2)}
              </p>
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
                  to={`/product/${item.productId}`}
                  className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 font-bold text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
                  style={{ backgroundColor: 'var(--electric-blue)' }}
                >
                  <ShoppingCart size={18} />
                  Ver y comprar
                </Link>
              )}

              {canPersonalize && item.designId && (
                <Link
                  to={`/configurator/franela?design=${item.designId}`}
                  className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 font-bold text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
                  style={{ backgroundColor: 'var(--vibrant-orange)' }}
                >
                  <Palette size={18} />
                  Personalizar en 3D
                </Link>
              )}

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

            {!canPersonalize && (
              <p className="mt-4 text-sm text-muted-foreground">
                Este diseño todavía no está disponible para personalizar en 3D. Consúltanos y te
                decimos qué podemos hacer con él.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Registrar la ruta en `App.tsx`**

Añade el import lazy:

```tsx
const CatalogDetailPage   = lazyPage(() => import('./pages/CatalogDetailPage'),   'CatalogDetailPage');
```

Y la ruta, justo después de `/catalogo`:

```tsx
              <Route path="/catalogo/:slug" element={
                <ConsumerLayout><CatalogDetailPage /></ConsumerLayout>
              } />
```

- [ ] **Step 3: Verificar que el 404 sigue al final**

```bash
grep -n 'path="\*"' src/app/App.tsx
```

Expected: la línea del comodín aparece **después** de `/catalogo/:slug`. Si no, muévela: React Router evalúa las rutas en orden, y un `*` anterior se tragaría `/catalogo/:slug`.

- [ ] **Step 4: Hacer que el configurador acepte `?design=`**

Para que el CTA (c) funcione, `ConfiguratorWorkspace` debe leer el query param y aplicar el diseño.

En `src/app/components/ConfiguratorWorkspace.tsx`, importa `useSearchParams` de `react-router-dom` y `useDesignLibrary`, y añade un efecto que aplique el diseño cuando el param está presente:

```tsx
import { useSearchParams } from 'react-router-dom';
import { useDesignLibrary } from '../hooks/useDesignLibrary';
```

```tsx
  // Load a design passed via ?design=<saved_design_id> (the catalog's
  // "Personalizar en 3D" CTA). The design is applied once, when it loads.
  const [searchParams] = useSearchParams();
  const designParam = searchParams.get('design');
  const { designs, applyDesign } = useDesignLibrary();
  const appliedDesignRef = useRef<string | null>(null);

  useEffect(() => {
    if (!designParam || appliedDesignRef.current === designParam) return;
    const match = designs.find((d) => d.id === designParam);
    if (!match) return;
    appliedDesignRef.current = designParam;
    applyDesign(match);
  }, [designParam, designs, applyDesign]);
```

Verifica que `useRef` ya está importado en el archivo; si no, añádelo a la importación de React.

**Nota:** `useDesignLibrary` requiere un usuario autenticado (su `refresh` sale temprano sin `authUser`, `useDesignLibrary.ts:100-102`). El CTA (c) ya está condicionado a `authUser` en la página de detalle, así que el flujo es coherente.

- [ ] **Step 5: Verificar**

```bash
npm run typecheck
npm run build
```

Expected: ambos pasan.

```bash
npm run dev
```

Navega a `http://localhost:5173/catalogo`, abre un design y comprueba:
- El botón "Consultar por WhatsApp" aparece siempre.
- "Ver y comprar" aparece solo si el design tiene `productId`.
- "Personalizar en 3D" aparece solo si tiene `designId` y hay sesión iniciada.
- Un slug inexistente (`/catalogo/no-existe`) muestra el estado "No encontramos ese diseño", no la página 404.

- [ ] **Step 6: Commit**

```bash
git add src/app/pages/CatalogDetailPage.tsx src/app/App.tsx src/app/components/ConfiguratorWorkspace.tsx
git commit -m "feat(catalog): adds the design detail page with three CTAs

Each CTA appears only when its data exists: buy links to the product,
personalise links to the configurator with ?design=<saved_design_id>, and
WhatsApp is always present as the fallback for designs without flat
artwork. A design that cannot be personalised says so instead of showing
a button that would fail.

The configurator now reads ?design= and applies the design through the
existing applyDesign path."
```

---

## Task 10: Sembrar el catálogo y verificar en vivo

**Files:**
- Create: `scripts/seed-catalog.mjs`
- Modify: `catalog-items.navidad.json` (generado)

**Interfaces:**
- Consumes: `catalog-items.navidad.json` (Task 3), la service-role key de Supabase.
- Produce: filas en `catalog_items` con `is_public = true`.

- [ ] **Step 1: Escribir el script de seed**

`scripts/seed-catalog.mjs`:

```js
#!/usr/bin/env node
/**
 * Seed catalog_items from the ingestion manifest.
 *
 * Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.
 * The service-role key bypasses RLS, which is what makes the write possible;
 * it is never read from a file and never committed.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-catalog.mjs
 */
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

const MANIFEST_PATH = 'catalog-items.navidad.json';

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }

  const raw = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  if (!Array.isArray(raw) || raw.length === 0) {
    console.error(`Manifest ${MANIFEST_PATH} is empty`);
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Find the public Navidad folder.
  const { data: folder, error: folderError } = await supabase
    .from('design_folders')
    .select('id')
    .eq('slug', 'navidad')
    .eq('is_public', true)
    .maybeSingle();
  if (folderError) throw folderError;
  if (!folder) {
    console.error('No public folder with slug "navidad". Create it first (Task 2, Step 4).');
    process.exit(1);
  }

  // Upsert by slug so re-running updates instead of duplicating.
  // mockup_url / artwork_url guardan la CLAVE RELATIVA (`na/<slug>.<ext>`),
  // no una URL absoluta: el dominio se decide en el despliegue con
  // VITE_CATALOG_ASSET_BASE y la capa de datos (Task 5) lo resuelve.
  const rows = raw.map((entry) => ({
    folder_id: folder.id,
    slug: entry.slug,
    title: entry.title,
    artwork_url: entry.artwork_url ?? null,
    mockup_url: entry.mockup_url,
    product_id: entry.product_id ?? null,
    design_id: entry.design_id ?? null,
    price_cents: entry.price_cents ?? null,
    sizes: entry.sizes ?? null,
    sort_order: entry.sort_order ?? 0,
    is_public: entry.is_public ?? true,
  }));

  const { error } = await supabase
    .from('catalog_items')
    .upsert(rows, { onConflict: 'slug' });
  if (error) throw error;

  console.log(`Seeded ${rows.length} catalog items.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Ejecutar el seed**

```bash
cd /Users/august/Dev/personal/cyf/cyf-3d
SUPABASE_URL="$VITE_SUPABASE_URL" SUPABASE_SERVICE_ROLE_KEY="$SUPABASE_SERVICE_ROLE_KEY" \
  node scripts/seed-catalog.mjs
```

Expected: "Seeded 292 catalog items."

- [ ] **Step 3: Verificar la lectura anónima**

```bash
curl -s "$VITE_SUPABASE_URL/rest/v1/catalog_items?is_public=eq.true&select=slug,mockup_url&limit=3" \
  -H "apikey: $VITE_SUPABASE_PUBLISHABLE_KEY"
```

Expected: tres filas con `slug` y `mockup_url`.

- [ ] **Step 4: Verificar que la RLS bloquea los no públicos**

```bash
curl -s "$VITE_SUPABASE_URL/rest/v1/catalog_items?is_public=eq.false&select=slug" \
  -H "apikey: $VITE_SUPABASE_PUBLISHABLE_KEY"
```

Expected: `[]`.

- [ ] **Step 5: Comprobar la app en local**

```bash
npm run dev
```

Abre `http://localhost:5173/catalogo`. Ahora debe verse la retícula con los 292 designs, las imágenes cargando desde R2, y el badge "Personalizable" solo en los que tengan arte.

- [ ] **Step 6: Commit**

```bash
git add scripts/seed-catalog.mjs catalog-items.navidad.json
git commit -m "feat(catalog): adds the catalog seed script and the Navidad manifest

Seeds catalog_items from the ingestion manifest, upserting by slug so
re-running updates instead of duplicating. The service-role key comes
from the environment and is never committed.

The manifest holds 292 unique designs with their R2 mockup URLs. Titles
are derived from the source filename because the Telegram filenames carry
no descriptive text; the admin can rename them from the panel."
```

---

## Verificación global (después de la Task 10)

```bash
npm run typecheck     # 0 errores
npm run test          # 11 tests pasan
npm run build         # ✓ built
```

**Manual, en el navegador, a 1440 / 1024 / 768 / 390 px:**
- `/catalogo` — la retícula no desborda; las tarjetas con mockup 1:1 y 4:5 se ven bien.
- `/catalogo/:slug` — los tres CTAs aparecen según los datos.
- `/ruta-inexistente` — la página 404.
- `/`, `/product/:id`, `/checkout`, `/juntos-a-seul`, `/configurator/_` — siguen funcionando.

**Backend:**
- `GET /rest/v1/catalog_items?is_public=eq.true` con la anon key devuelve filas.
- La misma consulta con `is_public=eq.false` devuelve `[]`.

**R2:**
- `wrangler r2 bucket list` muestra `cyf-catalog`.
- `wrangler r2 object get cyf-catalog/catalog/na/navidad-26389.jpg --remote --file /dev/null`
  termina con "Download complete." (código 0), lo que prueba que el objeto
  está en el bucket remoto. (En wrangler 4 no existe `r2 object list`; bajo
  `r2 object` solo hay `get`, `put` y `delete`.)
- La primera imagen de la retícula carga con HTTP 200.

---

## Fuera de alcance

- Rotar las credenciales de Supabase expuestas en `docs/` (D8).
- Actualizar `.GCC/` (D9) y el README (D10).
- Arreglar los 2 CTAs muertos del `HeroSection` (D11).
- `loading="lazy"` global, más allá del catálogo (D12).
- Emparejar automáticamente mockup ↔ arte plano para los ~25 designs que sí tienen PNG.
- Sembrar los ~267 designs que solo tienen mockup en `products` para el CTA de compra.
- La publicación en Vercel (la hace el usuario).

