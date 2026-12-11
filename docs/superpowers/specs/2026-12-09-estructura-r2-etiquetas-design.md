# Estructura del bucket y lectura automática de etiquetas — Diseño

- **Fecha:** 2026-12-09
- **Estado:** aprobado por el usuario el 2026-12-09; ajustado el 2026-12-11 tras
  la ejecución del plan y su revisión final
- **Spec relacionado:** `docs/superpowers/specs/2026-12-07-catalogo-navidad-design.md`,
  `docs/superpowers/specs/2026-12-07-landing-cyf-custom-design.md`
- **Rama:** `feature/landing-cyf-custom`
- **Revisión:** pasado por el revisor de la skill de *brainstorming*; las
  decisiones que no tomó el usuario están marcadas como «decisión propia».

---

## 1. Contexto

### 1.1 Lo que reportó el usuario (verbatim)

> «te dije especificamente que yo subiria las imagenes por una razon, la razon es que quiero
> subir en orden la imagen mockups + el arte. si no, no cobra ningun sentido»

> «DEJA DE SUBIR LAS IMAGENES SIN QUE TE LO PIDA, YO QUIERO HACERLO.»

> «no sirve porque podria exisitr un mockup en PNG»

> «el estudio no tiene una slug para el diseño es decir varia demasiado»

> «es qeu debo subirlo manualmente, lo que lo distingue es la carpeta del bucket donde se guarda.
> debe tener el mismo nombre»

> «lo subire exactamente con el mismo nombre de manera de que si es la misma ruta y nombre el
> sistema pueda compararlo»

> «no toques mas el bucket»

### 1.2 El problema

El catálogo de Navidad tiene 292 designs. De cada design hay dos piezas de
archivo:

- **la foto de venta** (el mockup): la foto de la prenda ya estampada;
- **el arte plano**: el diseño imprimible, que va al maquetador 2D y al producto.

Hasta ahora el sistema adivinaba cuál era cuál por la extensión del fichero
(`.jpg` = foto, `.png` = arte). Eso es frágil: **una foto de venta puede ser un
PNG**, y entonces dos ficheros del mismo design serían indistinguibles.

El estudio no tiene un slug estable para cada design (los nombres de los
ficheros varían demasiado), así que el sistema no puede inventarse un
identificador que el estudio no conoce. Lo único estable es **la carpeta donde
se guarda cada fichero**.

### 1.3 Lo que NO va a pasar

- **Nadie sube ficheros al bucket por código.** El estudio los sube a mano.
  Este diseño no incluye ninguna escritura en R2.
- **No se renombran los ficheros del estudio.** Se suben tal cual.
- **No se borra nada del bucket.** Las 293 imágenes que ya están subidas se
  quedan donde están.

---

## 2. La estructura del bucket

Dos carpetas raíz dentro del bucket `cyf-catalog`, cada una con la misma
profundidad y **los mismos nombres de carpeta de etiqueta**:

```
cyf-catalog/
├── catalog/                              ← fotos de venta (mockups)
│   └── navidad/
│       ├── santa-claus/
│       │   ├── navidad-26389.jpg
│       │   └── navidad-26390.jpg
│       ├── grinch/
│       │   └── navidad-26429.jpg
│       └── navidad/
│           └── …
└── art/                                  ← arte plano imprimible
    └── navidad/
        ├── santa-claus/
        │   └── navidad-26389.jpg
        └── grinch/
            └── …
```

> Los nombres de arriba son los que hay **hoy** en el bucket (la ingesta los
> renombró a `<slug>`). El estudio entrega `photo_2026-10-05_06-33-34_26389.jpg`
> y `26389.png`. El sistema no depende del nombre: ver §3.1.

### 2.1 Las tres reglas

1. **La carpeta es la etiqueta.** `catalog/navidad/santa-claus/` → la etiqueta
   «Santa Claus». La carpeta `art/navidad/santa-claus/` es **la misma
   etiqueta**: por eso la carpeta del arte tiene el mismo nombre que la de las
   fotos.
2. **La carpeta distingue el tipo de fichero, no la extensión.** Lo que está
   en `catalog/` es una foto de venta; lo que está en `art/` es arte plano. Un
   PNG en `catalog/` es una foto de venta y un JPG en `art/` es arte plano.
