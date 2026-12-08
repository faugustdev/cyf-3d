#!/usr/bin/env node
/**
 * Enriquece el manifiesto de Navidad con `title`, `category` y `tags` usando
 * el modelo de visión de mcode-tools (spec §5.2).
 *
 * Qué hace, paso a paso:
 *   1. Resuelve cada slug del manifiesto con su JPG de origen. Los ficheros
 *      originales no llevan el slug (`photo_2026-10-05_06-33-34_26389.jpg`),
 *      así que el id numérico del slug hace de puente: `navidad-26389` casa
 *      con el fichero que termina en `_26389.jpg`.
 *   2. Sube cada imagen a una URL temporal y pide al modelo de visión un JSON
 *      estricto por imagen: `{ slug, title, category, tags }`.
 *   3. Mergea `title`, `category` y `tags` en el manifiesto y valida las reglas
 *      de nombre de la spec §5.2.3.
 *
 * Idempotencia: una entrada que ya trae un `title` que NO es igual al slug no
 * se reescribe. Re-enriquecer es un acto explícito con `--force`.
 *
 * Uso:
 *   node scripts/enrich-navidad.mjs [--force] [--batch 10] [--limit N] [--dry-run]
 *   node scripts/enrich-navidad.mjs --seed-categories
 *
 * `--seed-categories` escribe las 12 filas de la taxonomía cerrada en
 * `catalog_categories`. Necesita `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`
 * en el entorno; la clave nunca se imprime ni se escribe en disco.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MANIFEST_PATH = 'catalog-items.navidad.json';
const ORIGEN_DIR = path.join(
  process.env.HOME ?? '',
  'Google Drive/My Drive/JGraficos-Groups/navidad',
);
const BIN_MCODE = process.env.MCODE_TOOLS_BIN ?? 'mcode-tools';
const TOOL_VISION = 'connector__matrix__describe_images';
const MAX_TITULO = 30;

/**
 * Taxonomía cerrada de 12 ranuras (spec §5.2.2). El `sort_order` sigue el orden
 * de la lista: es el que la landing usa para ordenar los chips.
 *
 * Es la fuente de verdad de las categorías: la siembra de `catalog_categories`
 * la importa de aquí, de modo que el catálogo y el enriquecimiento con IA no
 * pueden separarse.
 */
export const TAXONOMIA = [
  { slug: 'regalos', name: 'Regalos', sort_order: 0 },
  { slug: 'santa', name: 'Santa Claus', sort_order: 1 },
  { slug: 'renos', name: 'Renos', sort_order: 2 },
  { slug: 'arbol', name: 'Árbol de Navidad', sort_order: 3 },
  { slug: 'nacimiento', name: 'Nacimiento', sort_order: 4 },
  { slug: 'angeles', name: 'Ángeles', sort_order: 5 },
  { slug: 'estrellas', name: 'Estrellas', sort_order: 6 },
  { slug: 'invierno', name: 'Invierno', sort_order: 7 },
  { slug: 'familia', name: 'Familia', sort_order: 8 },
  { slug: 'tipografia', name: 'Tipografía', sort_order: 9 },
  { slug: 'animales', name: 'Animales', sort_order: 10 },
  { slug: 'otros', name: 'Otros', sort_order: 11 },
];
const CATEGORIAS = new Set(TAXONOMIA.map((categoria) => categoria.slug));

/**
 * Correcciones manuales: el modelo no conoce el resto del catálogo, así que no
 * puede garantizar que un título sea único. Aquí se resuelven los choques (el
 * matiz entre paréntesis de la spec §5.2.3) y los títulos que no cumplían las
 * reglas. Se aplican DESPUÉS de la respuesta del modelo, así que ganan.
 * Formato: `slug=titulo`, separados por `;`. Solo sustituye al título; la
 * categoría y los tags son los que propose el modelo.
 */
