#!/usr/bin/env node
/**
 * Comprueba si el arte plano de una carpeta empareja con el catálogo.
 *
 * El emparejamiento es por id final: un PNG llamado `26389.png` es el arte
 * plano del design `navidad-26389` (mockup `photo_2026-10-05_06-33-34_26389.jpg`).
 * Un nombre con palabras de mas (`26389 editables.png`) produce otro slug y se
 * queda sin emparejar, en silencio, hasta que el catálogo lo enseña sin arte.
 *
 * Este script dice, ANTES de subir nada, cuantos designs tienen arte plano,
 * cuales no, y que PNG sobran o están mal nombrados.
 *
 * Uso:
 *   node scripts/check-flat-art.mjs \
 *     --art-src "<carpeta con los PNG planos>" \
 *     [--manifest catalog-items.navidad.json]
 *
 * Sale con codigo 1 si hay PNG que no emparejan (nombre mal puesto) o si
 * ningun PNG empareja: en ambos casos hay algo que arreglar antes de subir.
 * Sale con codigo 0 si todo lo que hay en la carpeta está emparejado, aunque
 * falten los que todavía no se han colocado.
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { designSlug } from './lib/catalog-layout.mjs';

const DEFAULT_MANIFEST_PATH = 'catalog-items.navidad.json';
/** El catálogo al que pertenece la carpeta de arte plano que se revisa. */
const CATALOG = 'navidad';

function parseArgs(argv) {
  const args = { artSrc: '', manifestPath: DEFAULT_MANIFEST_PATH };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--art-src') args.artSrc = argv[++i] ?? '';
    else if (a === '--manifest') args.manifestPath = argv[++i] ?? DEFAULT_MANIFEST_PATH;
    else throw new Error(`Argumento desconocido: ${a}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.artSrc) {
    console.error('Missing --art-src <folder>');
    process.exit(1);
  }

  const raw = JSON.parse(await readFile(args.manifestPath, 'utf8'));
  if (!Array.isArray(raw) || raw.length === 0) {
    console.error(`El manifiesto ${args.manifestPath} está vacío`);
    process.exit(1);
  }
  const catalogSlugs = new Set(raw.map((entry) => entry.slug));

  const files = (await readdir(args.artSrc)).filter((f) => /\.png$/i.test(f)).sort();
  if (files.length === 0) {
    console.error(`No hay ningún PNG en ${args.artSrc}`);
    process.exit(1);
  }

  const paired = [];
  const orphans = [];
  for (const file of files) {
    const slug = designSlug(CATALOG, file);
    if (catalogSlugs.has(slug)) paired.push({ file, slug });
    else orphans.push({ file, slug });
  }

  const pairedSlugs = new Set(paired.map((p) => p.slug));
  const missing = [...catalogSlugs].filter((slug) => !pairedSlugs.has(slug));

  console.log(`PNG en ${args.artSrc}: ${files.length}`);
  console.log(`Emparejados con el catálogo: ${paired.length} de ${catalogSlugs.size}`);
  console.log(`Falta arte plano para: ${missing.length}`);

  if (orphans.length > 0) {
    console.error(`\n${orphans.length} PNG NO emparejan con ningún design del catálogo:`);
    for (const orphan of orphans.slice(0, 20)) {
      console.error(`  ${orphan.file} → slug "${orphan.slug}" (no existe en el catálogo)`);
    }
    if (orphans.length > 20) {
      console.error(`  ... y ${orphans.length - 20} más`);
    }
    console.error('\nEl emparejamiento es por id final: el fichero debe llamarse');
    console.error('exactamente como el número del design, por ejemplo `26389.png`.');
    console.error('Un nombre con palabras de más ("26389 editables.png") no empareja.');
  }

  if (missing.length > 0) {
    console.log('\nDesigns sin arte plano todavía:');
    console.log(`  ${missing.slice(0, 25).join(', ')}${missing.length > 25 ? ` ... y ${missing.length - 25} más` : ''}`);
  }

  if (orphans.length > 0 || paired.length === 0) {
    console.error('\nRevisa los nombres antes de subir: nada se ha subido.');
    process.exit(1);
  }
  console.log('\nTodo lo que hay en la carpeta empareja. Se puede subir.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
