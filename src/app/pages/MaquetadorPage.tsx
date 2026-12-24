import { useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { useSearchParams } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { CartDrawer } from '../components/CartDrawer';
import { MaquetadorCover } from '../components/maquetador/MaquetadorCover';
import { MaquetadorPaths } from '../components/maquetador/MaquetadorPaths';
import { MaquetadorStepper } from '../components/maquetador/MaquetadorStepper';
import { MaquetadorFooterCta } from '../components/maquetador/MaquetadorFooterCta';
import { layersAtom } from '../store/atoms';
import { maquetadorAtom } from '../store/maquetadorAtoms';
import { getCatalogItem } from '../lib/catalog';
import { enrichBucketDesign, findBucketDesign } from '../lib/bucketCatalog';
import { useR2Labels } from '../hooks/useR2Labels';

/**
 * Página del maquetador 2D (`/maquetador`).
 *
 * Es una sola página: portada, los dos caminos y el recorrido de cuatro
 * pasos. No hay wizard con botones «siguiente»: el visitante baja y el paso
 * cambia, que es lo que hace que se entienda el proceso de un vistazo.
 *
 * Al entrar, el lienzo se deja vacío: el maquetador arranca con el artwork
 * del visitante, no con lo que otra persona dejara a medias en el
 * configurador 3D (ambos comparten `layersAtom`).
 *
 * `?design=<slug>` trae el diseño desde la ficha del catálogo: quien elige
 * un diseño y pulsa «Maqueta en 2D» llega con su diseño ya seleccionado, en
 * vez de tener que volver a buscarlo en la lista.
 */
export function MaquetadorPage() {
  const setLayers = useSetAtom(layersAtom);
  const setMaquetador = useSetAtom(maquetadorAtom);
  const [searchParams] = useSearchParams();
  const designSlug = searchParams.get('design');
  const { tree } = useR2Labels();

  useEffect(() => {
    setLayers([]);
  }, [setLayers]);

  useEffect(() => {
    if (!designSlug) return;
    let cancelled = false;
    (async () => {
      try {
        // El design sale del bucket; la fila de la base de datos solo lo
        // enriquece. Sin design en el bucket no se toca el átomo: el panel
        // ya muestra su propio estado vacío.
        const entry = findBucketDesign(tree, designSlug);
        if (!entry) return;
        // La fila solo enriquece: si falla, el design se monta con lo que dice
        // el bucket (título derivado y sin precio).
        const design = await enrichBucketDesign(entry, () => getCatalogItem(designSlug));
        if (!cancelled) {
          setMaquetador((prev) => ({
            ...prev,
            design: {
              id: design.id,
              slug: design.slug,
              title: design.title,
              mockupUrl: design.mockupUrl,
              artworkUrl: design.artworkUrl,
              categoryName: design.categoryName ?? null,
            },
          }));
        }
      } catch (error) {
        console.error('[Maquetador] no se pudo leer el diseño indicado:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [designSlug, tree, setMaquetador]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        <MaquetadorCover />
        <MaquetadorPaths />
        <MaquetadorStepper />
        <MaquetadorFooterCta />
      </main>
      <Footer />

      {/* La portada no cuelga de ConsumerLayout: sin este <CartDrawer /> el
          botón del carrito de la Navbar no tendría dónde abrirse. */}
      <CartDrawer />
    </div>
  );
}