const AJUSTES_MANUALES = Object.fromEntries(
  `
    navidad-26395=Teme a la barba (puntos); navidad-26407=Traje de duende (botones);
    navidad-26408=Traje de duende (cuerpo); navidad-26415=Traje de duende (cascabeles);
    navidad-26419=Traje de duende (bastón); navidad-26416=Traje de Santa Claus (negro);
    navidad-26417=Traje de Santa Claus (rojo); navidad-26938=Santa guiñando el ojo;
    navidad-26943=Santa con gorro azul; navidad-26954=Papá Noel en noche de Navidad;
    navidad-26988=Santa en bosque con renos; navidad-26991=Santa masticando chicle;
    navidad-27004=Santa y muñeco con bufanda; navidad-26975=Feliz Navidad (bosque nevado);
    navidad-27088=Familia 2026 en manga corta; navidad-26649=Familia 2026 en camiseta;
    navidad-26652=Familia 2026 con bastones; navidad-26654=Familia 2026 con caramelo;
    navidad-27084=Familia navideña 2026 (muñeco); navidad-27087=Familia navideña 2026 (Santa);
    navidad-26681=Guirnalda de crochet (adornos); navidad-26680=Regalos y campanas tejidos;
    navidad-26956=Corona Feliz Navidad (acebo); navidad-26689=Saludo 2027 en letras doradas;
    navidad-26693=Hola 2027 en percha; navidad-26695=Feliz Año Nuevo 2027 (percha);
    navidad-26698=Gato con gafas de sol; navidad-26699=Copas de champán 2027;
    navidad-26703=Feliz Año Nuevo 2027 (sello); navidad-26710=Feliz Año Nuevo 2027 (dorado);
    navidad-26711=Feliz Año Nuevo 2027 (lazo); navidad-26712=Feliz Año Nuevo 2027 (negro);
    navidad-26716=Feliz Año Nuevo 2027 (rosa); navidad-26717=Año 2027 con bola de discoteca;
    navidad-26702=Copas doradas de champán; navidad-26715=Feliz Año Nuevo con Minnie;
    navidad-26705=Feliz Año Nuevo (cohetes); navidad-26714=Perro Cheems con sombrero;
    navidad-26725=Hello Kitty con calendario; navidad-26726=Perro y gatito con flores;
    navidad-26897=Mujer policía con pulgar; navidad-26899=Médico con bata y pulgar;
    navidad-26901=Abogado con balanza; navidad-26904=Odontólogo en su escritorio;
    navidad-26978=Muñecos de ganchillo en nieve; navidad-26971=Feliz Navidad con renos;
    navidad-27014=Reno con trineo (y árbol); navidad-27011=Feliz Navidad con reno alegre;
    navidad-27013=Santa y reno en el trineo
  `
    .split(';')
    .map((par) => par.trim().split('=')),
);

/** Emoji y símbolos deranges: no valen para un título (spec §5.2.3). */
const RE_EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{2190}-\u{21FF}]/u;

/** Orden de las claves del manifiesto, para que el JSON se lea siempre igual. */
const ORDEN_CLAVES = [
  'slug', 'title', 'category', 'tags', 'mockup_url', 'artwork_url',
  'product_id', 'design_id', 'price_cents', 'sizes', 'sort_order', 'is_public',
];

// --- Opciones ---

function leerOpciones(argv) {
  const opciones = {
    force: false,
    // El modelo de visión acepta como máximo 10 imágenes por llamada.
    batch: 10,
    limit: null,
    dryRun: false,
    seedCategories: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--force') opciones.force = true;
    else if (arg === '--dry-run') opciones.dryRun = true;
    else if (arg === '--seed-categories') opciones.seedCategories = true;
    else if (arg === '--batch') opciones.batch = Number(argv[++i]);
    else if (arg === '--limit') opciones.limit = Number(argv[++i]);
    else throw new Error(`Opción desconocida: ${arg}`);
  }
  if (!Number.isInteger(opciones.batch) || opciones.batch < 1) {
    throw new Error('--batch debe ser un entero mayor que 0');
  }
  if (opciones.limit !== null && (!Number.isInteger(opciones.limit) || opciones.limit < 1)) {
    throw new Error('--limit debe ser un entero mayor que 0');
  }
  return opciones;
}

