import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Check, Loader2, TrendingUp } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  fetchLatestExchangeRate,
  upsertExchangeRate,
  USD,
  type ExchangeRate,
} from '../../lib/api/exchangeRatesApi';

/** Fecha de hoy en formato YYYY-MM-DD, en hora local. */
function hoy(): string {
  const ahora = new Date();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

/** Formatea la fecha valor de la tasa. */
function formatDate(effectiveDate: string): string {
  const [anio, mes, dia] = effectiveDate.split('-').map(Number);
  if (!anio || !mes || !dia) return effectiveDate;
  return new Intl.DateTimeFormat('es-VE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(anio, mes - 1, dia));
}

/**
 * Tasa de cambio del día.
 *
 * Los precios de la web están en dólares y el cliente paga en bolívares: esta
 * pantalla es la que mantiene al día la cotización que la web muestra junto a
 * cada precio. Una sola cifra, la del BCV, y la fecha a la que corresponde.
 *
 * Guardar es idempotente por fecha: si se corrige la tasa de hoy, se
 * sobrescribe en lugar de crear una segunda fila para el mismo día.
 */
export function AdminExchangeRatePage() {
  const [current, setCurrent] = useState<ExchangeRate | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rateValue, setRateValue] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(hoy());

  async function load() {
    try {
      const found = await fetchLatestExchangeRate();
      setCurrent(found);
      if (found) {
        setRateValue(String(found.rateValue));
        setEffectiveDate(found.effectiveDate);
      }
    } catch (error) {
      console.error('[AdminExchangeRate] no se pudo leer la tasa', error);
      toast.error('No se pudo leer la tasa de cambio');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const valor = Number(rateValue.replace(',', '.'));

    if (!Number.isFinite(valor) || valor <= 0) {
      toast.error('La tasa tiene que ser un número mayor que cero');
      return;
    }

    setSaving(true);
    try {
      const guardada = await upsertExchangeRate({
        currencyType: USD,
        rateValue: valor,
        effectiveDate,
      });
      setCurrent(guardada);
      toast.success(`Tasa del ${formatDate(guardada.effectiveDate)} guardada`);
    } catch (error) {
      console.error('[AdminExchangeRate] no se pudo guardar la tasa', error);
      toast.error(
        error instanceof Error ? error.message : 'No se pudo guardar la tasa de cambio',
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight">Tasa de cambio</h2>
        <p className="text-muted-foreground font-medium mt-2">
          La cotización del BCV que la web muestra junto a los precios. Los precios
          se guardan en dólares; esta tasa es la que los convierte a bolívares.
        </p>
      </div>

      {/* Cotización vigente */}
      <div className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <TrendingUp size={16} aria-hidden />
          Cotización vigente
        </div>
        {current ? (
          <div className="mt-3">
            <p className="text-3xl font-extrabold text-foreground">
              1 USD = {current.rateValue.toLocaleString('es-VE', {
                minimumFractionDigits: 4,
                maximumFractionDigits: 4,
              })}{' '}
              Bs.
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Fecha valor: {formatDate(current.effectiveDate)}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            Todavía no hay ninguna tasa. Mientras no la pongas, la web muestra los
            precios solo en dólares.
          </p>
        )}
      </div>

      {/* Formulario */}
      <form onSubmit={handleSave} className="rounded-xl border border-border bg-card p-5 space-y-4">
        <h3 className="text-lg font-bold text-foreground">Guardar la tasa del día</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="tasa-valor" className="text-xs font-semibold text-muted-foreground">
              1 USD en bolívares
            </label>
            <Input
              id="tasa-valor"
              value={rateValue}
              onChange={(e) => setRateValue(e.target.value)}
              placeholder="936,9604"
              inputMode="decimal"
              className="h-9"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="tasa-fecha" className="text-xs font-semibold text-muted-foreground">
              Fecha valor
            </label>
            <Input
              id="tasa-fecha"
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="h-9"
            />
          </div>
        </div>

        <Button type="submit" disabled={saving} className="font-bold">
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          Guardar tasa
        </Button>
      </form>
    </div>
  );
}
