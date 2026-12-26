'use client';

import Link from 'next/link';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';
import type { ReactNode } from 'react';

export function PaymentSettingsRestrictedView({ errorMessage }: { errorMessage?: string | null }) {
  const { t } = useTranslation();

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-4">
      <Link
        href="/settings"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>{t('settings.payments.backToSettings')}</span>
      </Link>

      <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-6 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h1 className="text-base font-bold text-foreground">{t('settings.payments.accessRestrictedTitle')}</h1>
          <p className="text-xs text-muted-foreground">
            {errorMessage || t('settings.payments.accessRestrictedDesc')}
          </p>
        </div>
      </div>
    </div>
  );
}

export function PaymentSettingsShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="space-y-1">
        <Link
          href="/settings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{t('settings.payments.backToSettings')}</span>
        </Link>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          {t('settings.payments.pageTitle')}
        </h1>
        <p className="text-sm text-muted-foreground">{t('settings.payments.pageSubtitle')}</p>
      </div>

      {children}
    </div>
  );
}