3. **El emparejamiento arte↔foto no depende del nombre del fichero.** Ver
   §3.1: se emparejan por el id del design, que sale del nombre. El usuario
   sube el arte con el mismo nombre que la foto, así que el caso normal es
   emparejamiento exacto; el sistema además tolera que el nombre cambie.

### 2.2 Por qué así y no de otra forma

| Alternativa | Por qué no |
|---|---|
| Distinguir por extensión (`.jpg` foto, `.png` arte) | Una foto de venta puede ser PNG: deja de ser decidible. |
| Arte en una subcarpeta `art/` dentro de la etiqueta | Obliga a dos destinos distintos dentro de la misma etiqueta; el nombre de la carpeta del arte ya no coincide con el de la etiqueta. |
| Que el estudio entregue un slug por design | No lo tiene, y los nombres de sus ficheros varían. |
| Renombrar los ficheros al subirlos | Trabajo manual extra y se pierde la trazabilidad con la entrega original. |

---

## 3. Cómo se leen

### 3.1 El identificador de un design y el emparejamiento

El `slug` de un design (`catalog_items.slug`) se deriva del **nombre del
fichero**:

- si el nombre acaba en un número, ese número es el id del design y el slug es
  `<catálogo>-<id>`;
- si no, el slug es `<catálogo>-<nombre normalizado>`.

El **emparejamiento** entre la foto y el arte se hace por ese id, no por el
nombre completo:

| Fichero | id | slug |
|---|---|---|
| `catalog/navidad/santa-claus/navidad-26389.jpg` | 26389 | `navidad-26389` |
| `catalog/navidad/santa-claus/photo_2026-10-05_06-33-34_26389.jpg` | 26389 | `navidad-26389` |
| `art/navidad/santa-claus/navidad-26389.jpg` | 26389 | `navidad-26389` |
| `art/navidad/santa-claus/26389.png` | 26389 | `navidad-26389` |

> **Decisión propia:** emparejar por id y no por nombre exacto. Motivo: el
> bucket contiene hoy los ficheros con el nombre `<slug>` (`navidad-26389.jpg`)
> y el estudio los entrega con su nombre original
> (`photo_…_26389.jpg`, `26389.png`). Con emparejamiento por nombre, las dos
> convenciones no se cruzarian y el arte del estudio quedaría huérfano. Con
> emparejamiento por id, **cualquiera de los dos nombres funciona**, así que el
> sistema no obliga al estudio a renombrar nada.
>
> Cuando el nombre del arte **no** coincide con el de su foto, el sistema lo
> avisa (ver §3.3): el emparejamiento se hace por id, pero el desajuste se ve.

El id es un rasgo de la entrega actual, no una garantía. Si algún fichero no
acaba en número, el slug cae al nombre normalizado y el emparejamiento sigue
funcionando (mismo nombre en las dos carpetas → mismo slug).

### 3.2 El árbol que se construye

Del listado plano de claves del bucket se construye:

```
[{ catalog, label, slug, mockupKey, artworkKey }]
```

- `label`: el nombre de la carpeta de etiqueta (la misma en las dos raíces).
- `mockupKey`: la clave en `catalog/` del design (o `null`).
- `artworkKey`: la clave en `art/` del design (o `null`).

Un design con foto pero sin arte aparece igual, con `artworkKey: null`.

Lo que **no** es un design, aunque esté en la carpeta de una etiqueta: los
ficheros ocultos de macOS (`.DS_Store`, el doble `._foto.jpg` de una subida) y
lo que no es una imagen (un PSD, un fichero sin extensión). El parser los deja
fuera del árbol y `legacy` los enseña, para que se vea qué sobra. La raíz sigue
siendo la que decide el tipo: un PNG en `catalog/` es una foto de venta.

### 3.3 Avisos

El Worker devuelve un array `warnings` con lo que no cuadra:

| Aviso | Qué significa |
|---|---|
| `arte-sin-foto` | Un fichero en `art/` cuyo id no tiene foto en `catalog/`. |
| `doble-foto` | Dos ficheros en `catalog/` con el mismo id: el sistema elige uno y avisa de los dos. |
| `nombre-distinto` | El arte y su foto comparten id pero no nombre exacto. |
| `etiqueta-distinta` | El arte está en otra carpeta de etiqueta que su foto: se empareja igual y manda la etiqueta de la foto. |

