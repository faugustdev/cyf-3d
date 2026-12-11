# Estructura del bucket y lectura automática de etiquetas — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el catálogo de CYF lea sus etiquetas y sus rutas directamente de las carpetas del bucket de R2, con fotos de venta y arte plano en dos raíces y sin que nadie escriba una etiqueta a mano.

**Architecture:** El bucket `cyf-catalog` tiene dos raíces: `catalog/<catálogo>/<etiqueta>/` (fotos de venta) y `art/<catálogo>/<etiqueta>/` (arte plano). El **nombre de la carpeta es la etiqueta** y **la raíz dice el tipo de fichero**. El Worker `cyf-r2-labels` lista las dos raíces con su binding de R2 y devuelve el árbol; la web lo lee con `VITE_R2_LABELS_URL` y lo aplica encima de lo que trae Supabase. La base de datos guarda la misma información como respaldo y se reescribe con claves completas.

**Tech Stack:** Node.js (scripts `.mjs`), Cloudflare Workers (TypeScript), React 19 + TypeScript + Vite + Tailwind 4, Supabase (Postgres), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-estructura-r2-etiquetas-design.md` (aprobado por el usuario el 2026-12-09)

**Estado (2026-12-11):** las tareas 1 a 6 están ejecutadas, commiteadas y pasadas por la revisión final (sus cuatro arreglos también están commiteados). De la tarea 7 quedan los pasos 1, 3 y 4, que dependen de que el usuario mueva el fichero del arte plano en el panel de R2. Las decisiones que se tomaron al ejecutar están en los comentarios de los commits y en el registro de la ejecución.

## Global Constraints

- **Idioma:** todo el código, los comentarios, los mensajes de error y el copy en español. Los identificadores en inglés.
- **Nadie escribe en el bucket.** Ninguna tarea de este plan sube, borra ni mueve objetos de R2. `scripts/ingest-navidad.mjs` conserva su código de subida, pero desde el arreglo de la revisión final **solo sube si se le pasa `--subir`**: sin ese flag reescribe el manifiesto y nada más, y `--subir --dry-run` tampoco sube. `--limpiar-obsoletos`, que borra, solo actúa junto a `--subir` y no se usa.
- **Rutas en la base de datos = clave completa relativa a la raíz del bucket**: `catalog/navidad/<etiqueta>/<fichero>` y `art/navidad/<etiqueta>/<fichero>`. Nunca relativas a `catalog/`.
- **El tipo de fichero lo decide la raíz, no la extensión.** Un PNG en `catalog/` es una foto de venta.
- **El emparejamiento foto↔arte es por id de design**, id = número al final del nombre; si no hay número, el slug es `<catálogo>-<nombre normalizado>`.
- **El slug de un design es `<catálogo>-<id>`** (p. ej. `navidad-26389`) y es el mismo en las dos raíces.
- **Ningún fichero se borra ni se renombra en el bucket.**
- **Límite de 500 líneas por fichero.** Interfaces públicas tipadas. `throw new Error(...)` explícito; nunca `catch {}` mudo; nunca `any` sin justificación.
- **Colores y tipografía:** solo tokens de `src/styles/theme.css`; la fuente es Urbanist y no se añade ninguna otra.
- **Gates de cada tarea:** `npm run typecheck` (es `tsc --noEmit`), `npm test` (vitest) y `npm run build` en verde antes de commitear.

## Review Focus

- **Un PNG en `catalog/` es una foto de venta, no arte plano.** Una persona que suba una foto exportada en PNG espera verla en la card, no en el maquetador.
- **El arte subido con un nombre distinto al de su foto se empareja igual y avisa.** El estudio nombra los ficheros como quiere; el sistema no puede dejar el arte huérfano por un nombre.
- **Un fichero en `art/` sin su foto en `catalog/` no rompe la web.** Es un estado normal mientras el estudio sube por partes: aviso, no error.
- **Dos fotos del mismo design en `catalog/`** (la JPG y la PNG que quedaron subidas): gana la JPG y el sistema avisa. Hasta que el usuario mueva el PNG, el arte plano de ese design sigue encontrándose **mientras el Worker no esté desplegado** (la web cae a la base de datos); con el Worker activo ese PNG es una segunda foto y el arte desaparece de la web hasta que se mueva. Por eso el orden de la transición (§5.1 del spec) manda moverlo antes de desplegar el Worker.
- **Si el Worker no responde o devuelve un listado vacío, la web cae a `catalog_items.label` y las imágenes se ven igual** (ninguna URL rota).

---

## Mapa de ficheros

| Fichero | Responsabilidad |
|---|---|
| `scripts/lib/catalog-layout.mjs` | Parser canónico: raíces `catalog/` y `art/`, emparejamiento por id, slug, avisos. Lo comparten la ingesta, el sincronizador y el Worker. |
| `scripts/ingest-navidad.mjs` | Genera el manifiesto y el informe de etiquetas. Escribe en las dos raíces. |
| `scripts/sync-catalog-labels.mjs` | Lee el listado del bucket y lo aplica a `catalog_items`. |
| `scripts/seed-catalog.mjs` | Siembra `catalog_items` desde el manifiesto. |
| `scripts/dev-preview-server.mjs` | Sirve los assets del catálogo en local. |
| `scripts/check-flat-art.mjs` | Extrae el arte plano de un mockup. |
| `workers/r2-labels/src/index.ts` | Worker de solo lectura: lista el bucket y devuelve el árbol. |
| `src/app/lib/catalogAssets.ts` | Resolutor de URLs de los assets del bucket. |
| `src/app/lib/catalog.ts` | Capa de datos del catálogo (Supabase → `CatalogItem`). |
| `src/app/lib/r2Labels.ts` | Aplica el listado del Worker sobre un `CatalogItem`. |
| `src/app/hooks/useR2Labels.ts` | Hook que pide el listado una vez y lo comparte. |

---

### Task 1: El parser entiende las dos raíces del bucket

**Files:**
- Modify: `scripts/lib/catalog-layout.mjs`
- Test: `scripts/__tests__/catalog-layout.test.ts`

**Interfaces:**
- Consumes: nada (es la base de todo lo demás).
- Produces:
  - `CATALOG_ROOT = 'catalog'`, `ART_ROOT = 'art'`
  - `parseCatalogKey(key: string): { root: 'catalog'|'art', catalog: string, label: string, kind: 'mockup'|'artwork', slug: string, filename: string, key: string } | null`
  - `groupListingByEtiqueta(objects: { key: string }[]): { catalog: string, label: string, slug: string, mockupKey: string | null, artworkKey: string | null }[]`
  - `listingWarnings(objects: { key: string }[]): { code: 'arte-sin-foto'|'doble-foto'|'nombre-distinto', key: string, slug: string }[]`
  - `buildCatalogKey({ root, catalog, label, filename }): string`
  - Se conservan: `designIdFromFilename`, `designSlug`, `baseName`, `extensionOf`, `slugifyLabel`, `legacyKeys`.

- [x] **Step 1: Escribe los tests que fallan**

En `scripts/__tests__/catalog-layout.test.ts`, sustituye el bloque `describe('parseCatalogKey')` por:

```ts
describe('parseCatalogKey', () => {
  it('descompone una foto de venta', () => {
    const parsed = parseCatalogKey('catalog/navidad/santa-claus/navidad-26389.jpg');

    expect(parsed).toEqual({
      root: 'catalog',
      catalog: 'navidad',
      label: 'santa-claus',
      kind: 'mockup',
      slug: 'navidad-26389',
      filename: 'navidad-26389.jpg',
      key: 'catalog/navidad/santa-claus/navidad-26389.jpg',
    });
  });

  it('descompone un arte plano', () => {
    const parsed = parseCatalogKey('art/navidad/santa-claus/navidad-26389.png');

    expect(parsed?.root).toBe('art');
    expect(parsed?.kind).toBe('artwork');
    expect(parsed?.label).toBe('santa-claus');
    expect(parsed?.slug).toBe('navidad-26389');
  });

  it('la raiz decide el tipo, no la extension', () => {
    // Un PNG en catalog/ es una foto de venta: la extension no dice nada.
    expect(parseCatalogKey('catalog/navidad/santa-claus/navidad-26389.png')?.kind).toBe('mockup');
    // Y un JPG en art/ es arte plano.
    expect(parseCatalogKey('art/navidad/santa-claus/navidad-26389.jpg')?.kind).toBe('artwork');
  });

  it('empareja foto y arte aunque no se llamen igual', () => {
    const foto = parseCatalogKey('catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg');
    const arte = parseCatalogKey('art/navidad/santa-claus/26389.png');

    expect(foto?.slug).toBe('navidad-26389');
    expect(arte?.slug).toBe('navidad-26389');
  });

  it('ignora las claves que no siguen la convencion', () => {
    expect(parseCatalogKey('catalog/na/navidad-26389.jpg')).toBeNull();
    expect(parseCatalogKey('catalog/art/navidad-26389.png')).toBeNull();
    expect(parseCatalogKey('catalog/navidad/santa-claus')).toBeNull();
    expect(parseCatalogKey('public/campaign/hero.jpg')).toBeNull();
    expect(parseCatalogKey('')).toBeNull();
  });
});
```

Añade además:

```ts
describe('listingWarnings', () => {
  it('avisa de un arte sin foto', () => {
    expect(
      listingWarnings([{ key: 'art/navidad/santa-claus/navidad-26389.png' }]),
    ).toEqual([
      {
        code: 'arte-sin-foto',
        key: 'art/navidad/santa-claus/navidad-26389.png',
        slug: 'navidad-26389',
      },
    ]);
  });

  it('avisa de dos fotos del mismo design', () => {
    const avisos = listingWarnings([
      { key: 'catalog/navidad/star-wars/navidad-26429.jpg' },
      { key: 'catalog/navidad/star-wars/navidad-26429.png' },
    ]);

    expect(avisos.map((a) => a.code)).toContain('doble-foto');
  });

  it('avisa cuando el arte no tiene el mismo nombre que su foto', () => {
    const avisos = listingWarnings([
      { key: 'catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg' },
      { key: 'art/navidad/santa-claus/26389.png' },
    ]);

    expect(avisos.map((a) => a.code)).toContain('nombre-distinto');
  });

  it('no avisa cuando todo cuadra', () => {
    expect(
      listingWarnings([
        { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
        { key: 'art/navidad/santa-claus/navidad-26389.png' },
      ]),
    ).toEqual([]);
  });
});
```

- [x] **Step 2: Ejecuta los tests y comprueba que fallan**

Run: `npm test -- scripts/__tests__/catalog-layout.test.ts`
Expected: FAIL — `parseCatalogKey` devuelve `root: undefined` y `listingWarnings` no existe (`listingWarnings is not a function`).

- [x] **Step 3: Implementa las dos raíces en `scripts/lib/catalog-layout.mjs`**

Sustituye `ARTWORK_SUBDIR` por:

```js
/** Raíz del bucket con las fotos de venta. */
export const CATALOG_ROOT = 'catalog';

/** Raíz del bucket con el arte plano imprimible. */
export const ART_ROOT = 'art';

/** Extensiones que son fotos de venta: solo se usan para desempatar. */
const PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.webp', '.avif']);
```

`parseCatalogKey` decide el tipo **por la raíz**:

```js
export function parseCatalogKey(key) {
  const raw = String(key ?? '').replace(/^\/+/, '');
  const parts = raw.split('/').filter(Boolean);
  if (parts.length < 4) return null;

  const [root, catalog, label, filename] = parts;
  if (root !== CATALOG_ROOT && root !== ART_ROOT) return null;
  if (!filename) return null;

  return {
    root,
    catalog,
    label,
    kind: root === ART_ROOT ? 'artwork' : 'mockup',
    slug: designSlug(catalog, filename),
    filename,
    key: raw,
  };
}
```

`groupListingByEtiqueta` agrupa por **slug**, cruzando las dos raíces:

```js
export function groupListingByEtiqueta(objects) {
  const bySlug = new Map();

  for (const object of objects ?? []) {
    const parsed = parseCatalogKey(object?.key);
    if (!parsed) continue;
    const id = `${parsed.catalog}/${parsed.label}/${parsed.slug}`;
    const entry = bySlug.get(id) ?? {
      catalog: parsed.catalog,
      label: parsed.label,
      slug: parsed.slug,
      mockupKey: null,
      artworkKey: null,
    };
    if (parsed.kind === 'artwork') {
      entry.artworkKey = parsed.key;
    } else {
      entry.mockupKey = elegirFotoDeVenta(entry.mockupKey, parsed.key);
    }
    bySlug.set(id, entry);
  }

  return [...bySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}
```

Con el desempate (una foto de venta gana a la otra; si ninguna es foto, gana la alfabética):

```js
/**
 * Elige la foto de venta cuando hay dos ficheros del mismo design.
 *
 * Hoy es el caso del arte plano que quedo subido en la raiz de las fotos:
 * gana la foto (jpg/jpeg/webp/avif) y el PNG se descarta como foto.
 */
function elegirFotoDeVenta(actual, candidato) {
  if (!actual) return candidato;
  const actualEsFoto = PHOTO_EXTENSIONS.has(extensionOf(baseName(actual)));
  const candidatoEsFoto = PHOTO_EXTENSIONS.has(extensionOf(baseName(candidato)));
  if (actualEsFoto !== candidatoEsFoto) return actualEsFoto ? actual : candidato;
  return actual < candidato ? actual : candidato;
}
```

`buildCatalogKey` construye en la raíz que le digan:

```js
export function buildCatalogKey({ root, catalog, label, filename }) {
  return `${root}/${catalog}/${label}/${filename}`;
}
```

`listingWarnings` devuelve los tres avisos:

```js
export function listingWarnings(objects) {
  const avisos = [];
  const objetos = (objects ?? []).map((o) => parseCatalogKey(o?.key)).filter(Boolean);

  // Una sola foto de venta por design: se cuentan antes de agrupar.
  const fotosPorDesign = new Map();
  for (const parsed of objetos) {
    if (parsed.kind !== 'mockup') continue;
    const id = `${parsed.catalog}/${parsed.label}/${parsed.slug}`;
    fotosPorDesign.set(id, [...(fotosPorDesign.get(id) ?? []), parsed]);
  }
  for (const fotos of fotosPorDesign.values()) {
    if (fotos.length > 1) {
      for (const foto of fotos) {
        avisos.push({ code: 'doble-foto', key: foto.key, slug: foto.slug });
      }
    }
  }

  // Y luego los avisos del emparejamiento.
  for (const entry of groupListingByEtiqueta(objects ?? [])) {
    if (entry.artworkKey && !entry.mockupKey) {
      avisos.push({ code: 'arte-sin-foto', key: entry.artworkKey, slug: entry.slug });
      continue;
    }
    if (entry.artworkKey && entry.mockupKey) {
      // Mismo id pero distinto nombre: el emparejamiento es por id, pero el
      // desajuste se ve.
      if (baseName(entry.mockupKey) !== baseName(entry.artworkKey)) {
        avisos.push({ code: 'nombre-distinto', key: entry.artworkKey, slug: entry.slug });
      }
    }
  }

  return avisos;
}
```

- [x] **Step 4: Ejecuta los tests y comprueba que pasan**

Run: `npm test -- scripts/__tests__/catalog-layout.test.ts`
Expected: PASS (los 21 tests anteriores más los nuevos).

- [x] **Step 5: Commitea**

```bash
git add scripts/lib/catalog-layout.mjs scripts/__tests__/catalog-layout.test.ts
git commit -m "feat(catalogo): el parser entiende las dos raices del bucket

La raiz decide si un fichero es foto de venta (catalog/) o arte plano
(art/): la extension no dice nada, porque una foto puede ser PNG. El
emparejamiento foto<->arte es por id de design, no por nombre exacto, para
que el nombre con que lo suba el estudio no importe."
```

---

### Task 2: La ingesta escribe fotos y arte en sus raíces

**Files:**
- Modify: `scripts/ingest-navidad.mjs`
- Test: `scripts/__tests__/ingest-navidad.test.ts`

**Interfaces:**
- Consumes: `designSlug(catalog, filename)` y `buildCatalogKey({ root, catalog, label, filename })` de Task 1.
- Produces: el manifiesto `catalog-items.navidad.json` con `mockup_url` y `artwork_url` = **claves completas** (`catalog/navidad/<etiqueta>/<fichero>` y `art/navidad/<etiqueta>/<fichero>`).

- [x] **Step 1: Escribe el test que falla**

En `scripts/__tests__/ingest-navidad.test.ts`, el test «sube con --remote...» comprueba hoy `argv.slice(0, 4)`. Sustitúyelo por:

```ts
// Las dos claves van a su raiz: la foto a catalog/ y el arte a art/.
expect(argv).toContain('cyf-catalog/catalog/navidad/santa-claus/navidad-26389.jpg');
expect(argv).toContain('cyf-catalog/art/navidad/santa-claus/navidad-26389.png');
```

Y en el test que escribe el manifiesto, cambia la expectativa de `artwork_url`:

```ts
expect(manifest[0].artwork_url).toBe('art/navidad/santa-claus/navidad-26389.png');
expect(manifest[0].mockup_url).toBe('catalog/navidad/santa-claus/navidad-26389.jpg');
```

- [x] **Step 2: Ejecuta el test y comprueba que falla**

Run: `npm test -- scripts/__tests__/ingest-navidad.test.ts`
Expected: FAIL — las rutas son `navidad/santa-claus/...` y `navidad/santa-claus/art/...`.

- [x] **Step 3: Cambia la construcción de claves en `scripts/ingest-navidad.mjs`**

En el bucle que arma `entries`, sustituye el cálculo de `key`, `assetKey` y las rutas de arte por:

```js
      // El mockup va a catalog/ y el arte a art/: la raiz dice el tipo.
      const mockupKey = buildCatalogKey({
        root: CATALOG_ROOT,
        catalog,
        label,
        filename: `${slug}${ext}`,
      });
      // El arte plano se llama como su foto (misma base, distinta extension):
      // el par se ve de un vistazo en el panel y el emparejamiento es exacto.
      const artworkKey = artwork
        ? buildCatalogKey({
            root: ART_ROOT,
            catalog,
            label,
            filename: `${slug}.png`,
          })
        : null;
```

y en el objeto `entries`:

```js
        mockup_key: mockupKey,
        mockup_url: mockupKey,
        artwork_url: artworkKey,
        artwork_key: artworkKey,
```

Importa arriba:

```js
import { ART_ROOT, CATALOG_ROOT, buildCatalogKey, designSlug } from './lib/catalog-layout.mjs';
```

(Las constantes locales `CATALOG_PREFIX` y `ARTWORK_SUBDIR` de la cabecera se eliminan: ahora la raíz vive en el parser.)

Actualiza también el docblock de la cabecera del script para que describa las dos raíces.

- [x] **Step 4: Ejecuta los tests y comprueba que pasan**

Run: `npm test -- scripts/__tests__/ingest-navidad.test.ts`
Expected: PASS (28 tests).

- [x] **Step 5: Commitea**

```bash
git add scripts/ingest-navidad.mjs scripts/__tests__/ingest-navidad.test.ts
git commit -m "feat(catalogo): la ingesta escribe la foto en catalog/ y el arte en art/

El manifiesto guarda la clave completa de cada fichero, relativa a la raiz del
bucket: catalog/navidad/<etiqueta>/<fichero> y art/navidad/<etiqueta>/<fichero>.
El arte plano se llama como su foto."
```

---

### Task 3: El sincronizador guarda claves completas y avisa

**Files:**
- Modify: `scripts/sync-catalog-labels.mjs`
- Test: `scripts/__tests__/sync-catalog-labels.test.ts` (nuevo)

**Interfaces:**
- Consumes: `groupListingByEtiqueta`, `listingWarnings`, `legacyKeys` de Task 1.
- Produces:
  - `toRelativeKey` **desaparece**: la clave del bucket ya es la ruta relativa a su raíz, así que se usa tal cual.
  - `normalizeListing(payload: unknown): { key: string }[]` — acepta el JSON del Worker, un array de claves, un array de objetos con `key` y un array de entradas del manifiesto. **Cambio:** una entrada del manifiesto aporta la clave `mockup_url` y `artwork_url` **tal cual**, sin anteponer `catalog/`.
  - `listWithS3({ bucket, accessKeyId, secretAccessKey, accountId }): Promise<{ key: string }[]>` — **cambia de firma**: ya no recibe `prefix`; lista las dos raíces (`catalog/` y `art/`) y concatena.

- [x] **Step 1: Escribe el test que falla**

Crea `scripts/__tests__/sync-catalog-labels.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { normalizeListing } from '../sync-catalog-labels.mjs';

describe('normalizeListing', () => {
  it('acepta el arbol del Worker', () => {
    const listing = normalizeListing({
      tree: [
        {
          catalog: 'navidad',
          label: 'santa-claus',
          slug: 'navidad-26389',
          mockupKey: 'catalog/navidad/santa-claus/navidad-26389.jpg',
          artworkKey: 'art/navidad/santa-claus/navidad-26389.png',
        },
      ],
    });

    expect(listing).toEqual([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
      { key: 'art/navidad/santa-claus/navidad-26389.png' },
    ]);
  });

  it('acepta una entrada del manifiesto sin anteponer catalog/', () => {
    const listing = normalizeListing([
      {
        slug: 'navidad-26389',
        mockup_url: 'catalog/navidad/santa-claus/navidad-26389.jpg',
        artwork_url: 'art/navidad/santa-claus/navidad-26389.png',
      },
    ]);

    expect(listing.map((o) => o.key)).toEqual([
      'catalog/navidad/santa-claus/navidad-26389.jpg',
      'art/navidad/santa-claus/navidad-26389.png',
    ]);
  });

  it('acepta un array de cadenas', () => {
    expect(normalizeListing(['catalog/navidad/santa-claus/navidad-26389.jpg'])).toEqual([
      { key: 'catalog/navidad/santa-claus/navidad-26389.jpg' },
    ]);
  });
});
```

- [x] **Step 2: Ejecuta el test y comprueba que falla**

Run: `npm test -- scripts/__tests__/sync-catalog-labels.test.ts`
Expected: FAIL — la entrada del manifiesto devuelve `catalog/catalog/navidad/...` porque hoy se le antepone `catalog/`.

- [x] **Step 3: Corrige `scripts/sync-catalog-labels.mjs`**

**Borra `toRelativeKey`**: la clave del bucket ya es la ruta relativa a su raíz
(las dos raíces vienen dentro de la clave), así que no hay que quitarle nada.
En `normalizeListing`, la rama del manifiesto pasa a:

```js
      if (item?.mockup_url) {
        return [
          { key: item.mockup_url },
          ...(item.artwork_url ? [{ key: item.artwork_url }] : []),
        ];
      }
```

En `listWithS3`, quita el parámetro `prefix` y lista las dos raíces:

```js
export async function listWithS3({ bucket, accessKeyId, secretAccessKey, accountId }) {
  const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
  const objects = [];

  for (const prefix of ['catalog/', 'art/']) {
    let continuationToken;
    do {
      const params = new URLSearchParams({ 'list-type': '2', prefix, 'max-keys': '1000' });
      if (continuationToken) params.set('continuation-token', continuationToken);
      const url = `${endpoint}/${bucket}?${params.toString()}`;
      const headers = signS3(
        'GET',
        url,
        { host: new URL(url).host, 'x-amz-content-sha256': createHash('sha256').update('').digest('hex') },
        '',
        { accessKeyId, secretAccessKey, region: 'auto' },
      );
      const response = await fetch(url, { headers });
      if (!response.ok) {
        throw new Error(`La API S3 de R2 respondió ${response.status}: ${await response.text()}`);
      }
      const xml = await response.text();
      for (const match of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) objects.push({ key: match[1] });
      continuationToken = /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1];
    } while (continuationToken);
  }

  return objects;
}
```

Y en la llamada a `listWithS3` se quita el argumento `prefix`.

En el bucle que actualiza `catalog_items`, escribe las claves completas:

```js
      .update({
        label: entry.label,
        mockup_url: entry.mockupKey ?? undefined,
        artwork_url: entry.artworkKey ?? null,
      })
```

Y añade al final del `main()` la impresión de los avisos:

```js
  const avisos = listingWarnings(objects);
  for (const aviso of avisos) {
    console.warn(`[sync-catalog-labels] ${aviso.code}: ${aviso.key}`);
  }
```

Importa `listingWarnings` junto a los otros del parser.

- [x] **Step 4: Ejecuta los tests y comprueba que pasan**

Run: `npm test -- scripts/__tests__/sync-catalog-labels.test.ts`
Expected: PASS (3 tests).

- [x] **Step 5: Commitea**

```bash
git add scripts/sync-catalog-labels.mjs scripts/__tests__/sync-catalog-labels.test.ts
git commit -m "feat(catalogo): el sincronizador guarda la clave completa y avisa

catalog_items.mockup_url y artwork_url pasan a guardar la clave del bucket
relativa a su raiz (catalog/... y art/...), no una ruta relativa a catalog/.
El sincronizador lista las dos raices y avisa de los desajustes."
```

---

### Task 4: El Worker lista las dos raíces y devuelve avisos

**Files:**
- Modify: `workers/r2-labels/src/index.ts`

**Interfaces:**
- Consumes: `groupListingByEtiqueta`, `listingWarnings`, `legacyKeys` de Task 1.
- Produces: `GET /` → `{ count: number, tree: DesignEntry[], warnings: Warning[] }`. **Se elimina el parámetro `prefix`.**

- [x] **Step 1: Cambia el Worker**

En `workers/r2-labels/src/index.ts`:

```ts
import {
  groupListingByEtiqueta,
  legacyKeys,
  listingWarnings,
} from '../../../scripts/lib/catalog-layout.mjs';

/** Las dos raices del bucket: fotos de venta y arte plano. */
const ROOTS = ['catalog/', 'art/'];
```

Y el `fetch`:

```ts
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const objects = await listAllRoots(env.CATALOG);

    const body = {
      count: objects.length,
      tree: groupListingByEtiqueta(objects),
      warnings: listingWarnings(objects),
      legacy: legacyKeys(objects),
    };

    return new Response(JSON.stringify(body, null, 2), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, HEAD',
        'cache-control': 'no-store',
      },
    });
  },
};
```

Con el listado de las dos raíces:

```ts
/**
 * Lista el bucket entero: las dos raices del catalogo.
 *
 * @param bucket Bucket de R2.
 * @returns Todos los objetos del catalogo.
 */
