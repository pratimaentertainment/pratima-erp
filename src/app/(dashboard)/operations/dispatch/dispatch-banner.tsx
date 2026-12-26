'use client';

import Link from 'next/link';
import { Info, ArrowRight } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

export function DispatchScheduleBanner() {
  const { t } = useTranslation();

  return (
    <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
        <span>
          <strong className="text-foreground">{t('dispatch.crossStudioViewBold')}</strong>{' '}
          {t('dispatch.crossStudioBannerMid')}{' '}
          <strong className="text-foreground">{t('dispatch.manageProjectPathBold')}</strong>.
        </span>
      </div>
      <Link
        href="/operations/bookings"
        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline shrink-0"
      >
        <span>{t('dispatch.goToBookingsProjects')}</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}
