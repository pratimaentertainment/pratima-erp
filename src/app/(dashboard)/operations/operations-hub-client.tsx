'use client';

import * as React from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { FolderKanban, Camera, CheckSquare, Truck, HardDrive, Calendar, ArrowRight } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

interface OperationsHubClientProps {
  metrics: {
    activeProjects: number;
    upcomingShoots: number;
    pendingTasks: number;
  };
}

export function OperationsHubClient({ metrics }: OperationsHubClientProps) {
  const { t } = useTranslation();

  return (
    <div className="flex-1 space-y-6 p-8 pt-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">{t('opsHub.summary.title')}</h2>
          <p className="text-muted-foreground text-sm mt-1">
            {t('opsHub.summary.subtitlePrefix')}{' '}
            <strong>{t('nav.bookingsAndProjects')}</strong>.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/operations/bookings"
            className={buttonVariants({
              variant: 'default',
              className: 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs gap-1.5 font-medium',
            })}
          >
            <span>{t('opsHub.summary.openBookingsBtn')}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* Core Operational KPI Metrics */}
      <div className="grid gap-4 md:grid-cols-3">
        <Link href="/operations/bookings" className="group">
          <Card className="hover:border-primary/50 transition-all group-hover:shadow-xs cursor-pointer h-full">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">
                {t('nav.bookingsAndProjects')}
              </CardTitle>
              <FolderKanban className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.activeProjects}</div>
              <p className="text-xs text-muted-foreground mt-1">{t('opsHub.summary.bookingsDesc')}</p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/calendar" className="group">
          <Card className="hover:border-primary/50 transition-all group-hover:shadow-xs cursor-pointer h-full">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">
                {t('opsHub.summary.upcomingShootsTitle')}
              </CardTitle>
              <Camera className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.upcomingShoots}</div>
              <p className="text-xs text-muted-foreground mt-1">{t('opsHub.summary.upcomingShootsDesc')}</p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/tasks" className="group">
          <Card className="hover:border-primary/50 transition-all group-hover:shadow-xs cursor-pointer h-full">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">
                {t('opsHub.summary.pendingTasksTitle')}
              </CardTitle>
              <CheckSquare className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.pendingTasks}</div>
              <p className="text-xs text-muted-foreground mt-1">{t('opsHub.summary.pendingTasksDesc')}</p>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Core Operational Workflows */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Link href="/operations/bookings" className="group">
          <Card className="hover:border-primary transition-all group-hover:shadow-xs cursor-pointer h-full border-indigo-200/60 dark:border-indigo-950/60 bg-gradient-to-b from-indigo-50/10 to-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">
                {t('nav.bookingsAndProjects')}
              </CardTitle>
              <FolderKanban className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            </CardHeader>
            <CardContent>
              <div className="text-base font-semibold text-foreground">
                {t('opsHub.summary.projectWorkspacesTitle')}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {t('opsHub.summary.projectWorkspacesDesc')}
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/calendar" className="group">
          <Card className="hover:border-primary transition-all group-hover:shadow-xs cursor-pointer h-full border-amber-200/60 dark:border-amber-950/60 bg-gradient-to-b from-amber-50/10 to-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">
                {t('opsHub.summary.shootCalendarTitle')}
              </CardTitle>
              <Calendar className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </CardHeader>
            <CardContent>
              <div className="text-base font-semibold text-foreground">
                {t('opsHub.summary.studioScheduleTitle')}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {t('opsHub.summary.studioScheduleDesc')}
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/dispatch" className="group">
          <Card className="hover:border-primary transition-all group-hover:shadow-xs cursor-pointer h-full border-blue-200/60 dark:border-blue-950/60 bg-gradient-to-b from-blue-50/10 to-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">
                {t('opsHub.summary.crewGearDispatchTitle')}
              </CardTitle>
              <Truck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </CardHeader>
            <CardContent>
              <div className="text-base font-semibold text-foreground">
                {t('opsHub.summary.logisticsCallSheetsTitle')}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {t('opsHub.summary.logisticsCallSheetsDesc')}
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/data-ingestion" className="group">
          <Card className="hover:border-primary transition-all group-hover:shadow-xs cursor-pointer h-full border-emerald-200/60 dark:border-emerald-950/60 bg-gradient-to-b from-emerald-50/10 to-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">
                {t('opsHub.summary.rawDataBackupTitle')}
              </CardTitle>
              <HardDrive className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </CardHeader>
            <CardContent>
              <div className="text-base font-semibold text-foreground">
                {t('opsHub.summary.mediaIngestPayoutsTitle')}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {t('opsHub.summary.mediaIngestPayoutsDesc')}
              </p>
            </CardContent>
          </Card>
        </Link>
      </div>
    </div>
  );
}