async function listAllRoots(bucket: R2Bucket): Promise<R2Object[]> {
  const objects: R2Object[] = [];
  for (const prefix of ROOTS) {
    objects.push(...(await listAll(bucket, prefix)));
  }
  return objects;
}
```

Actualiza el docblock de la cabecera del Worker para describir las dos raíces y el campo `warnings`.

- [x] **Step 2: Comprueba que el Worker empaqueta**

Run:
```bash
export TMPDIR="$PWD/.preview/tmp" && export WRANGLER_LOG_PATH="$PWD/.preview/wrangler-logs"
npx wrangler deploy --config workers/r2-labels/wrangler.toml --dry-run --outdir .preview/tmp/wtest-out
```
Expected: `Total Upload: ... KiB` y código 0. **No despliegues**: el token de la cuenta no tiene permisos de Workers y el despliegue depende de una credencial que crea el usuario.

- [x] **Step 3: Verifica que el typecheck pasa**

Run: `npm run typecheck`
Expected: sin errores (el Worker compila con `tsc --noEmit` a través del `include` del proyecto; si el `tsconfig` no lo cubre, ejecútalo con `npx tsc --noEmit workers/r2-labels/src/index.ts` y anota el resultado).

- [x] **Step 4: Commitea**

```bash
git add workers/r2-labels/src/index.ts
git commit -m "feat(worker): el listado de R2 cubre las dos raices y avisa

