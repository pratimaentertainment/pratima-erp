'use client';

import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

export function StorefrontHeader() {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-3">
      <Link
        href="/settings"
        className="p-2 border rounded-lg hover:bg-accent transition-colors shrink-0"
        title={t('settings.payments.backToSettings')}
      >
        <ChevronLeft className="w-5 h-5 text-muted-foreground" />
      </Link>
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          {t('settings.hub.storefrontManagerTitle')}
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
          {t('settings.storefront.pageSubtitle')}
        </p>
      </div>
    </div>
  );
}
