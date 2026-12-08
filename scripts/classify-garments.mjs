/**
 * Clasifica el tipo de prenda de cada mockup del catálogo de Navidad.
 *
 * POR QUÉ EXISTE
 * El catálogo no es solo de franelas: entre los 292 mockups hay tazas,
 * termos y garments de manga larga. El precio de cada ficha depende de la
 * prenda que se muestra en la foto, así que sin esta clasificación no hay
 * forma honesta de poner un precio en `catalog_items.price_cents`.
 *
 * Lo que hace
 *   1. Toma el manifiesto `catalog-items.navidad.json` (los 292 slugs).
 *   2. Sube cada mockup a una URL temporal.
 *   3. Le pide al modelo de visión QUÉ PRENDA se ve, ignorando el estampado.
 *   4. Escribe `catalog-garments.navidad.json`, que se commitea: la IA se
 *      paga una sola vez y el resultado se puede corregir a mano.
 *
 * Idempotente: una entrada ya clasificada no se vuelve a mirar salvo que se
 * pase `--force`. Un fallo NO se inventa: la entrada se queda sin clasificar
 * y el script lo reporta.
 *
 * Uso:
 *   node scripts/classify-garments.mjs [--batch 10] [--limit N] [--force] [--dry-run]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MANIFEST_PATH = 'catalog-items.navidad.json';
const SALIDA_PATH = 'catalog-garments.navidad.json';
const ORIGEN_DIR = path.join(
  process.env.HOME ?? '',
  'Google Drive/My Drive/JGraficos-Groups/navidad',
);
const BIN_MCODE = process.env.MCODE_TOOLS_BIN ?? 'mcode-tools';
const TOOL_VISION = 'connector__matrix__describe_images';

/** Prendas que el negocio vende y su precio. El modelo solo elige de aquí. */
export const PRENDAS = ['franela', 'sudadera', 'taza', 'termo', 'otro'];

/** Instrucciones para el modelo: la prenda, nunca el estampado. */
const PROMPT = [
  'Analiza esta FOTO DE PRODUCTO. Lo que importa es la PRENDA, no el estampado:',
  'ignora por completo el motivo impreso, el fondo, la iluminación y los adornos.',
  '',
  'Responde SOLO con un JSON:',
  '{"prenda":"<una de: franela, sudadera, taza, termo, otro>",',
  ' "prendas":["<todas las prendas visibles, en español>"],',
  ' "detalle":"<qué prenda se ve, max 12 palabras>"}',
  '',
  'Reglas para "prenda":',
  '- franela: camiseta de manga corta, tipo t-shirt.',
  '- sudadera: hoodie, jersey de manga larga o suéter.',
  '- taza: taza o mug con asa.',
  '- termo: termo, tumbler o vaso térmico sin asa.',
  '- otro: solo si no encaja en ninguna de las cuatro.',
  '',
  'Si la foto muestra más de una prenda, "prenda" es la protagonista (la que más',
  'se ve) y "prendas" las lista todas.',
].join('\n');

// --- Opciones ---