// --- Imágenes de origen ---

/**
 * Mapea id numérico -> fichero. La carpeta tiene 350 ficheros para 292 ids:
 * los sobrantes son duplicados (`..._27080 (1).jpg`). Se ordenan los nombres y
 * se gana el primero, así la elección es determinista.
 */
function resolverFicheros() {
  const nombres = readdirSync(ORIGEN_DIR)
    .filter((nombre) => nombre.toLowerCase().endsWith('.jpg')).sort();
  const porId = new Map();
  for (const nombre of nombres) {
    // El sufijo " (1)" de las copias no forma parte del id.
    const limpio = nombre.replace(/ \(\d+\)(?=\.jpg$)/, '');
    const coincidencia = limpio.match(/_(\d+)\.jpg$/);
    if (!coincidencia) throw new Error(`No se puede deducir el id del fichero: ${nombre}`);
    const id = coincidencia[1];
    if (!porId.has(id)) porId.set(id, nombre);
  }
  return porId;
}

/** Ruta absoluta del JPG que corresponde a un slug del manifiesto. */
function rutaDeImagen(slug, porId) {
  const id = slug.match(/(\d+)$/)?.[1];
  if (!id) throw new Error(`El slug no lleva id numérico: ${slug}`);
  const nombre = porId.get(id);
  if (!nombre) throw new Error(`No hay fichero de origen para el slug ${slug}`);
  return path.join(ORIGEN_DIR, nombre);
}

// --- Modelo de visión ---

/**
 * Sube la imagen a una URL temporal. La URL expira a los ~25 minutos: por eso
 * se sube justo antes de la llamada al modelo, nunca antes.
 */
function subirImagen(ruta) {
  let salida;
  try {
    salida = execFileSync(BIN_MCODE, ['upload_temp_url', ruta], {
      encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
    });
  } catch (error) {
    throw new Error(`No se pudo subir la imagen ${ruta}: ${error.message}`);
  }
  let json;
  try {
    json = JSON.parse(salida);
  } catch {
    throw new Error(`La subida de ${ruta} no devolvió JSON legible`);
  }
  if (!json || typeof json.temp_url !== 'string' || json.temp_url === '') {
    throw new Error(`La subida de ${ruta} no devolvió temp_url`);
  }
  return json.temp_url;
}

/**
 * Prompt de una imagen. El emphasis va en el ESTAMPADO: la foto es un mockup
 * de prenda y el modelo, si no se le avisa, describe la prenda ("sudadera
 * negra") en vez del motivo impreso.
 */
function construirPrompt(slug) {
  return [
    'Analiza el ESTAMPADO de esta foto de producto. La foto es un mockup de',
    'prenda (sudadera, camiseta, tote...) con un diseño impreso encima: ignora',
    'por completo la prenda, su color, el fondo y la iluminación. Describe SOLO el motivo.',
    '',
    'Responde con un único objeto JSON, sin texto antes ni después y sin bloques de código:',
    `{"slug":"${slug}","title":"NOMBRE","category":"CATEGORIA","tags":["etiqueta1","etiqueta2"]}`,
    '',
    'Reglas del campo "title":',
    '- En español, siempre. Máximo 30 caracteres, contando espacios.',
    '- Escribe el SUJETO del estampado: "Reno con bufanda", "Árbol con luces", "Pareja de renos".',
    '- NO menciones la prenda (sudadera, camiseta, tote), ni el color de la foto, ni el fondo.',
    '- NO empieces por "Navidad" ni por "Diseño de": la colección ya es Navidad.',
    '- Es un título de una línea: nada de guiones, guiones bajos ni prefijos tipo "navidad-26389".',
    '- Se permiten tildes. Sin emoji. Sin punto final.',
    '- Si el estampado lleva una frase, el título es esa frase (resumida).',
    '- Si la frase está en inglés, descríbela en español: no copies el inglés.',
    '- Si la frase habla de una prenda ("playera de Navidad"), no la copies: describe en su',
    '  lugar lo que se ve (tazas, árbol, renos, copos...).',
    '- Que sea específico: "Reno con bufanda" vale; "Diseño navideño" no.',
    '- Esta tanda trae varias imágenes: los títulos deben ser DISTINTOS entre sí; si un',
    '  motivo se repite, añade un matiz entre paréntesis ("(perfil)").',
    '',
    'Reglas del campo "category": elige exactamente UNA de estas doce:',
    'regalos, santa, renos, arbol, nacimiento, angeles, estrellas, invierno, familia,',
    'tipografia, animales, otros ("otros" solo si el motivo no encaja en ninguna de las otras once).',
    '',
    'Reglas del campo "tags": de 2 a 4 palabras clave en español, en minúsculas,',
    'que describan el motivo (por ejemplo ["reno","bufanda","navidad"]). Sin emoji.',
  ].join('\n');
}

