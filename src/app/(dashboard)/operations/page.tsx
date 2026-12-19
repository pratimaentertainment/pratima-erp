import * as React from 'react';
import Link from 'next/link';
import { getOperationsMetricsAction } from '@/actions/operations.actions';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { FolderKanban, Camera, CheckSquare, Truck, HardDrive, Calendar, ArrowRight } from 'lucide-react';

export default async function OperationsDashboard() {
  const metricsRes = await getOperationsMetricsAction();
  const metrics = metricsRes.success ? metricsRes.data : { activeProjects: 0, upcomingShoots: 0, pendingTasks: 0 };

  return (
    <div className="flex-1 space-y-6 p-8 pt-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Operations Summary</h2>
          <p className="text-muted-foreground text-sm mt-1">
            Cross-studio snapshot and quick shortcuts. To run any shoot end-to-end, open <strong>Bookings &amp; Projects</strong>.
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
            <span>Open Bookings &amp; Projects</span>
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
                Bookings &amp; Projects
              </CardTitle>
              <FolderKanban className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.activeProjects}</div>
              <p className="text-xs text-muted-foreground mt-1">Confirmed bookings &amp; projects in progress</p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/calendar" className="group">
          <Card className="hover:border-primary/50 transition-all group-hover:shadow-xs cursor-pointer h-full">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">Upcoming Shoots</CardTitle>
              <Camera className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.upcomingShoots}</div>
              <p className="text-xs text-muted-foreground mt-1">Scheduled future shoots &amp; events</p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/tasks" className="group">
          <Card className="hover:border-primary/50 transition-all group-hover:shadow-xs cursor-pointer h-full">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">Pending Tasks</CardTitle>
              <CheckSquare className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metrics.pendingTasks}</div>
              <p className="text-xs text-muted-foreground mt-1">Operational tasks pending completion</p>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Core Operational Workflows */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Link href="/operations/bookings" className="group">
          <Card className="hover:border-primary transition-all group-hover:shadow-xs cursor-pointer h-full border-indigo-200/60 dark:border-indigo-950/60 bg-gradient-to-b from-indigo-50/10 to-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">Bookings &amp; Projects</CardTitle>
              <FolderKanban className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            </CardHeader>
            <CardContent>
              <div className="text-base font-semibold text-foreground">Project Workspaces</div>
              <p className="text-xs text-muted-foreground mt-1">Open any confirmed booking to manage functions, editing, gallery &amp; payments</p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/calendar" className="group">
          <Card className="hover:border-primary transition-all group-hover:shadow-xs cursor-pointer h-full border-amber-200/60 dark:border-amber-950/60 bg-gradient-to-b from-amber-50/10 to-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">Shoot Calendar</CardTitle>
              <Calendar className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </CardHeader>
            <CardContent>
              <div className="text-base font-semibold text-foreground">Studio Schedule</div>
              <p className="text-xs text-muted-foreground mt-1">Monthly &amp; weekly visual schedule across all studio branches</p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/dispatch" className="group">
          <Card className="hover:border-primary transition-all group-hover:shadow-xs cursor-pointer h-full border-blue-200/60 dark:border-blue-950/60 bg-gradient-to-b from-blue-50/10 to-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">Crew &amp; Gear Dispatch</CardTitle>
              <Truck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </CardHeader>
            <CardContent>
              <div className="text-base font-semibold text-foreground">Logistics &amp; Call Sheets</div>
              <p className="text-xs text-muted-foreground mt-1">Assign staff/freelancers, reserve camera gear &amp; send WhatsApp call sheets</p>
            </CardContent>
          </Card>
        </Link>

        <Link href="/operations/data-ingestion" className="group">
          <Card className="hover:border-primary transition-all group-hover:shadow-xs cursor-pointer h-full border-emerald-200/60 dark:border-emerald-950/60 bg-gradient-to-b from-emerald-50/10 to-card">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium group-hover:text-primary transition-colors">Raw Data Backup</CardTitle>
              <HardDrive className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </CardHeader>
            <CardContent>
              <div className="text-base font-semibold text-foreground">Media Ingest &amp; Payouts</div>
              <p className="text-xs text-muted-foreground mt-1">Log card dumps, verify checksums, and unlock crew payout eligibility</p>
            </CardContent>
          </Card>
        </Link>
      </div>
    </div>
  );
}
