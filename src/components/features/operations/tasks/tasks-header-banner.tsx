'use client';

import Link from 'next/link';
import { Info, ArrowRight } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

export function TasksHeaderBanner() {
  const { t } = useTranslation();

  return (
    <>
      <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>
            {t('opsHub.tasks.bannerPart1')}{' '}
            <strong className="text-foreground">{t('opsHub.tasks.bannerPart2')}</strong>
            {t('opsHub.tasks.bannerPart3')}{' '}
            <strong className="text-foreground">{t('nav.postProduction')}</strong>.
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/operations/bookings"
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
          >
            <span>{t('nav.bookingsAndProjects')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/operations/post-production"
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
          >
            <span>{t('nav.postProduction')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">{t('opsHub.tasks.pageTitle')}</h2>
          <p className="text-muted-foreground">{t('opsHub.tasks.pageDesc')}</p>
        </div>
      </div>
    </>
  );
}
