/**
 * Colores de prenda disponibles.
 *
 * Son colores de PRODUCTO, no del tema: el negro de una franela no es el
 * `--dark-text` de la interfaz. Viven aquí para que el configurador 3D y el
 * maquetador 2D ofrezcan la misma paleta y no se desincronicen.
 *
 * El nombre visible lo pone cada quien con su namespace de i18n
 * (`configurator:colors.<key>` / `maquetador:colors.<key>`).
 */
export interface GarmentColor {
  /** Clave del nombre en i18n. */
  key: string;
  /** Valor hexadecimal del color de la prenda. */
  value: string;
}

export const GARMENT_COLORS: GarmentColor[] = [
  { key: 'white', value: '#FFFFFF' },
  { key: 'black', value: '#000000' },
  { key: 'blue', value: '#0F172A' },
  { key: 'red', value: '#DC2626' },
  { key: 'gray', value: '#6B7280' },
  { key: 'green', value: '#16A34A' },
  { key: 'yellow', value: '#FFD600' },
];

/**
 * Tallas de la franela: las de niños (de la 2 a la 16) y las de adultos
 * (de la S a la XL). Son las que confirmó el negocio.
 */
export const FRANELA_SIZES = [
  '2', '4', '6', '8', '10', '12', '14', '16',
  'S', 'M', 'L', 'XL',
] as const;
