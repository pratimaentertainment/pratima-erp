'use client';

import { useTranslation } from '@/providers/i18n-context';

export function AgreementsHeader() {
  const { t } = useTranslation();

  return (
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t('settings.agreements.pageTitle')}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{t('settings.agreements.pageSubtitle')}</p>
    </div>
  );
}
