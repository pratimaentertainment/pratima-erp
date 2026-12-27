'use client';

import * as React from 'react';
import { useSyncExternalStore } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { MonthlyRevenueTrend } from '@/services/dashboard.service';
import { BarChart3 } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

interface RevenueTrendChartProps {
  data: MonthlyRevenueTrend[];
  mode?: 'ledger' | 'operational';
}

function formatCurrencyCompact(val: number): string {
  const safeVal = Number.isFinite(val) ? val : 0;
  if (safeVal >= 10000000) {
    return `₹${(safeVal / 10000000).toFixed(1)}Cr`;
  }
  if (safeVal >= 100000) {
    return `₹${(safeVal / 100000).toFixed(1)}L`;
  }
  if (safeVal >= 1000) {
    return `₹${(safeVal / 1000).toFixed(0)}k`;
  }
  return `₹${Math.round(safeVal)}`;
}

function formatINR(val: number): string {
  const safeVal = Number(val || 0);
  return `₹${(Number.isFinite(safeVal) ? safeVal : 0).toLocaleString('en-IN')}`;
}

const CustomTooltip = ({ active, payload, label, revenueLabel, expenseLabel, netMarginLabel }: any) => {
  if (active && payload && payload.length) {
    const revenue = Number(payload.find((p: any) => p.dataKey === 'revenue')?.value || 0);
    const expenses = Number(payload.find((p: any) => p.dataKey === 'expenses')?.value || 0);
    const profit = revenue - expenses;

    return (
      <div className="bg-popover border border-border/80 shadow-lg rounded-xl p-3 text-xs space-y-1.5 min-w-[180px]">
        <p className="font-semibold text-foreground border-b border-border pb-1">
          {label}
        </p>
        <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 font-medium">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            {revenueLabel}:
          </span>
          <span>{formatINR(revenue)}</span>
        </div>
        <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 font-medium">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            {expenseLabel}:
          </span>
          <span>{formatINR(expenses)}</span>
        </div>
        <div className="border-t border-border pt-1 flex items-center justify-between font-bold text-foreground">
          <span>{netMarginLabel}</span>
          <span className={profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
            {formatINR(profit)}
          </span>
        </div>
      </div>
    );
  }
  return null;
};

const emptySubscribe = () => () => {};

export function RevenueTrendChart({ data, mode = 'operational' }: RevenueTrendChartProps) {
  const { t } = useTranslation();
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const safeData = (data || []).map((item) => {
    const rev = Number(item.revenue || 0);
    const exp = Number(item.expenses || 0);
    const safeRev = Number.isFinite(rev) ? rev : 0;
    const safeExp = Number.isFinite(exp) ? exp : 0;
    return {
      ...item,
      revenue: safeRev,
      expenses: safeExp,
      profit: safeRev - safeExp,
    };
  });

  const totalRevenueInPeriod = safeData.reduce((acc, cur) => acc + cur.revenue, 0);
  const totalExpensesInPeriod = safeData.reduce((acc, cur) => acc + cur.expenses, 0);
  const totalProfitInPeriod = totalRevenueInPeriod - totalExpensesInPeriod;
  const hasAnyData = safeData.some((d) => d.revenue > 0 || d.expenses > 0);

  const revenueSeriesLabel = mode === 'ledger' ? t('analytics.revenueLabel') : t('analytics.collectedLabel');
  const expenseSeriesLabel = mode === 'ledger' ? t('analytics.expensesLabel') : t('analytics.paidOutlaysLabel');

  if (!isMounted) {
    return (
      <div className="h-[320px] min-w-0 w-full flex items-center justify-center bg-muted/10 rounded-xl border border-dashed text-muted-foreground text-sm">
        {t('analytics.loadingChart')}
      </div>
    );
  }

  return (
    <div className="space-y-3 min-w-0 w-full">
      {/* Mini Stats Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs border-b pb-3">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <span className="text-muted-foreground block text-[11px]">
              {mode === 'ledger' ? t('analytics.sixMonthRevenue') : t('analytics.sixMonthCollected')}
            </span>
            <span className="font-bold text-sm text-foreground">
              {formatINR(totalRevenueInPeriod)}
            </span>
          </div>
          <div className="border-l pl-4">
            <span className="text-muted-foreground block text-[11px]">
              {mode === 'ledger' ? t('analytics.sixMonthExpenses') : t('analytics.sixMonthPaidOutlays')}
            </span>
            <span className="font-bold text-sm text-rose-600 dark:text-rose-400">
              {formatINR(totalExpensesInPeriod)}
            </span>
          </div>
          <div className="border-l pl-4">
            <span className="text-muted-foreground block text-[11px]">{t('analytics.netStudioMargin')}</span>
            <span
              className={`font-bold text-sm ${
                totalProfitInPeriod >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatINR(totalProfitInPeriod)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium text-xs">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            <span>{mode === 'ledger' ? t('analytics.operatingRevenue') : t('analytics.paymentsCollected')}</span>
          </div>
          <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium text-xs">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            <span>{mode === 'ledger' ? t('analytics.expensesPayouts') : t('analytics.paidOutlaysLabel')}</span>
          </div>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="h-[280px] min-w-0 w-full pt-2 relative">
        {!hasAnyData && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
            <div className="bg-background/90 backdrop-blur-xs border border-dashed border-border rounded-xl px-4 py-3 shadow-xs">
              <BarChart3 className="h-5 w-5 text-muted-foreground mx-auto mb-1.5" />
              <p className="text-xs font-semibold text-foreground">
                {t('analytics.emptyTitle')}
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {t('analytics.emptyDesc')}
              </p>
            </div>
          </div>
        )}
        <ResponsiveContainer width="100%" height={280} minWidth={0}>
          <AreaChart
            data={safeData}
            margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
          >
            <defs>
              <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="expenseGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" opacity={0.6} />
            <XAxis
              dataKey="shortMonth"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
            />
            <YAxis
              width={56}
              tickLine={false}
              axisLine={false}
              tickFormatter={formatCurrencyCompact}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            />
            <Tooltip
              content={
                <CustomTooltip
                  revenueLabel={revenueSeriesLabel}
                  expenseLabel={expenseSeriesLabel}
                  netMarginLabel={t('analytics.netMarginLabel')}
                />
              }
            />
            <Area
              type="monotone"
              dataKey="revenue"
              name={revenueSeriesLabel}
              stroke="#10b981"
              strokeWidth={2.5}
              fillOpacity={1}
              fill="url(#revenueGradient)"
            />
            <Area
              type="monotone"
              dataKey="expenses"
              name={expenseSeriesLabel}
              stroke="#f43f5e"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#expenseGradient)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
