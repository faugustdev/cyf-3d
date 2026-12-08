import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useProductCatalog } from '../../../hooks/useProductCatalog';
import { maquetadorAtom } from '../../../store/maquetadorAtoms';
import { GARMENT_COLORS, FRANELA_SIZES } from '../../../lib/garmentColors';
import type { SectionId } from '../../../types/sections';

/**
 * Paso 2 — elegir prenda, zona, color y talla.
 *
 * Solo hay un modelo 3D con zonas imprimibles (la franela), así que la
 * prenda no se elige: se explica. Lo que sí elige el visitante es dónde
 * estampa, de qué color y de qué talla.
 */
export function MaquetadorGarmentPanel() {
  const { t } = useTranslation('maquetador');
  const { models, loading } = useProductCatalog();
  const [maquetador, setMaquetador] = useAtom(maquetadorAtom);

  const model = models.find((m) => m.slug === maquetador.modelSlug) ?? models[0];

  if (loading || !model) {
    return (
      <div>
        <h3 className="text-lg font-bold text-foreground">{t('garment.title')}</h3>
        <p className="mt-3 text-sm text-muted-foreground">{t('garment.noModels')}</p>
      </div>
    );
  }

  // Solo las zonas que el modelo 3D tiene de verdad: una zona sin malla no se
  // puede estampar.
  const zonas = model.sections.filter((seccion) => seccion.mesh_name);

  return (
    <div className="flex h-full flex-col">
      <h3 className="text-lg font-bold text-foreground">{model.name}</h3>

      <fieldset className="mt-5">
        <legend className="text-sm font-semibold text-foreground">
          {t('garment.zones')}
        </legend>
        <p className="mt-1 text-xs text-muted-foreground">{t('garment.zonesHint')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {zonas.map((zona) => {
            const activa = maquetador.section === zona.id;
            return (
              <button
                key={zona.id}
                type="button"
                aria-pressed={activa}
                onClick={() => setMaquetador((prev) => ({ ...prev, section: zona.id as SectionId }))}
                className="rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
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
      </fieldset>

      <fieldset className="mt-6">
        <legend className="text-sm font-semibold text-foreground">{t('garment.color')}</legend>
        <div className="mt-3 flex flex-wrap gap-3">
          {GARMENT_COLORS.map((color) => {
            const activa = maquetador.color === color.value;
            return (
              <button
                key={color.key}
                type="button"
                aria-pressed={activa}
                aria-label={t(`colors.${color.key}`)}
                title={t(`colors.${color.key}`)}
                onClick={() =>
                  setMaquetador((prev) => ({
                    ...prev,
                    color: color.value,
                    colorName: t(`colors.${color.key}`),
                  }))
                }
                className="flex h-10 w-10 items-center justify-center rounded-full transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                style={{
                  backgroundColor: color.value,
                  border: color.value === '#FFFFFF' ? '2px solid var(--border)' : 'none',
                  boxShadow: activa ? '0 0 0 3px var(--primary)' : undefined,
                }}
              >
                {activa && (
                  <Check
                    size={16}
                    aria-hidden
                    style={{ color: color.value === '#FFFFFF' ? 'var(--foreground)' : '#FFFFFF' }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="text-sm font-semibold text-foreground">{t('garment.size')}</legend>
        <p className="mt-1 text-xs text-muted-foreground">{t('garment.sizeHint')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {FRANELA_SIZES.map((talla) => {
            const activa = maquetador.size === talla;
            return (
              <button
                key={talla}
                type="button"
                aria-pressed={activa}
                onClick={() => setMaquetador((prev) => ({ ...prev, size: talla }))}
                className="min-w-11 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                style={
                  activa
                    ? { backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }
                    : { border: '1px solid var(--border)', color: 'var(--foreground)' }
                }
              >
                {talla}
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