function leerOpciones(argv) {
  const opciones = { batch: 10, limit: null, force: false, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--batch') opciones.batch = Number(argv[++i]);
    else if (arg === '--limit') opciones.limit = Number(argv[++i]);
    else if (arg === '--force') opciones.force = true;
    else if (arg === '--dry-run') opciones.dryRun = true;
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

// --- Ficheros de origen ---

/** Indexa los JPG de origen por id numérico (el id va en el nombre). */
function resolverFicheros() {
  const nombres = readdirSync(ORIGEN_DIR)
    .filter((nombre) => nombre.toLowerCase().endsWith('.jpg'))
    .sort();
  const porId = new Map();
  for (const nombre of nombres) {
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

/** Sube la imagen a una URL temporal (caduca a los ~25 min). */
function subirImagen(ruta) {
  let salida;
  try {
    salida = execFileSync(BIN_MCODE, ['upload_temp_url', ruta], {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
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

/** Quita la envoltura ```json y extrae el objeto de la respuesta. */
function extraerJson(texto) {
  const limpio = texto
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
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
  const argsPath = path.join(scratch, `classify-garments-${process.pid}.json`);
  const imagenes = items.map((item) => ({
    url: item.tempUrl,
    mime_type: 'image/jpeg',
    prompt: PROMPT,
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
    throw new Error(
      `El modelo devolvió ${json.results.length} resultados para ${items.length} imágenes`,
    );
  }
  return json.results;
}

// --- Validación ---

/**
 * Valida la clasificación de una imagen.
 * Devuelve la lista de errores: vacía = la entrada es válida.
 */
function validarClasificacion(valor) {
  const errores = [];
  if (!valor || typeof valor !== 'object') {
    return ['la respuesta no es un objeto'];
  }
  if (!PRENDAS.includes(valor.prenda)) {
    errores.push(`prenda "${valor.prenda}" no está en la lista cerrada`);
  }
  if (typeof valor.detalle !== 'string' || valor.detalle.trim() === '') {
    errores.push('falta el detalle');
  }
  if (!Array.isArray(valor.prendas) || valor.prendas.length === 0) {
    errores.push('falta la lista de prendas');
  }
  return errores;
}

/** Normaliza la respuesta del modelo a la forma que se guarda. */
function normalizar(valor) {
  return {
    prenda: valor.prenda,
    prendas: valor.prendas.map((p) => String(p).trim()).filter(Boolean),
    detalle: String(valor.detalle).trim(),
  };
}

// --- Salida ---

/** Lee el manifiesto de clasificación ya existente (o uno vacío). */
function leerSalida() {
  try {
    const crudo = readFileSync(SALIDA_PATH, 'utf8');
    const datos = JSON.parse(crudo);
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
      throw new Error('el manifiesto de clasificación no es un objeto');
    }
    return datos;
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error(`No se pudo leer ${SALIDA_PATH}: ${error.message}`);
  }
}

function escribirSalida(datos, dryRun) {
  const texto = `${JSON.stringify(datos, null, 2)}\n`;
  if (dryRun) {
    console.log(`(dry-run) se escribirían ${Object.keys(datos).length} clasificaciones`);
    return;
  }
  writeFileSync(SALIDA_PATH, texto);
  console.log(`Escrito ${SALIDA_PATH} (${Object.keys(datos).length} entradas)`);
}

// --- Flujo principal ---

function main() {
  const opciones = leerOpciones(process.argv.slice(2));

  const manifiesto = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  if (!Array.isArray(manifiesto) || manifiesto.length === 0) {
    throw new Error(`El manifiesto ${MANIFEST_PATH} está vacío`);
  }

  const porId = resolverFicheros();
  const salida = leerSalida();
  const pendientes = manifiesto.filter(
    (entrada) => opciones.force || !salida[entrada.slug],
  );
  const seleccion = opciones.limit ? pendientes.slice(0, opciones.limit) : pendientes;

  console.log(
    `Manifiesto: ${manifiesto.length} entradas. Pendientes: ${pendientes.length}. ` +
      `A procesar: ${seleccion.length}.`,
  );
  if (seleccion.length === 0) {
    console.log('Nada que hacer: todas las entradas están clasificadas.');
    return;
  }

  const fallos = [];
  for (let inicio = 0; inicio < seleccion.length; inicio += opciones.batch) {
    const lote = seleccion.slice(inicio, inicio + opciones.batch);
    const numero = Math.floor(inicio / opciones.batch) + 1;
    console.log(`\nLote ${numero} (${lote.length} imágenes): subiendo y clasificando...`);

    const items = [];
    for (const entrada of lote) {
      try {
        items.push({
          slug: entrada.slug,
          tempUrl: subirImagen(rutaDeImagen(entrada.slug, porId)),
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
      const errores = validarClasificacion(json);
      if (errores.length > 0) {
        console.error(`  ✗ ${item.slug}: ${errores.join('; ')}`);
        fallos.push({ slug: item.slug, motivo: errores.join('; ') });
        continue;
      }
      const clasificacion = normalizar(json);
      salida[item.slug] = clasificacion;
      console.log(`  ✓ ${item.slug} → ${clasificacion.prenda} (${clasificacion.detalle})`);
    }
    escribirSalida(salida, opciones.dryRun);
  }
  escribirSalida(salida, opciones.dryRun);

  if (fallos.length > 0) {
    console.error(`\n${fallos.length} entradas sin clasificar:`);
    for (const fallo of fallos) console.error(`  - ${fallo.slug}: ${fallo.motivo}`);
    process.exitCode = 1;
  }
}

const esEjecucionDirecta =
  process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (esEjecucionDirecta) {
  main();
}
