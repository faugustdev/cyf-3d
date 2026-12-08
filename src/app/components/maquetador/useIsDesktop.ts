import { useEffect, useState } from 'react';

/**
 * ¿Estamos en el breakpoint de escritorio?
 *
 * El maquetador monta el panel del stepper de dos formas según el ancho: en
 * escritorio vive en una columna pegajosa y cambia de paso al desplazarse; en
 * móvil cada paso lleva su propio panel debajo del texto.
 *
 * Se decide en JavaScript y no con clases CSS a propósito: montar el lienzo
 * de Fabric en las dos variantes significaría dos lienzos vivos en el DOM
 * (el editor 3D ya monta el suyo). Con una sola variante montada, el
 * `FabricEditor` no se recrea al cambiar de paso y la maqueta no se pierde.
 */
export function useIsDesktop(query = '(min-width: 1024px)') {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );

  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}
