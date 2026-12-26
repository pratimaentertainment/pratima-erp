'use client';

import { useTranslation } from '@/providers/i18n-context';

export function SecurityHeader() {
  const { t } = useTranslation();

  return (
    <div>
      <h3 className="text-lg font-medium">{t('profile.security.pageTitle')}</h3>
      <p className="text-sm text-muted-foreground">{t('profile.security.pageSubtitle')}</p>
    </div>
  );
}

export function SecurityLoadingFallback() {
  const { t } = useTranslation();

  return <div className="p-4 text-sm text-muted-foreground">{t('profile.security.loadingControls')}</div>;
}
