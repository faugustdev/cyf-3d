import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(new URL('../dev-preview-server.mjs', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

// Puerto alto derivado del pid: dos pruebas en paralelo no se pisan.
const PORT = 44000 + (process.pid % 1000);
const BASE = `http://localhost:${PORT}`;

/**
 * Los assets locales van en las mismas carpetas que el bucket: catalog/ para
 * las fotos de venta y art/ para el arte plano, con la etiqueta como carpeta.
 */
const MANIFEST = [
  {
    slug: 'navidad-26389',
    title: 'Grinch con vestido',
    category: 'otros',
    tags: ['grinch'],
    label: 'grinch',
    mockup_url: 'catalog/navidad/grinch/navidad-26389.jpg',
    artwork_url: 'art/navidad/grinch/navidad-26389.png',
  },
];

let server: ChildProcess;
let dir: string;

async function waitForServer(timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/rest/v1/payment_methods?select=*`);
      if (res.ok) return;
    } catch {
      // Todavía no está escuchando.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('el servidor de previsualización no arrancó');
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'cyf-preview-test-'));
  await mkdir(path.join(dir, 'catalog', 'navidad', 'grinch'), { recursive: true });
  await mkdir(path.join(dir, 'art', 'navidad', 'grinch'), { recursive: true });
  await writeFile(
    path.join(dir, 'catalog', 'navidad', 'grinch', 'navidad-26389.jpg'),
    'bytes-de-imagen',
  );
  await writeFile(path.join(dir, 'art', 'navidad', 'grinch', 'navidad-26389.png'), 'bytes-del-arte');
  const manifestPath = path.join(dir, 'manifest.json');
  await writeFile(manifestPath, JSON.stringify(MANIFEST), 'utf8');

  server = spawn(
    process.execPath,
    [
      SCRIPT_PATH,
      '--assets', dir,
      '--port', String(PORT),
      '--manifest', manifestPath,
      '--items', '2',
    ],
    { cwd: REPO_ROOT, stdio: 'ignore' },
  );
  await waitForServer();
});

afterAll(async () => {
  server?.kill();
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe('dev-preview-server', () => {
  it('sirve los items del manifiesto con la categoria embebida', async () => {
    const res = await fetch(
      `${BASE}/rest/v1/catalog_items?select=*,category:catalog_categories(slug,name)&is_public=eq.true`,
    );
    expect(res.status).toBe(200);
    const rows = await res.json();
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe('Grinch con vestido');
    expect(rows[0].category).toEqual({ slug: 'otros', name: 'Otros' });
    // El campo interno no sale hacia la app.
    expect(rows[0]._category).toBeUndefined();
  });

  it('los items llevan las claves del bucket y la etiqueta de su carpeta', async () => {
    const rows = await (
      await fetch(`${BASE}/rest/v1/catalog_items?select=*&is_public=eq.true`)
    ).json();

    expect(rows[0].mockup_url).toBe('catalog/navidad/grinch/navidad-26389.jpg');
    expect(rows[0].artwork_url).toBe('art/navidad/grinch/navidad-26389.png');
    expect(rows[0].label).toBe('grinch');
  });

  it('devuelve el total en Content-Range, que es de donde lee supabase-js', async () => {
    const res = await fetch(`${BASE}/rest/v1/catalog_items?select=*&is_public=eq.true`);
    expect(res.headers.get('content-range')).toBe('0-0/1');
  });

  it('respeta los filtros con el operador eq de PostgREST', async () => {
    const vacio = await fetch(`${BASE}/rest/v1/catalog_items?select=*&is_public=eq.false`);
    expect(await vacio.json()).toEqual([]);

    // El id de la categoria se resuelve primero y se usa como filtro.
    const categorias = await (await fetch(`${BASE}/rest/v1/catalog_categories?select=*`)).json();
    const otros = categorias.find((c: { slug: string }) => c.slug === 'otros');
    const filtrado = await fetch(
      `${BASE}/rest/v1/catalog_items?select=*&is_public=eq.true&category_id=eq.${otros.id}`,
    );
    expect(filtrado.headers.get('content-range')).toBe('0-0/1');

    const porSlug = await fetch(`${BASE}/rest/v1/catalog_items?select=*&category.slug=eq.animales`);
    expect(await porSlug.json()).toEqual([]);
  });

  it('responde con cabeceras de CORS y atiende el preflight', async () => {
    const preflight = await fetch(`${BASE}/rest/v1/catalog_items?select=*`, { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*');

    const get = await fetch(`${BASE}/rest/v1/catalog_items?select=*`, {
      headers: { Origin: 'http://localhost:9999' },
    });
    expect(get.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('sirve las fotos de venta con la misma clave que usaria R2', async () => {
    const res = await fetch(`${BASE}/catalog/navidad/grinch/navidad-26389.jpg`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(await res.text()).toBe('bytes-de-imagen');
  });

  it('sirve tambien la raiz del arte plano', async () => {
    const res = await fetch(`${BASE}/art/navidad/grinch/navidad-26389.png`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(await res.text()).toBe('bytes-del-arte');

    // Y lo que no existe, 404.
    const falta = await fetch(`${BASE}/art/navidad/grinch/navidad-99999.png`);
    expect(falta.status).toBe(404);
  });

  it('no deja escapar de la raiz de los assets', async () => {
    // El manifiesto está fuera de catalog/: pedirlo "subiendo" desde la raíz
    // de las fotos tiene que dar 403, no su contenido.
    const res = await fetch(`${BASE}/catalog/%2e%2e%2fmanifest.json`);
    expect(res.status).toBe(403);
  });

  it('devuelve lista vacia en las tablas que aun no existen', async () => {
    const res = await fetch(`${BASE}/rest/v1/payment_methods?select=*`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });
});
