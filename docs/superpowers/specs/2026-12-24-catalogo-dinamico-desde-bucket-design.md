# Catálogo dinámico desde el bucket — Diseño

Fecha: 2026-12-24
Estado: **propuesta con las decisiones de §5 cerradas**, pendiente de
aprobación. No hay código escrito para esto.
Spec anterior relacionado: `2026-12-09-estructura-r2-etiquetas-design.md` (la
convención de claves y el Worker `cyf-r2-labels`).

## 1. Contexto

### 1.1 Lo que pidió el usuario (verbatim)

> «propon el diseño. lo que quiero es que se pueda listar las imagenes del
> bucket con y base de eso mostrar dinamicamente»

### 1.2 El problema

Hoy la web decide **qué diseños existen** a partir de `catalog_items` (Supabase)
y el bucket solo aporta los ficheros. Las dos consecuencias que ya se han visto
en producción:

- El bucket tiene 5 fotos y la web pinta 292 cards, porque la tabla sigue
  describiendo el bucket de diciembre. Las 292 dan 404.
- Un diseño subido al bucket no aparece hasta que alguien ejecuta
  `scripts/sync-catalog-labels.mjs` (que además solo hace `update`, no inserta).

El código ya tiene la mitad de la pieza: `useR2Labels()` +
`applyR2Design()` (`src/app/lib/r2Labels.ts`) leen el listado del Worker y
**corrigen** la etiqueta y las rutas de los designs que ya vienen de la base de
datos. Lo que no hacen es decidir la lista: un design que no está en el bucket
se queda como estaba (`r2Labels.ts:79-90`, y su test lo dice: «un design que no
está en el bucket se queda como estaba»).

### 1.3 Lo que NO va a pasar

- La web no escribe nunca: ni en el bucket ni en la base de datos.
- El Worker no escribe nunca. Sigue siendo de solo lectura.
- No se inventa un precio ni un título: lo que no esté en la base de datos se
  muestra como «sin precio» (la card no pinta precio, la ficha dice «Consultar
  precio»), que es lo que ya hace el código.
- No se cambia la convención de claves de 4 segmentos
  (`<raíz>/<catálogo>/<etiqueta>/<fichero>`).
- No se toca Supabase: ni migraciones ni cambios de RLS.

## 2. La idea

**El bucket dice qué existe; la base de datos dice cuánto cuesta y cómo se
llama.** La lista pública sale del árbol del bucket y se enriquece con lo que
haya en `catalog_items` para ese slug. Lo que no tiene fichero, no se enseña.

Con el bucket de hoy (5 fotos en `catalog/navidad/grinch/`, 24 artes en
`art/navidad/grinch/`), `/catalogo` enseñaría 5 cards y ninguna de las 292
antiguas.

## 3. Las dos lecturas

Por carga de página, dos lecturas, ninguna escritura:

1. **Worker `cyf-r2-labels`** → `{ count, tree, warnings, legacy }`. `tree` ya
   es el árbol por design: `[{ catalog, label, slug, mockupKey, artworkKey }]`.
   El Worker ya existe y ya devuelve esto; no hay que escribirlo, hay que
   desplegarlo.
2. **Supabase** → las filas públicas de `catalog_items`, indexadas por `slug`.

La unión es por `slug`. El slug sale del nombre del fichero
(`<catálogo>-<id>`, con el id = número final del nombre), así que **el nombre
del fichero manda**: si el estudio sube `26389.jpg`, el slug es `navidad-26389`
y casa con la fila que ya existe; si sube un nombre que no acaba en el mismo
número, la fila vieja deja de casar.

### 3.1 Reglas de la unión

| En el bucket | En `catalog_items` | Qué se ve |
|---|---|---|
| sí | sí, `is_public = true` | El design, con el título, precio, tallas, categoría y orden de la fila; etiqueta y rutas del bucket |
| sí | sí, `is_public = false` | Se ve como si **no** tuviera fila: título derivado y sin precio (§5.4) |
| sí | no | El design, con título derivado (§5.3), sin precio, sin tallas, sin categoría, al final |
| no | sí | Nada. Es el caso de las 292 filas de hoy |

