import { useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { CartDrawer } from '../components/CartDrawer';
import { MaquetadorCover } from '../components/maquetador/MaquetadorCover';
import { MaquetadorPaths } from '../components/maquetador/MaquetadorPaths';
import { MaquetadorStepper } from '../components/maquetador/MaquetadorStepper';
import { MaquetadorFooterCta } from '../components/maquetador/MaquetadorFooterCta';
import { layersAtom } from '../store/atoms';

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
 */
export function MaquetadorPage() {
  const setLayers = useSetAtom(layersAtom);

  useEffect(() => {
    setLayers([]);
  }, [setLayers]);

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