> **Decisión propia:** los avisos van en un campo `warnings` del Worker, no en
> `legacy` (que significa «claves que no siguen la convención» y que el
> sincronizador reinyecta en el listado). La web no los parsea: son para
> diagnóstico (`scripts/sync-catalog-labels.mjs` los imprime).
>
> El sincronizador usa **tal cual** los avisos y el recuento que ya calculó el
> Worker: `doble-foto` nombra fotos que el árbol ya descartó, así que no se
> pueden recomponer desde él. Con claves sueltas o con el manifiesto los calcula
> él.

### 3.4 El listado automático

El bucket no se puede listar desde el navegador (el dominio público de R2 no
expone el listado). El Worker `cyf-r2-labels` lo lista con su binding de R2 y
devuelve el árbol en JSON:

```
GET /  → { count, tree, warnings, legacy }
```

> **Decisión propia:** el Worker lista **las dos raíces** (`catalog/` y
> `art/`) siempre, y se elimina el parámetro `prefix`: con dos raíces, un
> prefijo único no describe el bucket. El sincronizador (`--from-r2`) lista
> también las dos.
>
> **Defecto conocido:** `--from-r2` hoy rompe antes de hacer ninguna petición
> (la firma S3 del sincronizador está mal escrita). Hasta que se arregle, el
> listado sale del Worker (`--url`) o de la API de Cloudflare, que se puede leer
> en modo solo lectura.

---

## 4. Arquitectura

```
                    ┌──────────────────────────┐
                    │  Panel de R2 (el estudio  │
                    │  sube los ficheros a mano)│
                    └────────────┬─────────────┘
                                 │
                    catalog/<cat>/<etiqueta>/   (fotos)
                    art/<cat>/<etiqueta>/       (arte)
                                 │
                    ┌────────────▼─────────────┐
                    │  Worker cyf-r2-labels     │  solo lectura
                    │  (binding de R2)          │  → { tree, warnings }
                    └────────────┬─────────────┘
                                 │  VITE_R2_LABELS_URL
                    ┌────────────▼─────────────┐
                    │  La web                  │  etiqueta + rutas
                    └────────────┬─────────────┘
                                 │  respaldo
                    ┌────────────▼─────────────┐
                    │  catalog_items.label     │  escrito por
                    │  (Supabase)              │  sync-catalog-labels
                    └──────────────────────────┘
```

- **R2 manda.** Si el Worker está desplegado y responde, la web usa su
  listado: etiqueta y rutas vienen de los nombres de las carpetas.
- **La base de datos es el respaldo.** `catalog_items.label` guarda la misma
  etiqueta, escrita por `scripts/sync-catalog-labels.mjs` a partir del mismo
  listado. Si el Worker no está desplegado o no responde, la web sigue
  funcionando con lo que hay en la base de datos.

### 4.1 Las rutas en la base de datos y el resolutor

Hoy `catalog_items.mockup_url` guarda la ruta **relativa a `catalog/`**
(`navidad/grinch/navidad-26389.jpg`) y `catalogAsset()` le antepone
`catalog/`. Con dos raíces eso ya no funciona: el arte vive bajo `art/`.

> **Decisión propia:** en la base de datos se guarda la **clave completa
> relativa a la raíz del bucket**:
>
> | Columna | Valor |
> |---|---|
> | `mockup_url` | `catalog/navidad/grinch/navidad-26389.jpg` |
> | `artwork_url` | `art/navidad/grinch/navidad-26389.jpg` |
>
> Y hay **un solo resolutor** de URLs: `bucketAsset(key)` →
> `${VITE_CATALOG_ASSET_BASE}/${key}` con la versión `?v=…` añadida.
> `bucketAsset` es **tolerante**: si la clave no empieza por `catalog/` ni por
> `art/`, le antepone `catalog/`. Así, durante el resincronizado no hay una
> ventana en la que las 292 imágenes den 404 (desplegar el resolutor nuevo
> antes de reescribir la base de datos no rompe nada).
>
> Esto cambia el significado de la columna, pero no su tipo ni su nombre: no
> hace falta migración, solo reescribir los valores (lo hace el sincronizador).

### 4.2 Defecto conocido que el plan tiene que arreglar

`src/app/lib/catalog.ts` convierte la ruta de la base de datos en una **URL
absoluta** (`catalogAsset(row.mockup_url)`), pero `applyR2Design()`
(`src/app/lib/r2Labels.ts`) pisa ese valor con la **ruta relativa** que llega
del Worker. Con el Worker desplegado, las imágenes del catálogo se romperían.

