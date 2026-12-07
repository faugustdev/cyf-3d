import { useTranslation } from 'react-i18next';
import { CreditCard, PackageCheck, Palette, Truck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { usePaymentMethods } from '../../hooks/usePaymentMethods';

/** Un bloque de la banda de confianza: icono, título y texto. */
interface TrustBlock {
  id: string;
  icon: LucideIcon;
  /** Color del icono, tomado de los tokens de la paleta. */
  color: string;
  title: string;
  text: string;
}

/**
 * Banda de confianza: envío, técnicas de impresión, métodos de pago y
 * garantía.
 *
 * El bloque de pagos es el único degradable: los métodos salen de la tabla
 * `payment_methods`, que puede no existir todavía. Si el hook no devuelve
 * métodos, ese bloque no se pinta —ni hueco, ni placeholder— y la banda se
 * queda con los otros tres datos. Nada de esto puede romper la portada.
 */
export function TrustStrip() {
  const { t } = useTranslation('landing');
  const { methods } = usePaymentMethods();

  // Los nombres de los métodos se separan por «·» para que la línea se lea
  // como una enumeración corta («Zelle · Transferencia»).
  const methodNames = methods.map((method) => method.name).join(' · ');

  const blocks: TrustBlock[] = [
    {
      id: 'shipping',
      icon: Truck,
      color: 'var(--electric-blue)',
      title: t('trust.shippingTitle'),
      text: t('trust.shippingText'),
    },
    {
      id: 'techniques',
      icon: Palette,
      color: 'var(--olive)',
      title: t('trust.techniquesTitle'),
      text: t('trust.techniquesText'),
    },
  ];

  // Sin métodos configurados no hay nada que prometer: se omite el bloque.
  if (methodNames.length > 0) {
    blocks.push({
      id: 'payment',
      icon: CreditCard,
      color: 'var(--vibrant-orange)',
      title: t('trust.paymentTitle'),
      text: t('trust.paymentText', { methods: methodNames }),
    });
  }

  blocks.push({
    id: 'guarantee',
    icon: PackageCheck,
    color: 'var(--rose)',
    title: t('trust.guaranteeTitle'),
    text: t('trust.guaranteeText'),
  });

  // La rejilla se ajusta al número real de bloques: cuatro columnas con tres
  // bloques dejaría una celda vacía al final.
  const gridColumns = blocks.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3';

  return (
    <section className="w-full bg-card px-4 py-12 sm:py-14" aria-labelledby="trust-strip-title">
      <div className="mx-auto max-w-7xl">
        <h2
          id="trust-strip-title"
          className="text-center text-2xl font-bold text-foreground sm:text-3xl"
        >
          {t('trust.title')}
        </h2>

        <div className={`mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 ${gridColumns}`}>
          {blocks.map((block) => {
            const Icon = block.icon;

            return (
              <article key={block.id} className="flex flex-col items-start gap-3">
                <span
                  className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-background"
                  style={{ color: block.color }}
                >
                  <Icon size={24} aria-hidden />
                </span>
                <h3 className="text-base font-bold text-foreground">{block.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{block.text}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