/** Quita la envoltura ```json y extrae el objeto de la respuesta del modelo. */
function extraerJson(texto) {
  const limpio = texto.trim()
    .replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const inicio = limpio.indexOf('{');
  const fin = limpio.lastIndexOf('}');
  if (inicio === -1 || fin === -1 || fin < inicio) {
    throw new Error('La respuesta del modelo no contiene un objeto JSON');
  }
  return JSON.parse(limpio.slice(inicio, fin + 1));
}

/** Llama al modelo con un lote de imágenes y devuelve un resultado por imagen. */
function llamarVision(items) {
  const scratch = path.join(process.env.TMPDIR || tmpdir(), 'scratch');
  mkdirSync(scratch, { recursive: true });
  const argsPath = path.join(scratch, `enrich-navidad-${process.pid}.json`);
  const imagenes = items.map((item) => ({
    url: item.tempUrl, mime_type: 'image/jpeg', prompt: item.prompt,
  }));
  writeFileSync(argsPath, JSON.stringify({ image_info: imagenes }));

  let salida;
  try {
    salida = execFileSync(
      BIN_MCODE,
      ['connector', 'call', TOOL_VISION, '--args-file', argsPath],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );
  } catch (error) {
    throw new Error(`La llamada al modelo de visión falló: ${error.message}`);
  } finally {
    // El fichero de argumentos es temporal: se borra pase lo que pase.
    try {
      unlinkSync(argsPath);
    } catch (error) {
      console.warn(`No se pudo borrar ${argsPath}: ${error.message}`);
    }
  }

  let json;
  try {
    json = JSON.parse(salida);
  } catch {
    throw new Error('La salida del modelo de visión no es JSON');
  }
  if (json.code !== 0) {
    throw new Error(`El modelo de visión devolvió code=${json.code}: ${json.message}`);
  }
  if (!Array.isArray(json.results)) {
    throw new Error('La salida del modelo de visión no trae la lista results');
  }
  if (json.results.length !== items.length) {
    throw new Error(`El modelo devolvió ${json.results.length} resultados para ${items.length} imágenes`);
  }
  return json.results;
}

// --- Validación (spec §5.2.3) ---

/** Devuelve la lista de reglas incumplidas de una entrada enriquecida. */
function validarEntrada(resultado, slug) {
  const errores = [];
  const { title, category, tags } = resultado;
  if (typeof title !== 'string' || title.trim() === '') {
    errores.push('title vacío');
  } else {
    const limpio = title.trim();
    const largo = [...limpio].length;
    if (largo > MAX_TITULO) errores.push(`title largo (${largo} caracteres)`);
    if (RE_EMOJI.test(limpio)) errores.push('title con emoji');
    if (/^navidad/i.test(limpio)) errores.push('title empieza por "Navidad"');
    if (/^(diseño|diseno)\s+de/i.test(limpio)) errores.push('title empieza por "Diseño de"');
    if (limpio.includes('_')) errores.push('title con guion bajo');
    if (/^navidad-\d+$/i.test(limpio)) errores.push('title con prefijo de slug');
    if (/\s-\s/.test(limpio)) errores.push('title con guion separador');
    if (limpio === slug) errores.push('title igual al slug');
  }
  if (!CATEGORIAS.has(category)) errores.push(`categoría inventada: ${category}`);
  if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string')) {
    errores.push('tags no es un array de strings');
  }
  return errores;
}

