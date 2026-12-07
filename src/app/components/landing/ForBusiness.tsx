import { useTranslation } from 'react-i18next';
import { Building2, MessageCircle, Sparkles, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCompanyInfo } from '../../hooks/useCompanyInfo';

/** Un caso de uso de la sección «Para tu empresa». */
interface BusinessCase {
  id: string;
  icon: LucideIcon;
  /** Color del icono, tomado de los tokens de la paleta. */
  color: string;
  titleKey: string;
  textKey: string;
}

const CASES: BusinessCase[] = [
  {
    id: 'personal',
    icon: User,
    color: 'var(--vibrant-orange)',
    titleKey: 'business.personalTitle',
    textKey: 'business.personalText',
  },
  {
    id: 'corporate',
    icon: Building2,
    color: 'var(--electric-blue)',
    titleKey: 'business.corporateTitle',
    textKey: 'business.corporateText',
  },
  {
    id: 'creative',
    icon: Sparkles,
    color: 'var(--olive)',
    titleKey: 'business.creativeTitle',
    textKey: 'business.creativeText',
  },
];

/**
 * Sección «Para tu empresa».
 *
 * Tres casos de uso (personal, corporativo y creativo), cada uno con su CTA a
 * WhatsApp. El teléfono sale de `company_info`; si viniera vacío, el CTA no se
 * pinta: es preferible no ofrecer el contacto a prometer un enlace roto a
 * `https://wa.me/`.
 */
export function ForBusiness() {
  const { t } = useTranslation('landing');
  const { info } = useCompanyInfo();

  const phone = info.phone.trim();
  const whatsappUrl = phone ? `https://wa.me/${phone}` : null;

  return (
    <section className="w-full bg-background px-4 py-12 sm:py-16" aria-labelledby="for-business-title">
      <div className="mx-auto max-w-7xl">
        <h2
          id="for-business-title"
          className="text-center text-3xl font-bold text-foreground sm:text-4xl"
        >
          {t('business.title')}
        </h2>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {CASES.map((businessCase) => {
            const Icon = businessCase.icon;

            return (
              <article
                key={businessCase.id}
                className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-sm"
              >
                <span
                  className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-background"
                  style={{ color: businessCase.color }}
                >
                  <Icon size={24} aria-hidden />
                </span>
                <h3 className="mt-4 text-lg font-bold text-foreground">
                  {t(businessCase.titleKey)}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                  {t(businessCase.textKey)}
                </p>

                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-transform hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    style={{ backgroundColor: 'var(--vibrant-orange)', color: 'var(--dark-text)' }}
                  >
                    <MessageCircle size={18} aria-hidden />
                    {t('business.cta')}
                  </a>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
