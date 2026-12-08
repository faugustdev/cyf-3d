import { useTranslation } from 'react-i18next';
import { useExchangeRate } from '../hooks/useExchangeRate';
import { formatBolivars, formatUsd } from '../lib/money';

export interface PriceTagProps {
  /** Precio en dólares. */
  amountUsd: number;
  /** Tamaño del precio. */
  size?: 'sm' | 'md' | 'lg';
  /** Añade el prefijo «Desde» (para precios «desde»). */
  from?: boolean;
  /**
   * Muestra la fecha de la tasa BCV.
   *
   * En las rejillas (la card del catálogo) la fecha estorba: ahí se enseña
   * solo el equivalente en bolívares, y la fecha se ve en la ficha, que es
   * donde el cliente se queda con el precio.
   */
  showRateDate?: boolean;
  /** Clase extra del contenedor. */
  className?: string;
}

/** Clases por tamaño del precio en dólares. */
const SIZE_CLASSES: Record<NonNullable<PriceTagProps['size']>, string> = {
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-3xl',
};

/** Formatea la fecha valor de la tasa: «8 de diciembre». */
function formatRateDate(effectiveDate: string): string {
  const [anio, mes, dia] = effectiveDate.split('-').map(Number);
  if (!anio || !mes || !dia) return effectiveDate;
  const fecha = new Date(anio, mes - 1, dia);
  return new Intl.DateTimeFormat('es-VE', { day: 'numeric', month: 'long' }).format(fecha);
}

/**
 * Precio de un producto: dólares y su cotización en bolívares.
 *
 * El precio en dólares es el que manda. El de bolívares es la misma cifra
 * convertida con la tasa del BCV del día, y siempre lleva la fecha de esa
 * tasa: un cliente tiene que poder ver de cuándo es la cotización.
 *
 * Si no hay tasa, o si la consulta falla, se muestra solo el precio en
 * dólares. Es preferible a cotizar con un número que nadie ha confirmado.
 */
export function PriceTag({
  amountUsd,
  size = 'md',
  from = false,
  showRateDate = true,
  className = '',
}: PriceTagProps) {
  const { t } = useTranslation('common');
  const { rate, effectiveDate, isStale } = useExchangeRate();

  const bolivares = rate !== null ? amountUsd * rate : null;

  return (
    <span className={`inline-flex flex-col gap-0.5 ${className}`}>
      <span className={`font-bold ${SIZE_CLASSES[size]}`} style={{ color: 'var(--vibrant-orange)' }}>
        {from ? `${t('price.from')} ` : ''}
        {formatUsd(amountUsd)}
      </span>

      {bolivares !== null && effectiveDate !== null && (
        <span className="text-xs text-muted-foreground">
          ≈ {formatBolivars(bolivares)}
          {showRateDate && (
            <>
              {' · '}
              {t('price.bcvRate', { date: formatRateDate(effectiveDate) })}
              {isStale && ` · ${t('price.stale')}`}
            </>
          )}
        </span>
      )}
    </span>
  );
}