// --- Manifiesto ---

/** Aplica el resultado del modelo (y el ajuste manual) a una entrada. */
function aplicarResultado(entrada, resultado) {
  const salida = { ...entrada };
  salida.title = resultado.title.trim();
  salida.category = resultado.category;
  salida.tags = resultado.tags.map((tag) => tag.trim()).filter(Boolean);
  const reordenado = {};
  for (const clave of ORDEN_CLAVES) if (clave in salida) reordenado[clave] = salida[clave];
  for (const clave of Object.keys(salida)) {
    if (!(clave in reordenado)) reordenado[clave] = salida[clave];
  }
  return reordenado;
}
function escribirManifiesto(manifiesto, dryRun) {
  if (dryRun) return;
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifiesto, null, 2)}\n`);
}

/** Informe de validación final: los conteos que pide el Step 6 del brief. */
function validarManifiesto(manifiesto) {
  const titulos = manifiesto.map((e) => e.title);
  const cuenta = (titulo) => titulos.filter((t) => t === titulo).length;
  const repetidos = [...new Set(titulos.filter((t) => cuenta(t) > 1))];
  const problemas = [];
  for (const entrada of manifiesto) {
    const errores = validarEntrada(
      { title: entrada.title, category: entrada.category, tags: entrada.tags }, entrada.slug,
    );
    if (errores.length > 0) problemas.push({ slug: entrada.slug, errores });
  }
  const sinCategoria = manifiesto.filter((e) => !e.category).length;
  const titulosSlug = titulos.filter((t) => /^navidad-\d+$/.test(t)).length;

  console.log('\n--- Validación del manifiesto ---');
  console.log(`entradas: ${manifiesto.length}`);
  console.log(`títulos únicos: ${new Set(titulos).size}`);
  console.log(`sin categoría: ${sinCategoria}`);
  console.log(`títulos que siguen siendo slug: ${titulosSlug}`);
  console.log(`títulos repetidos: ${repetidos.length}${repetidos.length ? ` (${repetidos.join(', ')})` : ''}`);
  console.log(`entradas con reglas incumplidas: ${problemas.length}`);
  for (const problema of problemas) {
    console.log(`  - ${problema.slug}: ${problema.errores.join('; ')}`);
  }
  return { sinCategoria, titulosSlug, repetidos, problemas };
}

// --- Taxonomía en la base de datos ---

/**
 * Escribe las 12 filas de la taxonomía en `catalog_categories`. La clave de
 * servicio salta las RLS (solo admin escribe) y nunca sale del entorno.
 */
async function sembrarCategorias() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno');
  // Import dinámico: el camino del enriquecimiento no depende de supabase-js.
  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshSession: false },
  });
  const { data, error } = await supabase
    .from('catalog_categories')
    .upsert(TAXONOMIA.map((c) => ({ ...c, is_active: true })), { onConflict: 'slug' });
  if (error) throw error;
  console.log(`Categorías sembradas: ${data?.length ?? TAXONOMIA.length}`);
}

// --- Flujo principal ---

/**
 * Aplica los resultados de un lote al manifiesto. Una entrada que falla se
 * queda con su slug y se anota en `fallos`: no se inventa nada.
 */
function aplicarResultados(manifiesto, items, resultados, fallos) {
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const bruto = resultados[i];
    if (!bruto || bruto.success === false) {
      const motivo = bruto?.error || 'el modelo no devolvió una descripción';
      console.error(`  ✗ ${item.slug}: ${motivo}`);
      fallos.push({ slug: item.slug, motivo });
      continue;
    }
    let json;
    try {
      json = extraerJson(bruto.description ?? '');
    } catch (error) {
      console.error(`  ✗ ${item.slug}: ${error.message}`);
      fallos.push({ slug: item.slug, motivo: error.message });
      continue;
    }
    // El ajuste manual pisa al modelo: lo que diga AJUSTES_MANUALES gana.
    const resultado = { ...json, title: AJUSTES_MANUALES[item.slug] ?? json.title };
    const errores = validarEntrada(resultado, item.slug);
    if (errores.length > 0) {
      const propuesto = typeof json.title === 'string' ? json.title : '(sin title)';
      console.error(`  ✗ ${item.slug}: ${errores.join('; ')} [modelo: "${propuesto}"]`);
      fallos.push({ slug: item.slug, motivo: errores.join('; ') });
      continue;
    }
    const indice = manifiesto.findIndex((e) => e.slug === item.slug);
    manifiesto[indice] = aplicarResultado(manifiesto[indice], resultado);
    console.log(`  ✓ ${item.slug} → ${resultado.title} [${resultado.category}]`);
  }
}

async function main() {
  const opciones = leerOpciones(process.argv.slice(2));
  if (opciones.seedCategories) return sembrarCategorias();

  const manifiesto = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  if (!Array.isArray(manifiesto) || manifiesto.length === 0) {
    throw new Error(`El manifiesto ${MANIFEST_PATH} está vacío`);
  }
  const porId = resolverFicheros();
  const pendientes = manifiesto.filter((e) => opciones.force || e.title === e.slug);
  const seleccion = opciones.limit ? pendientes.slice(0, opciones.limit) : pendientes;
  console.log(
    `Manifiesto: ${manifiesto.length} entradas. Pendientes: ${pendientes.length}. A procesar: ${seleccion.length}.`,
  );
  if (seleccion.length === 0) {
    console.log('Nada que hacer: todas las entradas tienen un título real.');
    validarManifiesto(manifiesto);
    return;
  }

  const fallos = [];
  for (let inicio = 0; inicio < seleccion.length; inicio += opciones.batch) {
    const lote = seleccion.slice(inicio, inicio + opciones.batch);
    const numero = Math.floor(inicio / opciones.batch) + 1;
    console.log(`\nLote ${numero} (${lote.length} imágenes): subiendo y enrichciendo...`);

    // Se sube justo antes de la llamada: la URL temporal caduca a los ~25 min.
    const items = [];
    for (const entrada of lote) {
      try {
        items.push({
          slug: entrada.slug,
          tempUrl: subirImagen(rutaDeImagen(entrada.slug, porId)),
          prompt: construirPrompt(entrada.slug),
        });
      } catch (error) {
        console.error(`  ✗ ${entrada.slug}: ${error.message}`);
        fallos.push({ slug: entrada.slug, motivo: error.message });
      }
    }
    if (items.length === 0) continue;

    let resultados;
    try {
      resultados = llamarVision(items);
    } catch (error) {
      console.error(`  ✗ lote ${numero}: ${error.message}`);
      for (const item of items) fallos.push({ slug: item.slug, motivo: error.message });
      continue;
    }
    aplicarResultados(manifiesto, items, resultados, fallos);
    escribirManifiesto(manifiesto, opciones.dryRun);
  }
  escribirManifiesto(manifiesto, opciones.dryRun);

  if (fallos.length > 0) {
    console.error(`\n${fallos.length} entradas sin enriquecer (se quedan con su slug):`);
    for (const fallo of fallos) console.error(`  - ${fallo.slug}: ${fallo.motivo}`);
  }
  const informe = validarManifiesto(manifiesto);
  const incumple = informe.sinCategoria > 0 || informe.titulosSlug > 0
    || informe.repetidos.length > 0 || informe.problemas.length > 0;
  if (incumple) {
    console.error('\nEl manifiesto NO cumple las reglas de la spec §5.2.3.');
    process.exitCode = 1;
  }
}

// Solo se ejecuta cuando el fichero se invoca directamente. Importarlo (por
// ejemplo, para reutilizar TAXONOMIA) no dispara el enriquecimiento.
const esEjecucionDirecta =
  process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (esEjecucionDirecta) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
