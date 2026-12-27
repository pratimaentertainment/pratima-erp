'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

export function IntegrationsHeader() {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-4">
      <Link
        href="/settings"
        className="p-2 border rounded-lg hover:bg-accent transition-colors"
        title={t('settings.payments.backToSettings')}
      >
        <ChevronLeft className="w-5 h-5 text-muted-foreground" />
      </Link>
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t('settings.integrations.pageTitle')}</h1>
        <p className="text-muted-foreground mt-1">{t('settings.integrations.pageSubtitle')}</p>
      </div>
    </div>
  );
}
