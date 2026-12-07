import { Input } from '@/app/components/ui/input';
import { Switch } from '@/app/components/ui/switch';
import { parseMoney, formatMoney } from '@/app/lib/money';
import { useTranslation } from 'react-i18next';
import { calculateLaborCosts, useSublimationCalculator } from '@/app/store/calculator';

type Props = {
  mo: ReturnType<typeof useSublimationCalculator>['state']['labor'];
  onChange: (patch: Partial<Props['mo']>) => void;
  readOnly?: boolean;
};

export function SublimationLaborCard({ mo, onChange, readOnly = false }: Props) {
  const { t } = useTranslation('calculator');
  // El modelo de mano de obra guarda salario mensual y horas al mes: la
  // tarifa por hora que edita la interfaz es un valor derivado de ambos.
  const hourlyRate = mo.hoursPerMonth > 0 ? mo.salary / mo.hoursPerMonth : 0;
  // Se reutiliza el cálculo del motor de totales para que la cifra mostrada
  // no diverja del coste que realmente se aplica.
  const perUnit = calculateLaborCosts(mo);

  return (
    <div className="card bg-card border border-border rounded-2xl shadow-sm p-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{t('sections.labor')}</h3>
          <p className="text-sm text-muted-foreground">{t('descriptions.laborSublim')}</p>
        </div>
        <Switch checked={mo.enabled} onCheckedChange={(v) => onChange({ enabled: v })} disabled={readOnly} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="space-y-1">
          <span className="text-xs text-muted-foreground">{t('fields.setupMin')}</span>
          <Input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            value={mo.setupMinutes}
            onChange={(e) => onChange({ setupMinutes: parseMoney(e.target.value) })}
            disabled={readOnly}
          />
        </div>
        <div className="space-y-1">
          <span className="text-xs text-muted-foreground">{t('fields.runPerUnit')}</span>
          <Input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            value={mo.runMinutesPerUnit}
            onChange={(e) => onChange({ runMinutesPerUnit: parseMoney(e.target.value) })}
            disabled={readOnly}
          />
        </div>
        <div className="space-y-1">
          <span className="text-xs text-muted-foreground">{t('fields.hourlyRate')}</span>
          <Input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            value={hourlyRate}
            onChange={(e) => onChange({ salary: parseMoney(e.target.value) * mo.hoursPerMonth })}
            disabled={readOnly}
          />
        </div>
        <div className="space-y-1">
          <span className="text-xs text-muted-foreground">{t('fields.laborPerUnit')}</span>
          <div className="text-sm font-semibold">{formatMoney(perUnit, 'USD')}</div>
        </div>
      </div>
    </div>
  );
}