El Worker lista catalog/ (fotos de venta) y art/ (arte plano), devuelve el
arbol emparejado por design y un array de avisos. Se elimina el parametro
prefix: con dos raices un prefijo unico ya no describe el bucket."
```

---

### Task 5: Un resolutor único de URLs

**Files:**
- Modify: `src/app/lib/catalogAssets.ts`
- Modify: `src/app/lib/catalog.ts`
- Modify: `src/app/lib/r2Labels.ts`
- Test: `src/app/lib/catalogAssets.test.ts`, `src/app/lib/r2Labels.test.ts`, `src/app/lib/catalog.test.ts`

**Interfaces:**
- Consumes: nada de las tareas anteriores (es la capa de la web).
- Produces:
  - `bucketAsset(key: string): string` en `src/app/lib/catalogAssets.ts` — URL absoluta de una clave del bucket.
  - `catalogAsset` **desaparece**: se sustituye por `bucketAsset` en todas las llamadas.
  - `applyR2Design(item: CatalogItem, designs: R2DesignMap | null): CatalogItem` — ahora devuelve **URLs absolutas**.

- [x] **Step 1: Escribe los tests que fallan**

En `src/app/lib/catalogAssets.test.ts`, sustituye el bloque `describe('catalogAsset')` por:

```ts
describe('bucketAsset', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('resuelve una clave de la raiz de fotos', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    expect(bucketAsset('catalog/navidad/santa-claus/navidad-26389.jpg')).toBe(
      'https://cdn.cyfcustom.site/catalog/navidad/santa-claus/navidad-26389.jpg',
    );
  });

  it('resuelve una clave de la raiz de arte plano', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    expect(bucketAsset('art/navidad/santa-claus/navidad-26389.png')).toBe(
      'https://cdn.cyfcustom.site/art/navidad/santa-claus/navidad-26389.png',
    );
  });

  it('tolera las claves relativas de antes', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    // Las claves viejas no tienen raiz: se asume la de las fotos.
    expect(bucketAsset('navidad/santa-claus/navidad-26389.jpg')).toBe(
      'https://cdn.cyfcustom.site/catalog/navidad/santa-claus/navidad-26389.jpg',
    );
  });

  it('añade la version a la URL cuando esta configurada', async () => {
    vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
    vi.stubEnv('VITE_CATALOG_ASSET_VERSION', '2');
    vi.resetModules();
    const { bucketAsset } = await import('./catalogAssets');

    expect(bucketAsset('catalog/navidad/x.jpg')).toBe(
      'https://cdn.cyfcustom.site/catalog/navidad/x.jpg?v=2',
    );
  });
});
```

En `src/app/lib/r2Labels.test.ts`, el test «manda la etiqueta y las rutas del bucket» pasa a esperar URLs absolutas:

```ts
vi.stubEnv('VITE_CATALOG_ASSET_BASE', 'https://cdn.cyfcustom.site');
vi.resetModules();
const { applyR2Design } = await import('./r2Labels');

