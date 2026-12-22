'use client';

import { useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, RefreshCw, LifeBuoy, LayoutDashboard } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { buildErrorRef, reportClientError } from '@/lib/monitoring/error-reporter';
import { getSupportReportUrl } from '@/config/support';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const pathname = usePathname();
  const errorRef = useMemo(() => buildErrorRef(error, 'dashboard-error'), [error]);

  useEffect(() => {
    reportClientError(error, {
      source: 'dashboard-error',
      url: pathname || undefined,
      digest: error?.digest,
    });
  }, [error, pathname]);

  const reportHref = getSupportReportUrl({
    url: pathname || undefined,
    ref: errorRef,
  });

  return (
    <div className="flex-1 flex items-center justify-center p-6 md:p-10 min-h-[60vh]">
      <Card className="max-w-lg w-full border-destructive/25 bg-card shadow-lg">
        <CardHeader className="text-center pb-3">
          <div className="mx-auto w-12 h-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mb-3">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl font-semibold text-foreground">
            Unable to load this screen
          </CardTitle>
          <CardDescription className="text-sm text-muted-foreground mt-1">
            We hit an unexpected issue while loading this page. Your studio data
            is untouched — try reloading or send this quick error reference to
            our support team.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 text-center">
          <div className="inline-flex items-center gap-2 rounded-md border border-border bg-muted/60 px-3 py-1.5 text-xs font-mono text-foreground">
            <span>Reference Code:</span>
            <span className="font-semibold">{errorRef}</span>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <Button
              onClick={() => reset()}
              variant="default"
              className="w-full sm:w-auto gap-2"
            >
              <RefreshCw className="h-4 w-4" />
              Try Again
            </Button>

            <Link
              href={reportHref}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'w-full sm:w-auto gap-2 inline-flex items-center justify-center'
              )}
            >
              <LifeBuoy className="h-4 w-4" />
              Report this Problem
            </Link>

            <Link
              href="/dashboard"
              className={cn(
                buttonVariants({ variant: 'ghost' }),
                'w-full sm:w-auto gap-2 inline-flex items-center justify-center'
              )}
            >
              <LayoutDashboard className="h-4 w-4" />
              Dashboard
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