**Fila oculta:** la política RLS `public_select_catalog_items` solo deja leer a
anon las filas con `is_public = true`, y las consultas del cliente filtran
además por ese campo. La web no puede distinguir una fila oculta de una fila que
no existe, así que **manda el bucket** (§5.4): si hay fichero, el design se ve,
con título derivado y sin precio. `is_public = false` deja de ocultar nada en
el catálogo público; para esconder un design hay que quitar su fichero del
bucket. No se toca Supabase.

La etiqueta que ve el visitante es **siempre** el nombre de la carpeta del
bucket, también para los designs con fila.

### 3.2 Lo que deja de ser cierto

- El total «Explorar los 292 diseños» pasa a ser el número de **cards
  visibles**, es decir, las entradas del árbol con foto. Un arte sin foto no
  cuenta: con el bucket de hoy el árbol tiene 6 entradas y las cards son 5.
- Los contadores de las chips de categoría (`catalog_categories`) hay que
  recalcularlos sobre la lista unida: hoy salen de contar filas de la tabla y
  dirían «Otros (83)» con 5 designs en pantalla.
- Los contadores de las chips de etiqueta salen de la lista unida.

## 4. Qué hay que tocar

### 4.1 Worker (prerrequisito, no es código nuevo)

- Desplegar `workers/r2-labels/` — **bloqueado**: el token de Cloudflare de
  esta cuenta solo tiene permisos de R2; hace falta uno con `Workers Scripts:
  Edit`.
- `cache-control`: hoy es `no-store` (`workers/r2-labels/src/index.ts:99`), es
  decir, un listado completo del bucket por cada visitante. Pasa a caché en el
  borde de 60 s (§5.1).

### 4.2 Web

- Una capa de datos nueva que construya la lista unida (árbol + filas), en
  sustitución de `applyR2Design()`, que solo parchea.
- `useFeaturedCatalog()` (la home y el panel del maquetador) y `CatalogPage`
  pasan a leer esa lista.
- `CatalogDetailPage`, `MaquetadorPage` y `ProductDetailPage` resuelven un
  design por slug con el mismo criterio: primero el árbol; la fila de la base de
  datos solo enriquece. Hoy llaman a `getCatalogItem(slug)` y se quedan sin
  nada cuando no hay fila.
- La ficha de un design sin fila: título derivado, «Consultar precio», sin
  tallas y sin «Ver y comprar» (no hay `product_id`).
- El estado vacío tiene que distinguir dos motivos: «no hay diseños» y «no se
  pudo cargar el catálogo» (§5.2).
- `VITE_R2_LABELS_URL` en Vercel (Production) + redespliegue.

### 4.3 Orden de despliegue (obligatorio)

Con la decisión de §5.2, la web **no puede desplegarse antes** que el Worker: sin
`VITE_R2_LABELS_URL` el catálogo se queda en el estado vacío. El orden es:

1. Desplegar el Worker y comprobar que devuelve el árbol.
2. Poner `VITE_R2_LABELS_URL` en Vercel (Production).
3. Desplegar la web.

### 4.4 Lo que no se toca

- `scripts/sync-catalog-labels.mjs` se queda: sigue sirviendo para mantener
  `catalog_items` alineado con el bucket de cara al admin. Lo que deja de hacer
  falta es ejecutarlo para que la web pública se entere.
- La convención de claves, la ingesta, el seed y los tests de `catalog-layout`.

## 5. Decisiones

### 5.1 Cuánto tarda en verse un cambio — decidido: hasta un minuto

Caché en el borde de 60 s, con la Cache API del Worker (TTL de 60 s, sin
`stale-while-revalidate`, que la Cache API no soporta de forma nativa). Un
cambio en el bucket se ve en menos de un minuto y el coste por visitante baja
mucho respecto a listar el bucket entero en cada carga.

### 5.2 Qué pasa si el Worker falla — decidido: estado vacío explicativo

Si el Worker no responde **o no está configurado**, el catálogo muestra un
estado vacío que dice que no se pudo cargar el catálogo, con el CTA de siempre.
No se vuelve a la lista de `catalog_items`: durante un fallo no se enseñan
designs que pueden no existir. A cambio, el visitante se queda sin catálogo
mientras dure el fallo, y por eso el orden de §4.3 es obligatorio.

