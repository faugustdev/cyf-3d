import { atom } from 'jotai';
import type { SectionId } from '../types/sections';

/**
 * Estado del maquetador 2D (`/maquetador`).
 *
 * Vive aparte del `layersAtom` del configurador 3D a propósito: el maquetador
 * es una página pública y su sesión no debe mezclarse con la del 3D. Las
 * capas (las imágenes colocadas dentro del lienzo) sí comparten `layersAtom`,
 * porque el `FabricEditor` ya está cableado a él y su sincronización con la
 * textura 3D depende de esas mismas coordenadas.
 */
export interface MaquetadorDesign {
  id: string;
  slug: string;
  title: string;
  /** Mockup real del diseño (foto del catálogo, en R2). */
  mockupUrl: string;
  /** Arte plano en PNG. `null` mientras el estudio no lo entregue. */
  artworkUrl: string | null;
  categoryName: string | null;
}

export interface MaquetadorState {
  design: MaquetadorDesign | null;
  /** Slug del modelo 3D de la prenda (`product_models.slug`). */
  modelSlug: string;
  /** Zona de la prenda donde se estampa. */
  section: SectionId;
  /** Color de la prenda, en hexadecimal. */
  color: string;
  colorName: string;
  /** Talla elegida. `null` mientras no se elija. */
  size: string | null;
}

export const maquetadorAtom = atom<MaquetadorState>({
  design: null,
  modelSlug: 'franela-sencilla',
  section: 'front',
  color: '#FFFFFF',
  colorName: 'Blanco',
  size: null,
});
