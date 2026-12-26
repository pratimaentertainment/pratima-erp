'use client';

import { useTranslation } from '@/providers/i18n-context';

export function TenantHeader() {
  const { t } = useTranslation();

  return (
    <div>
      <h2 className="text-3xl font-bold tracking-tight text-foreground">{t('settings.tenant.pageTitle')}</h2>
      <p className="text-sm text-muted-foreground mt-1">{t('settings.tenant.pageSubtitle')}</p>
    </div>
  );
}
