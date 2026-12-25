'use client';

import { useCallback, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Wrench, X, Clock, LifeBuoy, RefreshCw } from 'lucide-react';
import type { MaintenanceConfig } from '@/config/maintenance';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/providers/i18n-context';

const DISMISS_EVENT = 'framiq-maintenance-dismissed';

export function MaintenanceBanner({ config }: { config: MaintenanceConfig }) {
  const { t } = useTranslation();
  const storageKey = `framiq_maint_dismissed_${config.fingerprint}`;

  const subscribe = useCallback((callback: () => void) => {
    window.addEventListener(DISMISS_EVENT, callback);
    window.addEventListener('storage', callback);
    return () => {
      window.removeEventListener(DISMISS_EVENT, callback);
      window.removeEventListener('storage', callback);
    };
  }, []);

  const getSnapshot = useCallback(() => {
    try {
      return window.sessionStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  }, [storageKey]);

  const dismissed = useSyncExternalStore(subscribe, getSnapshot, () => false);

  if (!config.notice || dismissed) {
    return null;
  }

  function handleDismiss() {
    try {
      window.sessionStorage.setItem(storageKey, '1');
      window.dispatchEvent(new Event(DISMISS_EVENT));
    } catch {
      // Ignore storage failures in private browsing
    }
  }

  return (
    <div
      role="status"
      className="print:hidden w-full border-b border-amber-300/60 bg-amber-50/90 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100 px-4 py-2 text-xs flex items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <Wrench className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
        <span className="font-medium truncate">{config.notice}</span>
        {config.eta && (
          <span className="inline-flex items-center gap-1 rounded bg-amber-200/70 dark:bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-medium">
            <Clock className="h-3 w-3" />
            {t('maintenance.etaLabel', { eta: config.eta })}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label={t('maintenance.dismissNotice')}
        className="p-1 rounded hover:bg-amber-200/60 dark:hover:bg-amber-500/20 transition-colors shrink-0"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function MaintenanceLockScreen({ config }: { config: MaintenanceConfig }) {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <Card className="max-w-lg w-full border-amber-300/70 dark:border-amber-500/30 shadow-lg">
        <CardHeader className="text-center pb-3">
          <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-3">
            <Wrench className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl font-semibold text-foreground">
            {t('maintenance.screenTitle')}
          </CardTitle>
          <CardDescription className="text-sm text-muted-foreground mt-1">
            {config.notice || t('maintenance.defaultMessage')}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 text-center">
          {config.eta && (
            <div className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/60 px-3 py-1.5 text-xs font-medium text-foreground">
              <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>{t('maintenance.expectedCompletion', { eta: config.eta })}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <Button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full sm:w-auto gap-2"
            >
              <RefreshCw className="h-4 w-4" />
              {t('maintenance.refreshStatus')}
            </Button>

            <Link
              href="/support"
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'w-full sm:w-auto gap-2 inline-flex items-center justify-center'
              )}
            >
              <LifeBuoy className="h-4 w-4" />
              {t('maintenance.helpAndSupport')}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
