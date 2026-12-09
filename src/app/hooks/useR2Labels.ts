import { useEffect, useState } from 'react';
import { parseR2Listing, type R2DesignMap } from '../lib/r2Labels';

/**
 * Lectura del listado del bucket de R2 desde la web.
 *
 * El Worker `cyf-r2-labels` lista el bucket con su binding de R2 y devuelve
 * el árbol de carpetas: de ahí sale la etiqueta de cada design (el nombre de
 * su carpeta). Sin `VITE_R2_LABELS_URL` configurado, el catálogo usa lo que
 * hay en `catalog_items.label` y este hook no hace nada.
 */
const RAW_URL = (import.meta.env.VITE_R2_LABELS_URL ?? '').trim();

/** Endpoint del Worker que lista el bucket. Vacío = no configurado. */
export const R2_LABELS_URL = RAW_URL.replace(/\/$/, '');

/** Indica si la web puede leer el bucket. */
export function isR2LabelsConfigured(): boolean {
  return R2_LABELS_URL.length > 0;
}

// El listado no cambia entre renders y son cientos de objetos: se pide una
// sola vez por sesión y se comparte entre todos los componentes.
let cache: Promise<R2DesignMap | null> | null = null;

/**
 * Pide el listado al Worker (una sola vez por sesión).
 *
 * @returns Los designs del bucket, o null si no se pudo leer.
 */
function fetchDesigns(): Promise<R2DesignMap | null> {
  if (!cache) {
    cache = fetch(R2_LABELS_URL)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`El listado de R2 respondió ${response.status}`);
        }
        return response.json();
      })
      .then((payload) => parseR2Listing(payload))
      .catch((error: unknown) => {
        console.error('[useR2Labels] no se pudo leer el listado de R2', error);
        // Se reintenta la próxima vez: el respaldo es la base de datos.
        cache = null;
        return null;
      });
  }
  return cache;
}

/**
 * Estado del listado de R2.
 */
export interface R2LabelsState {
  /** Designs del bucket indexados por slug. `null` si aún no está o no se pudo leer. */
  designs: R2DesignMap | null;
  /** Se está leyendo el listado. */
  loading: boolean;
}

/**
 * Hook que lee el listado del bucket una vez y lo comparte.
 *
 * @returns El estado del listado.
 */
export function useR2Labels(): R2LabelsState {
  const [designs, setDesigns] = useState<R2DesignMap | null>(null);
  const [loading, setLoading] = useState(isR2LabelsConfigured());

  useEffect(() => {
    if (!isR2LabelsConfigured()) return;
    let cancelled = false;
    (async () => {
      const result = await fetchDesigns();
      if (!cancelled) {
        setDesigns(result);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { designs, loading };
}
