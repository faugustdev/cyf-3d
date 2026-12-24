import { useEffect, useState } from 'react';
import { parseBucketListing, type BucketDesign } from '../lib/r2Labels';

/**
 * Lectura del listado del bucket de R2 desde la web.
 *
 * El Worker `cyf-r2-labels` lista el bucket con su binding de R2 y devuelve el
 * árbol de designs: de ahí sale la lista pública del catálogo, con la etiqueta
 * (el nombre de la carpeta) y las claves de cada design. Sin
 * `VITE_R2_LABELS_URL` configurado, o si el Worker falla, el catálogo no puede
 * saber qué hay en el bucket y cae al estado «no se pudo cargar».
 */
const RAW_URL = (import.meta.env.VITE_R2_LABELS_URL ?? '').trim();

/** Endpoint del Worker que lista el bucket. Vacío = no configurado. */
export const R2_LABELS_URL = RAW_URL.replace(/\/$/, '');

/** Indica si la web puede leer el bucket. */
export function isR2LabelsConfigured(): boolean {
  return R2_LABELS_URL.length > 0;
}

/** Lo que devuelve una lectura: el árbol, o el fallo. */
type ListingResult = { tree: BucketDesign[] } | { error: true };

// El listado no cambia entre renders y son cientos de objetos: se pide una
// sola vez por sesión y se comparte entre todos los componentes.
let cache: Promise<ListingResult> | null = null;

/**
 * Pide el listado al Worker (una sola vez por sesión).
 *
 * @returns El árbol del bucket, o el fallo.
 */
function fetchListing(): Promise<ListingResult> {
  if (!cache) {
    cache = fetch(R2_LABELS_URL)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`El listado de R2 respondió ${response.status}`);
        }
        return response.json();
      })
      .then((payload) => ({ tree: parseBucketListing(payload) }))
      .catch((error: unknown) => {
        console.error('[useR2Labels] no se pudo leer el listado de R2', error);
        // Se reintenta la próxima vez: un fallo puntual no puede dejar la
        // sesión entera sin catálogo.
        cache = null;
        return { error: true as const };
      });
  }
  return cache;
}

/** Estado del listado de R2. */
export interface R2ListingState {
  /** El árbol del bucket. `null` cuando no se pudo leer. */
  tree: BucketDesign[] | null;
  /** Se está leyendo el listado. */
  loading: boolean;
  /** El listado se puede leer: hay `VITE_R2_LABELS_URL` y quien lo pide lo tiene habilitado. */
  configured: boolean;
  /** La lectura falló (o la respuesta no era un listado). */
  error: boolean;
}

/** Opciones de la lectura del listado. */
export interface R2ListingOptions {
  /**
   * Si es `false`, no se pide el listado y el hook se comporta como si no
   * hubiera Worker. Lo usa quien no puede pintar nada con el árbol (por
   * ejemplo, sin base de assets del catálogo): pedirlo sería una petición
   * que no puede servir para nada.
   */
  enabled?: boolean;
}

/**
 * Hook que lee el listado del bucket una vez y lo comparte.
 *
 * @param options Opciones de la lectura.
 * @returns El estado del listado.
 */
export function useR2Labels(options: R2ListingOptions = {}): R2ListingState {
  const enabled = options.enabled ?? true;
  const configured = enabled && isR2LabelsConfigured();
  const [tree, setTree] = useState<BucketDesign[] | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(configured);

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    (async () => {
      const result = await fetchListing();
      if (cancelled) return;
      if ('error' in result) {
        setError(true);
        setTree(null);
      } else {
        setError(false);
        setTree(result.tree);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [configured]);

  return { tree, loading, configured, error };
}
