'use client';

import { useTranslation } from '@/providers/i18n-context';

export function TeamHeader() {
  const { t } = useTranslation();

  return (
    <div>
      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t('settings.team.pageTitle')}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{t('settings.team.pageSubtitle')}</p>
    </div>
  );
}