El plan lo arregla haciendo que **todas** las rutas pasen por `bucketAsset()`:
- `toCatalogItem()` resuelve con `bucketAsset()`;
- `applyR2Design()` recibe las claves del Worker y las resuelve con
  `bucketAsset()` en vez de copiarlas tal cual.

### 4.3 Qué toca el código

| Pieza | Cambio |
|---|---|
| `scripts/lib/catalog-layout.mjs` | El parser entiende las dos raíces (`catalog/` y `art/`), empareja por id, deriva el slug del nombre del fichero y deja fuera los ocultos y lo que no es imagen. |
| `scripts/ingest-navidad.mjs` | Escribe la foto en `catalog/<cat>/<etiqueta>/` y el arte en `art/<cat>/<etiqueta>/`. Su trabajo útil es generar el manifiesto; la subida solo ocurre si se pide con `--subir` (ver §4.4). |
| `scripts/sync-catalog-labels.mjs` | Escribe en la base de datos la clave completa de cada fichero e imprime los avisos (los del Worker tal cual). |
| `scripts/seed-catalog.mjs` | Copia la ruta del manifiesto tal cual a la base de datos: con el manifiesto en claves completas, la fila sale bien. |
| `scripts/dev-preview-server.mjs` | Sirve también `/art/…` en local, no solo `/catalog/…`. |
| `scripts/check-flat-art.mjs` | Usa el slug compartido en vez del suyo. |
| `workers/r2-labels/src/index.ts` | Lista las dos raíces, devuelve `{ count, tree, warnings, legacy }`. |
| `src/app/lib/r2Labels.ts` | Aplica el árbol del Worker: etiqueta + rutas resueltas con `bucketAsset()`. |
| `src/app/hooks/useR2Labels.ts` | Idem (ya existe). |
| `src/app/lib/catalogAssets.ts` | `bucketAsset(key)`: un resolutor único, tolerante con las claves viejas. |
| `src/app/lib/catalog.ts` | `toCatalogItem()` resuelve con `bucketAsset()`. |

### 4.4 La ingesta no sube nada

> **Decisión propia:** `scripts/ingest-navidad.mjs` conserva el código de
> subida (fue lo que dejó las 292 imágenes en su sitio y puede volver a hacer
> falta si el estudio entrega una carpeta entera de golpe), pero **por defecto no
> sube**: solo reescribe el manifiesto. Subir exige pasar `--subir`, y
> `--subir --dry-run` tampoco sube. Su flag `--limpiar-obsoletos` (que borra
> claves) solo actúa junto a `--subir` y no se usa. Lo que sí hace falta de él
> es generar el manifiesto: para eso basta ejecutarlo sin más.

---

## 5. Estado actual del bucket y la transición

El bucket `cyf-catalog` tiene **293 objetos**:

| Qué | Dónde | ¿Correcto con la estructura nueva? |
|---|---|---|
| 292 fotos de venta | `catalog/navidad/<etiqueta>/` | ✅ Ya están en su sitio |
| 1 arte plano | `catalog/navidad/star-wars/navidad-26429.png` | ❌ Está en la raíz de las fotos |

**Una sola acción manual del usuario:** mover ese fichero a
`art/navidad/star-wars/navidad-26429.png`. No se renombra (el nombre ya lleva
el id del design) y no se toca nada más.

### 5.1 El orden de las cosas (importante)

1. **Desplegar la web con este código** (el resolutor tolerante) en todo entorno
   que sirva el catálogo. Es seguro con la base de datos vieja (claves
   relativas) y con la nueva (claves completas).
2. **El usuario mueve el fichero** del arte plano a `art/navidad/star-wars/`.
3. **Resincronizar la base de datos** con el listado **real del bucket** (no con
   el manifiesto, que describe la carpeta de origen y ya dice que el arte está
   en `art/…` aunque el fichero no se haya movido), y comprobar con peticiones
   `HEAD` que las 293 claves existen.
4. **Desplegar el Worker al final**, y poner `VITE_R2_LABELS_URL`.

Cada paso fuera de orden tiene una consecuencia concreta:

- Resincronizar antes del paso 1 rompe las 292 fotos en cualquier despliegue que
  todavía use el resolutor antiguo (las URLs quedarían `…/catalog/catalog/…`).
- Desplegar el Worker antes del paso 2 hace que el arte plano de ese design se
  lea como una segunda foto de venta, y el maquetador deja de encontrarlo hasta
  que el fichero se mueva.