expect(applied.mockupUrl).toBe(
  'https://cdn.cyfcustom.site/catalog/navidad/santa-claus/navidad-26389.jpg',
);
expect(applied.artworkUrl).toBe(
  'https://cdn.cyfcustom.site/art/navidad/santa-claus/navidad-26389.png',
);
```

- [x] **Step 2: Ejecuta los tests y comprueba que fallan**

Run: `npm test -- src/app/lib/catalogAssets.test.ts src/app/lib/r2Labels.test.ts`
Expected: FAIL — `bucketAsset` no existe y `applyR2Design` devuelve rutas relativas.

- [x] **Step 3: Implementa `bucketAsset` en `src/app/lib/catalogAssets.ts`**

```ts
/**
 * Raíces del bucket que reconoce el resolutor.
 *
 * Una clave que no empieza por ninguna de las dos es de las viejas (relativa
 * a `catalog/`): se le antepone esa raíz. Así, durante el resincronizado no
 * hay una ventana en la que las imágenes den 404.
 */
const BUCKET_ROOTS = ['catalog/', 'art/'];

/**
 * Devuelve la URL absoluta de una clave del bucket.
 *
 * @param key Clave del bucket (relativa a su raíz).
 * @returns La URL absoluta, con la versión de assets si está configurada.
 */
