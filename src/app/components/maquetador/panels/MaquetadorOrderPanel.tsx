import { useMemo } from 'react';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { MessageCircle } from 'lucide-react';
import { useCompanyInfo } from '../../../hooks/useCompanyInfo';
import { useProductCatalog } from '../../../hooks/useProductCatalog';
import { useProducts } from '../../../hooks/useProducts';
import { PriceTag } from '../../PriceTag';
import { maquetadorAtom } from '../../../store/maquetadorAtoms';

/**
 * Paso 4 — pedir.
 *
 * El pedido se manda por WhatsApp con la maqueta, el diseño, la zona, el
 * color y la talla. NO se añade al carrito: el carrito necesita un producto
 * con precio confirmado y `products` está vacío a propósito (spec §12). Poner
 * un precio aquí sería inventarlo, y un «$0,00» es peor que no tener precio.
 *
 * El precio, la talla y el plazo se confirman con el cliente antes de cobrar:
 * eso es lo que dice el texto y lo que hace el estudio.
 */
export function MaquetadorOrderPanel() {
  const { t } = useTranslation('maquetador');
  const [maquetador] = useAtom(maquetadorAtom);
  const { info } = useCompanyInfo();
  const { models, categories } = useProductCatalog();
  const { products } = useProducts();

  const model = models.find((m) => m.slug === maquetador.modelSlug) ?? models[0];
  const zona = model?.sections.find((seccion) => seccion.id === maquetador.section);

  /**
   * Precio de la prenda que se está maquetando.
   *
   * Sale del producto de la misma categoría que el modelo 3D (el modelo
   * existe solo para la franela, y la franela es su producto). `null` si el
   * negocio no lo ha fijado: entonces se dice «Consultar precio».
   */
  const priceUsd = useMemo(() => {
    if (!model) return null;
    const slug = categories.find((c) => c.id === model.category_id)?.slug;
    if (!slug) return null;
    const product = products.find((p) => p.category === slug);
    return product && product.basePrice > 0 ? product.basePrice : null;
  }, [model, categories, products]);

  const whatsappUrl = useMemo(() => {
    const partes = [
      maquetador.design ? `${t('order.design')}: ${maquetador.design.title}` : null,
      model ? `${t('order.garment')}: ${model.name}` : null,
      zona ? `${t('order.zone')}: ${zona.display_name}` : null,
      `${t('order.color')}: ${maquetador.colorName}`,
      maquetador.size ? `${t('order.size')}: ${maquetador.size}` : null,
    ].filter((parte): parte is string => Boolean(parte));

    const message = encodeURIComponent(
      `${info.whatsapp_message_template} ${partes.join(' · ')}`,
    );
    return `https://wa.me/${info.phone}?text=${message}`;
  }, [info.phone, info.whatsapp_message_template, maquetador, model, zona, t]);

  const listo = Boolean(maquetador.design);

  return (
    <div className="flex h-full flex-col">
      <h3 className="text-lg font-bold text-foreground">{t('order.title')}</h3>

      {maquetador.design && (
        <div className="mt-4 flex items-center gap-3">
          <img
            src={maquetador.design.mockupUrl}
            alt={maquetador.design.title}
            className="h-20 w-20 shrink-0 rounded-xl object-cover"
            loading="lazy"
          />
          <p className="text-sm font-semibold text-foreground">{maquetador.design.title}</p>
        </div>
      )}

      <dl className="mt-5 space-y-2.5 text-sm">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">{t('order.design')}</dt>
          <dd className="text-right font-medium text-foreground">
            {maquetador.design?.title ?? t('order.notSelected')}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">{t('order.garment')}</dt>
          <dd className="text-right font-medium text-foreground">
            {model?.name ?? t('order.notSelected')}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">{t('order.zone')}</dt>
          <dd className="text-right font-medium text-foreground">
            {zona?.display_name ?? t('order.notSelected')}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">{t('order.color')}</dt>
          <dd className="flex items-center justify-end gap-2 font-medium text-foreground">
            <span
              aria-hidden
              className="h-4 w-4 rounded-full border"
              style={{
                backgroundColor: maquetador.color,
                borderColor: 'var(--border)',
              }}
            />
            {maquetador.colorName}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">{t('order.size')}</dt>
          <dd className="text-right font-medium text-foreground">
            {maquetador.size ?? t('order.notSelected')}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted-foreground">{t('order.price')}</dt>
          <dd className="text-right font-medium text-foreground">
            {priceUsd !== null ? (
              <PriceTag amountUsd={priceUsd} size="sm" />
            ) : (
              t('order.priceOnRequest')
            )}
          </dd>
        </div>
      </dl>

      <p className="mt-5 text-xs leading-relaxed text-muted-foreground">{t('order.priceNote')}</p>

      <div className="mt-auto pt-6">
        {listo ? (
          <>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-base font-semibold transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
            >
              <MessageCircle size={18} aria-hidden />
              {t('order.cta')}
            </a>
            <p className="mt-3 text-xs text-muted-foreground">{t('order.ctaHint')}</p>
          </>
        ) : (
          <p className="rounded-xl border border-border bg-background px-4 py-3 text-sm text-muted-foreground">
            {t('order.empty')}
          </p>
        )}
      </div>
    </div>
  );
}