### 5.3 Título de un design sin fila — decidido: «Grinch 10»

`<etiqueta legible> <id>`, con la etiqueta tal y como la humaniza el código
existente y el id que sale del nombre del fichero. Coincide con el código corto
de la card (`NA-10`).

### 5.4 Fila oculta frente a fichero — decidido: manda el bucket

Si hay fichero, el design se ve, aunque la fila esté marcada como no pública.
No hay migración en Supabase. `is_public = false` deja de tener efecto en el
catálogo público; esconder un design pasa por quitar su fichero del bucket.

### 5.5 Decisiones mías, por si el usuario las quiere cambiar

- **Si el Worker responde pero Supabase falla**, se muestra la lista del bucket
  sin enriquecer: título derivado y sin precio (la ficha dice «Consultar
  precio»). Se sigue vendiendo por WhatsApp en vez de enseñar un error.
- **Las categorías que se quedan a cero** después de recalcular siguen
  apareciendo, deshabilitadas, como ya hace `CategoryChips`. No se ocultan.
- Orden: primero las filas con `sort_order` de la base de datos, después los
  designs sin fila, por slug.
- Un arte plano sin foto (`arte-sin-foto`) no genera card. Sigue saliendo en
  los avisos del Worker.
- Los nombres del arte siguen mandando: mientras se llamen `grinch N-01.png`,
  los 24 colapsan en un design `navidad-01` sin foto y no se ven. Esto no lo
  arregla el diseño dinámico; lo hace visible.

## 6. Criterios de aceptación

1. Con el bucket actual, `/catalogo` muestra exactamente 5 cards, las 5 con la
   etiqueta «Grinch», y ninguna de las 292 antiguas.
2. Subir `catalog/navidad/grinch/15.png` hace aparecer una sexta card sin
   ejecutar nada ni tocar la base de datos, en menos de un minuto.
3. Borrar esa foto quita la card.
4. Un design con fila muestra título, precio y categoría de la fila. Uno sin
   fila muestra «Grinch 10», sin precio en la card y «Consultar precio» en la
   ficha.
5. Una fila con `is_public = false` no oculta nada: el design se ve como si no
   tuviera fila.
6. Los contadores de categorías y de etiquetas cuadran con las cards visibles.
7. El maquetador y la ficha funcionan con un design que solo existe en el
   bucket.
8. Si el Worker no responde o no está configurado, el catálogo muestra el
   estado vacío que dice que no se pudo cargar (no la lista antigua).
9. Ninguna escritura: ni la web ni el Worker escriben en el bucket ni en la
   base de datos.

## 7. Fuera de alcance

- Recuperar las 292 fotos desde Google Drive (es otro trabajo, con su propia
  ingesta).
- Renombrar los 24 artes para que casen con sus fotos.
- Una interfaz de administración para poner títulos y precios.
- Borrar `catalog_items` o el sincronizador.
- Cambiar la convención de claves del bucket.
- Cualquier cambio en Supabase (migraciones, RLS).

## 8. Riesgos

- **El Worker no está desplegado** y desplegarlo necesita una credencial que
  hoy no existe en esta máquina. Sin eso, nada de esto se nota — y con §5.2,
  desplegar la web sin el Worker deja el catálogo vacío.
- **La unión depende del nombre del fichero.** Si el estudio renombra un
  fichero y deja de acabar en el id de la fila, el design aparece como nuevo
  (sin precio) y la fila vieja deja de verse. Es un fallo silencioso: conviene
  mirar los avisos del Worker cuando algo «desaparece».
- **Un diseño recién subido se ve sin precio.** Es lo correcto, pero hay que
  contárselo al estudio: hasta que alguien rellene la fila, la ficha dice
  «Consultar precio».
- **`is_public` ya no oculta nada** en el catálogo público. Si el estudio
  escondía algo así, ahora se ve: hay que revisar si hay filas así antes de
  desplegar.
- **El listado entero es público** (CORS `*`, y los assets ya lo son). No hay
  nada privado en las claves del catálogo; si algún día lo hay, hay que
  replantearlo.