export function bucketAsset(key: string): string {
  const clean = key.replace(/^\/+/, '');
  const path = BUCKET_ROOTS.some((root) => clean.startsWith(root)) ? clean : `catalog/${clean}`;
  const url = `${CATALOG_ASSET_BASE}/${path}`;
  if (!CATALOG_ASSET_VERSION) return url;
  return `${url}?v=${encodeURIComponent(CATALOG_ASSET_VERSION)}`;
}
```

Borra `catalogAsset` (ya no tiene sentido: el prefijo `catalog/` lo decide la
clave) y actualiza el docblock del fichero.

- [x] **Step 4: Usa `bucketAsset` en `src/app/lib/catalog.ts` y `src/app/lib/r2Labels.ts`**

En `catalog.ts`:

```ts
    artworkUrl: row.artwork_url ? bucketAsset(row.artwork_url) : null,
    mockupUrl: bucketAsset(row.mockup_url),
```

En `r2Labels.ts`, `applyR2Design` resuelve las claves del Worker:

```ts
export function applyR2Design(item: CatalogItem, designs: R2DesignMap | null): CatalogItem {
  if (!designs) return item;
  const design = designs.get(item.slug);
  if (!design) return item;
  return {
    ...item,
    label: design.label,
    mockupUrl: design.mockupUrl ? bucketAsset(design.mockupUrl) : item.mockupUrl,
    artworkUrl: design.artworkUrl ? bucketAsset(design.artworkUrl) : null,
  };
}
```

Y `parseR2Listing` deja de quitar prefijos: la clave del Worker **es** la clave
del bucket, sin transformar.

```ts
    map.set(entry.slug, {
      label: entry.label,
      mockupUrl: entry.mockupKey ?? null,
      artworkUrl: entry.artworkKey ?? null,
    });
