import { useEffect, useMemo, useRef } from 'react';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useProductCatalog } from '../../../hooks/useProductCatalog';
import { maquetadorAtom } from '../../../store/maquetadorAtoms';
import { layersAtom, type Layer } from '../../../store/atoms';
import { FabricEditor } from '../../configurator/FabricEditor';
import { useImageUpload } from '../../configurator/EstampadoTool/useImageUpload';
import type { SectionId } from '../../../types/sections';

/**
 * Lado del lienzo del maquetador, en píxeles.
 *
 * El editor 3D trabaja a 600 px, que no caben en la columna del panel. Aquí
 * el lienzo se hace más pequeño y las zonas de impresión se escalan con él
 * (`getPrintRect` recibe el tamaño), así que la proporción es la misma.
 */
const MAQUETADOR_CANVAS_SIZE = 320;

/**
 * Paso 3 — maqueta en 2D.
 *
 * Este panel es el configurador de verdad: el mismo `FabricEditor` que usa
 * el 3D, con las zonas de impresión de la prenda. Lo único que cambia es el
 * fondo, que aquí se pinta del color de la prenda para que la zona punteada
 * se lea sobre la tela.
 *
 * El arte entra por dos caminos: el que sube el visitante y el arte plano del
 * diseño elegido, cuando el estudio ya lo ha entregado. Los designs de
 * Navidad aún no lo tienen, así que hoy el lienzo abre con el archivo del
 * visitante; en cuanto `artwork_url` venga informado, el diseño entra solo.
 *
 * El lienzo va en una columna y los controles en otra: apilados, el panel
 * no cabía en la altura de la columna pegajosa y el lienzo se cortaba.
 */
export function MaquetadorCanvasPanel() {
  const { t } = useTranslation('maquetador');
  const [maquetador, setMaquetador] = useAtom(maquetadorAtom);
  const [layers, setLayers] = useAtom(layersAtom);
  const { models } = useProductCatalog();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const model = models.find((m) => m.slug === maquetador.modelSlug) ?? models[0];
  const zonas = useMemo(
    () => (model?.sections ?? []).filter((seccion) => seccion.mesh_name),
    [model],
  );

  const { handleFileUpload, uploading } = useImageUpload({
    activeSection: maquetador.section,
    t,
  });

  const artePropio = layers.length > 0;

  // El arte plano del diseño elegido entra solo en el lienzo, si lo hay.
  const artworkUrl = maquetador.design?.artworkUrl ?? null;
  useEffect(() => {
    if (!artworkUrl) return;
    if (layers.some((capa) => capa.thumbnail === artworkUrl)) return;
    const capa: Layer = {
      id: `design-${maquetador.design?.slug ?? 'diseno'}`,
      name: maquetador.design?.title ?? 'Diseño',
      thumbnail: artworkUrl,
      rotation: 0,
      scale: 0.5,
      x: 0.5,
      y: 0.4,
      side: maquetador.section,
    };
    setLayers((prev) => (prev.some((c) => c.id === capa.id) ? prev : [...prev, capa]));
  }, [artworkUrl, layers, setLayers, maquetador.design, maquetador.section]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-bold text-foreground">{t('steps.maqueta.title')}</h3>
        {maquetador.design && (
          <span className="truncate text-sm font-medium text-muted-foreground">
            {maquetador.design.title}
          </span>
        )}
      </div>

      {zonas.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {zonas.map((zona) => {
            const activa = maquetador.section === zona.id;
            return (
              <button
                key={zona.id}
                type="button"
                aria-pressed={activa}
                onClick={() =>
                  setMaquetador((prev) => ({ ...prev, section: zona.id as SectionId }))
                }
                className="rounded-full px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                style={
                  activa
                    ? { backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }
                    : { border: '1px solid var(--border)', color: 'var(--foreground)' }
                }
              >
                {zona.display_name}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] xl:items-start">
        <div className="mx-auto w-full max-w-[20rem] xl:mx-0">
          <FabricEditor
            width={MAQUETADOR_CANVAS_SIZE}
            height={MAQUETADOR_CANVAS_SIZE}
            activeSection={maquetador.section}
            backgroundColor={maquetador.color}
            hideHint
            onCanvasUpdate={() => {
              /* El estado vive en `layersAtom`; la vista se refresca sola. */
            }}
          />
        </div>

        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-transform hover:scale-[1.02] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
            >
              <ImagePlus size={16} aria-hidden />
              {uploading ? t('canvas.uploading') : t('canvas.upload')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => handleFileUpload(event.target.files)}
            />

            {artePropio && (
              <button
                type="button"
                onClick={() => setLayers([])}
                className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Trash2 size={16} aria-hidden />
                {t('canvas.removeArt')}
              </button>
            )}
          </div>

          <p className="mt-3 text-xs text-muted-foreground">{t('canvas.hint')}</p>

          <div className="mt-4 rounded-2xl border border-border bg-background p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('canvas.reference')}
            </p>
            {maquetador.design ? (
              <div className="mt-3 flex items-start gap-3">
                <img
                  src={maquetador.design.mockupUrl}
                  alt={maquetador.design.title}
                  className="h-16 w-16 shrink-0 rounded-xl object-cover"
                  loading="lazy"
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {maquetador.design.artworkUrl
                    ? t('canvas.hasFlatArt')
                    : t('canvas.flatArtNote')}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">{t('canvas.noDesign')}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