- Resincronizar con el manifiesto en vez del bucket deja en la base de datos un
  arte en `art/…` que todavía no existe.

### 5.2 Si el usuario vuelve a subir las fotos con el nombre del estudio

Las 292 fotos que hay hoy se llaman `navidad-<id>.jpg`; el estudio las entrega
como `photo_…_<id>.jpg`. Si el usuario las vuelve a subir con el nombre
original, **las URLs de las 292 imágenes cambian** (a `/catalog/navidad/<etiqueta>/photo_…_26389.jpg`).

Eso no rompe nada: el sincronizador rehace las rutas de la base de datos a
partir del listado, y el slug sigue siendo `navidad-<id>` porque sale del
número del final del nombre. Los ficheros viejos no se borran («no toques más
el bucket»).

> **Matiz de la ejecución:** si las viejas **siguen en el bucket**, el design
> pasa a tener dos fotos: el sistema avisa (`doble-foto`) y gana la primera en
> orden alfabético, que es `navidad-<id>.jpg`, así que las URLs **no** cambian.
> Para que manden los nombres nuevos hay que quitar las fotos viejas a mano en
> el panel; solo entonces cambian las URLs.

Conviene subir la versión de los assets (`VITE_CATALOG_ASSET_VERSION`) para
que las URLs nuevas no hereden una entrada de caché vieja.

---

## 6. Criterios de aceptación

1. Un fichero en `catalog/navidad/<etiqueta>/` produce un design con etiqueta
   `<etiqueta>` en la web.
2. Un fichero del mismo design en `art/navidad/<etiqueta>/` se empareja con el
   anterior y aparece como arte plano de ese design, **esté el nombre igual o
   no** (mismo id).
3. Un PNG en `catalog/` se trata como foto de venta (no como arte).
4. Un design sin arte plano se muestra igual, con «Maqueta en 2D» prompting
   al usuario a subirlo.
5. Con el Worker desplegado y `VITE_R2_LABELS_URL` puesto, mover un fichero de
   una carpeta a otra en el panel de R2 cambia la etiqueta que ve el visitante
   **sin correr ningún script y sin tocar la base de datos**.
6. Sin el Worker, la web sigue mostrando la etiqueta desde
   `catalog_items.label`.
7. El sistema nunca escribe en el bucket ni borra nada de él.
8. Con el Worker activo, **las imágenes del catálogo se ven** (regresión del
   §4.2 resuelta).

> El criterio 5 solo es comprobable con el Worker desplegado, y desplegarlo
> necesita un token que el usuario tiene que crear (§8). El plan deja claro
> qué se verifica en local y qué queda pendiente de producción.

---

## 7. Fuera de alcance

- Cómo el estudio entrega los 291 artes planos que faltan y cómo se nombran.
  (El usuario los sube a mano en su carpeta; el sistema los empareja solo.)
- La revisión formal de la rama y el merge a `main`.
- Publicar en Vercel y sus variables de entorno.
- Cambiar la etiqueta que ve el visitante a otra cosa que no sea el nombre de
  la carpeta (no hay un campo «nombre visible» de la etiqueta).

---

## 8. Riesgos

| Riesgo | Mitigación |
|---|---|
| El Worker no se puede desplegar (el token de la cuenta solo tiene permisos de R2). | El respaldo es la base de datos; la web funciona igual. El despliegue queda como paso dependiente del usuario. |
| El usuario sube el arte con un id que no corresponde a ninguna foto. | Queda huérfano y el Worker lo avisa (`arte-sin-foto`); el sincronizador lo imprime. |
| El estudio cambia el esquema de nombres (deja de terminar en número). | El slug cae al nombre normalizado; el emparejamiento sigue funcionando porque depende del id, que cae al nombre, y el usuario sube el arte con el mismo nombre que la foto. |
| El usuario vuelve a subir las 292 fotos con otro nombre y quedan huérfanas. | No rompe nada (§5.2); los ficheros viejos no se borran. |
| Se cuela en el bucket un fichero oculto de macOS o algo que no es una imagen. | No entra en el árbol ni desplaza a una foto de venta: queda en `legacy`, que el sincronizador imprime. |
| La caché del edge de R2 sirve cabeceras viejas tras cambiar la política CORS. | Ya resuelto con `VITE_CATALOG_ASSET_VERSION` (las URL nuevas son entradas de caché nuevas). |