```

**Borra `toRelativeKey` de `src/app/lib/r2Labels.ts`** (y su bloque
`describe('toRelativeKey')` en `src/app/lib/r2Labels.test.ts`): la clave ya no
lleva prefijo que quitar.

- [x] **Step 5: Ejecuta los tests y comprueba que pasan**

Run: `npm test`
Expected: PASS (los 13 ficheros de test, más los de `r2Labels`).

Si `src/app/lib/catalog.test.ts` falla, sus fixtures usan rutas viejas: actualízalas a claves completas (`catalog/navidad/...`).

- [x] **Step 6: Commitea**

```bash
git add src/app/lib/catalogAssets.ts src/app/lib/catalog.ts src/app/lib/r2Labels.ts \
  src/app/lib/catalogAssets.test.ts src/app/lib/r2Labels.test.ts src/app/lib/catalog.test.ts
git commit -m "fix(catalogo): un solo resolutor de URLs y el arte plano no rompe la imagen

applyR2Design pisaba la URL absoluta del mockup con la ruta relativa del
Worker: con el Worker desplegado, las imagenes del catalogo se rompian.
Ahora todas las rutas pasan por bucketAsset(), que ademas tolera las claves
viejas para que no haya una ventana de 404 al desplegar."
```

---

### Task 6: El seed y el preview local hablan el mismo idioma

**Files:**
- Modify: `scripts/seed-catalog.mjs`
- Modify: `scripts/dev-preview-server.mjs`
- Modify: `scripts/check-flat-art.mjs`
- Test: `scripts/__tests__/seed-catalog.test.ts`, `scripts/__tests__/dev-preview-server.test.ts`

**Interfaces:**
- Consumes: `designSlug` de Task 1.
- Produces: el seed copia las claves del manifiesto tal cual; el preview local sirve `/art/…` además de `/catalog/…`.

- [x] **Step 1: Escribe el test que falla**

En `scripts/__tests__/seed-catalog.test.ts`, el helper de entrada es `entrada()`
y la función es `toCatalogRow(entry, folderId, categoryIdBySlug)`. Actualiza el
fixture base para que use la clave completa y añade:

```ts
it('copia la clave completa del manifiesto sin tocar la raiz', () => {
  const fila = toCatalogRow(
    entrada({
      mockup_url: 'catalog/navidad/santa-claus/navidad-26389.jpg',
      artwork_url: 'art/navidad/santa-claus/navidad-26389.png',
      label: 'santa-claus',
    }),
    'folder-1',
    CATEGORIAS,
  );

  expect(fila.mockup_url).toBe('catalog/navidad/santa-claus/navidad-26389.jpg');
  expect(fila.artwork_url).toBe('art/navidad/santa-claus/navidad-26389.png');
  expect(fila.label).toBe('santa-claus');
});
```

(El fixture `entrada()` de ese fichero lleva `mockup_url: 'na/navidad-26429.jpg'`:
cámbialo por `catalog/navidad/santa-claus/navidad-26429.jpg` y ajusta la
expectación del primer test.)

- [x] **Step 2: Ejecuta el test y comprueba que falla**

Run: `npm test -- scripts/__tests__/seed-catalog.test.ts`
Expected: FAIL — el seed antepone `catalog/` a las rutas o no copia `artwork_url`/`label`.

- [x] **Step 3: Corrige `scripts/seed-catalog.mjs`**

La fila se construye con las claves del manifiesto tal cual:

```js
    artwork_url: entry.artwork_url ?? null,
    mockup_url: entry.mockup_url,
```

(Quita el comentario de la línea 110 que dice que las rutas son relativas a `catalog/` y pon el nuevo.)

- [x] **Step 4: Sirve `/art/` en `scripts/dev-preview-server.mjs`**

Sustituye el bloque que empieza por `if (url.pathname.startsWith('/catalog/'))` por uno que acepte las dos raíces:

```js
    // ── Assets del catálogo (mismas claves que R2) ─────────────────────────
    const raizCatalogo = ['/catalog/', '/art/'].find((raiz) => url.pathname.startsWith(raiz));
    if (raizCatalogo) {
      const relative = decodeURIComponent(url.pathname.replace(raizCatalogo, ''));
      const target = path.join(args.assets, raizCatalogo.replace(/^\//, '').replace(/\/$/, ''), relative);
      // Sin escapar del directorio de assets.
      if (!target.startsWith(path.join(args.assets, raizCatalogo.replace(/^\//, '').replace(/\/$/, '')))) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      try {
        const info = await stat(target);
        if (!info.isFile()) throw new Error('no es un fichero');
        res.writeHead(200, {
          'Content-Type': target.endsWith('.png') ? 'image/png' : 'image/jpeg',
          'Content-Length': info.size,
          'Cache-Control': 'public, max-age=3600',
        });
        res.end(await readFile(target));
```

Actualiza el docblock de la cabecera del script (`/catalog/na/<slug>.jpg` → `catalog/<catálogo>/<etiqueta>/<slug>.jpg` y `art/<catálogo>/<etiqueta>/<slug>.png`).

- [x] **Step 5: Usa el slug compartido en `scripts/check-flat-art.mjs`**

```js
import { designSlug } from './lib/catalog-layout.mjs';
```

y sustituye `slugFromFilename(file)` por `designSlug('navidad', file)`.

- [x] **Step 6: Ejecuta los tests y comprueba que pasan**

Run: `npm test`
Expected: PASS.

- [x] **Step 7: Commitea**

```bash
git add scripts/seed-catalog.mjs scripts/dev-preview-server.mjs scripts/check-flat-art.mjs \
  scripts/__tests__/seed-catalog.test.ts scripts/__tests__/dev-preview-server.test.ts
git commit -m "feat(catalogo): el seed y el preview local usan las claves completas

El seed copia la clave del manifiesto tal cual y el servidor de preview
sirve tambien /art/, que es donde vive el arte plano."
```

---

### Task 7: La transición, el resincronizado y la verificación

**Files:**
- Modify (datos): `catalog-items.navidad.json`, `catalog-labels.navidad.json` (generados)
- Modify (BD): `catalog_items` (vía el sincronizador, no por código)

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: la base de datos con las claves completas y la web sirviendo las imágenes desde las rutas nuevas.

- [ ] **Step 1: El usuario mueve el fichero del arte plano**

**Con la web de este código ya desplegada y antes de desplegar el Worker.** Mover
`catalog/navidad/star-wars/navidad-26429.png` a
`art/navidad/star-wars/navidad-26429.png` en el panel de R2. Es una única
acción manual del usuario; el plan no escribe en el bucket. El orden completo
está en §5.1 del spec.

- [x] **Step 2: Regenera el manifiesto sin subir nada**

Run:
```bash
export TMPDIR="$PWD/.preview/tmp"
node scripts/ingest-navidad.mjs \
  --src "$HOME/Google Drive/My Drive/JGraficos-Groups/navidad" \
  --art-src "$PWD/.preview/tmp/flatart-src" \
  --mapeo catalog-etiquetas.navidad.json \
  --manifest catalog-items.navidad.json \
  --labels catalog-labels.navidad.json \
  --dry-run
```
Expected: `Wrote catalog-items.navidad.json with 292 entries.` y en el manifiesto
`mockup_url` empieza por `catalog/` y el único `artwork_url` es
`art/navidad/star-wars/navidad-26429.png`.

> El `--dry-run` **no sube nada**: solo reescribe el manifiesto y el informe.

- [ ] **Step 3: Resincroniza la base de datos**

**Antes: la web con este código tiene que estar desplegada** en todo entorno que
sirva el catálogo. Con el resolutor antiguo, las claves completas darían
`…/catalog/catalog/…` y las 292 fotos se romperían.

El listado sale del **bucket real**, no del manifiesto: el manifiesto describe la
carpeta de origen y el mapeo, así que ya dice que el arte está en `art/…` aunque
el fichero no se haya movido. Se lista el bucket solo lectura (la respuesta del
Worker con `--url`, o las claves guardadas en un JSON por la API de Cloudflare),
primero en seco y luego de verdad:

```bash
set -a && . ./.envrc.secrets && set +a
node scripts/sync-catalog-labels.mjs --listing .preview/tmp/listado-bucket.json --dry-run
node scripts/sync-catalog-labels.mjs --listing .preview/tmp/listado-bucket.json
```
Expected: `Designs en el bucket: 292`, ningún aviso, ninguna clave fuera de la
convención, y `Designs actualizados: 292`. El informe del dry run
(`catalog-labels.navidad.json`) tiene que traer el arte en
`art/navidad/star-wars/navidad-26429.png`.

> El sincronizador conserva los avisos y el recuento que ya calculó el Worker:
> hoy el bucket tiene dos fotos del 26429 y el Worker avisaría de `doble-foto`.
> Si el aviso sigue saliendo después de mover el PNG, es que el movimiento no
> llegó.

> Si el usuario ha vuelto a subir las fotos con el nombre del estudio
> (`photo_…_<id>.jpg` en vez de `navidad-<id>.jpg`) **sin quitar las viejas**,
> el bucket pasa a tener dos fotos por design: avisa (`doble-foto`) y gana la
> primera en orden alfabético, que es `navidad-<id>.jpg`, así que las URLs no
> cambian. Las URLs cambian de verdad solo cuando en `catalog/` queda únicamente
> la foto con el nombre del estudio: el sincronizador rehace las rutas, el slug
> no cambia, y hay que subir también `VITE_CATALOG_ASSET_VERSION`, para que las
> URLs nuevas no hereden una entrada de caché vieja.

- [ ] **Step 4: Comprueba la base de datos y que cada clave existe**

Comprueba primero el prefijo (igual que antes):

```bash
set -a && . ./.envrc.secrets && set +a
node -e "
const {createClient}=require('@supabase/supabase-js');
const s=createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
(async()=>{
  const {data}=await s.from('catalog_items').select('slug,label,mockup_url,artwork_url');
  console.log('filas:', data.length, '| con etiqueta:', data.filter(r=>r.label).length);
  console.log('fotos bien:', data.filter(r=>r.mockup_url.startsWith('catalog/')).length);
  console.log('arte:', data.filter(r=>r.artwork_url).map(r=>r.artwork_url).join(', '));
})();
"
```
Expected: 292 filas, 292 con etiqueta, 292 fotos con prefijo `catalog/`, un arte
`art/navidad/star-wars/navidad-26429.png`.

Y luego que **cada clave que acaba de escribir la base de datos existe en el
bucket** (una petición `HEAD` por clave, solo lectura):

```bash
set -a && . ./.envrc.secrets && set +a
node --input-type=module -e "
import { createClient } from '@supabase/supabase-js';
const s = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data } = await s.from('catalog_items').select('mockup_url,artwork_url');
const claves = data.flatMap((r) => [r.mockup_url, r.artwork_url]).filter(Boolean);
let malas = 0;
for (const clave of claves) {
  const r = await fetch('https://doodle.cyfcustom.site/' + clave, { method: 'HEAD' });
  if (r.status !== 200) { malas += 1; console.log(r.status, clave); }
}
console.log('claves:', claves.length, '| que no responden 200:', malas);
"
```
Expected: `claves: 293 | que no responden 200: 0`.

- [x] **Step 5: Gates**

Run: `npm run typecheck && npm test && npm run build`
Expected: typecheck sin errores, todos los tests en verde, build sin errores.

- [x] **Step 6: Verifica en el navegador**

Levanta Vite en un puerto limpio (`nohup ./node_modules/.bin/vite --port 4419 --strictPort > .preview/tmp/vite-4419.log 2>&1 & disown`) y comprueba en el navegador:

1. `/catalogo`: las cards muestran su etiqueta y las 292 imágenes se ven
   (peticiones de red a `doodle.cyfcustom.site/catalog/...` con estado 200).
2. El chip de etiqueta filtra (p. ej. «Star Wars (3)» deja 3 designs).
3. `/catalogo/navidad-26429`: la ficha muestra la etiqueta «Star Wars» y el
   botón «Maqueta en 2D».
4. `/maquetador?design=navidad-26429` → paso 3 «Maqueta en 2D»: el lienzo dibuja
   el arte plano desde `art/navidad/star-wars/navidad-26429.png`.
5. Consola sin errores y red sin peticiones fallidas.

Expected: todo lo anterior, **0 errores de consola y 0 peticiones 4xx/5xx**.

> **Verificado el 2026-12-11, antes del movimiento del PNG** (con la base de
> datos todavía en claves relativas, que el resolutor tolerante resuelve): los
> cinco puntos, con 292 de 292 imágenes cargadas, 0 errores de consola y 0
> peticiones fallidas. La única diferencia con lo esperado está en el punto 4: el
> arte se dibujó desde `catalog/navidad/star-wars/navidad-26429.png`, que es
> donde el fichero sigue estando. **Hay que repetirlo después del movimiento**
> (pasos 1 y 3), y entonces sí tiene que salir de `art/…`.

- [x] **Step 7: Commitea los datos regenerados**

```bash
git add catalog-items.navidad.json catalog-labels.navidad.json
git commit -m "chore(catalogo): manifiesto e informe con las claves de las dos raices"
```

- [x] **Step 8: Documenta el despliegue del Worker (depende del usuario)**

El Worker `cyf-r2-labels` **no se puede desplegar** con el token de la cuenta
(`GET /zones` devuelve `[]`; `wrangler deploy` falla con «No access to the
specified resource»). Para activar la lectura en vivo hacen falta dos cosas del
usuario:

1. Una credencial para desplegar el Worker: un token de Cloudflare con
   `Workers Scripts: Edit`. (El otro camino que preveía el plan —un token de R2
   con `Object Read` para que el sincronizador liste el bucket por la API S3—
   **hoy no funciona**: `--from-r2` rompe en `signS3` antes de hacer ninguna
   petición. Hasta que se arregle, el listado sale del Worker o de la API de
   Cloudflare, que ya funciona en modo solo lectura.)
2. Poner `VITE_R2_LABELS_URL=<url del Worker>` en las variables de Vercel,
   junto a `VITE_CATALOG_ASSET_BASE` y `VITE_CATALOG_ASSET_VERSION`.

Sin el Worker desplegado, la etiqueta sale de `catalog_items.label` (el
respaldo) y todo lo demás funciona igual.

Si el usuario crea el token, el despliegue es:

```bash
export TMPDIR="$PWD/.preview/tmp" && export WRANGLER_LOG_PATH="$PWD/.preview/wrangler-logs"
npx wrangler deploy --config workers/r2-labels/wrangler.toml
```

Y la comprobación de que la web lee de R2 en vivo es: mover un fichero de
carpeta en el panel y recargar `/catalogo` — la etiqueta cambia **sin** correr
el sincronizador.

---

## Fuera de este plan

- Publicar en Vercel y sus variables de entorno (depende del usuario).
- El merge a `main` y la revisión formal de la rama (los hace el usuario).
- Los 291 artes planos que faltan: los sube el estudio a mano en la carpeta de
  su etiqueta; el sistema los empareja solo.
