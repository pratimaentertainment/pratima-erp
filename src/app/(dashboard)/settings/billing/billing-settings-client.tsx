'use client';

import * as React from 'react';
import {
  CreditCard,
  Sparkles,
  Building2,
  Users,
  ShieldCheck,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Receipt,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  BillingPlansTable,
  type SerializedPlan,
  type SerializedPlanAddonItem,
} from './billing-plans-table';
import { useTranslation } from '@/providers/i18n-context';

export interface SerializedBillingTransaction {
  id: string;
  transactionDateIso: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  amount: number;
  status: string;
}

export interface BillingSettingsClientProps {
  tenantName: string;
  subscriptionStatus: string;
  isTrial: boolean;
  isActive: boolean;
  isPastDue: boolean;
  trialDaysRemaining: number;
  trialEndsAtIso: string | null;
  currentPlan: {
    id: string;
    name: string;
    maxBranches: number;
    maxStaff: number;
  } | null;
  subscriptionPlanId?: string;
  subscriptionBillingCycle?: string | null;
  subscriptionEndDateIso: string | null;
  branchCount: number;
  staffCount: number;
  aiEventCredits: number;
  extraBranchUnits: number;
  extraStaffUnits: number;
  enabledAddons: string[];
  plans: SerializedPlan[];
  addons: SerializedPlanAddonItem[];
  initialDealerCode: string | null;
  isFirstPaymentDiscountEligible: boolean;
  defaultDiscountPercent: number;
  transactions: SerializedBillingTransaction[];
}

export function BillingSettingsClient({
  tenantName,
  subscriptionStatus,
  isTrial,
  isActive,
  isPastDue,
  trialDaysRemaining,
  trialEndsAtIso,
  currentPlan,
  subscriptionPlanId,
  subscriptionBillingCycle,
  subscriptionEndDateIso,
  branchCount,
  staffCount,
  aiEventCredits,
  extraBranchUnits,
  extraStaffUnits,
  enabledAddons,
  plans,
  addons,
  initialDealerCode,
  isFirstPaymentDiscountEligible,
  defaultDiscountPercent,
  transactions,
}: BillingSettingsClientProps) {
  const { t } = useTranslation();

  const trialEndLabel = trialEndsAtIso
    ? new Date(trialEndsAtIso).toLocaleDateString('en-IN', { dateStyle: 'long' })
    : t('settings.billing.trialDescSoon');

  const subscriptionCycleLabel =
    subscriptionBillingCycle === 'ANNUAL'
      ? t('settings.billing.annualBilling')
      : t('settings.billing.monthlyBilling');

  const subscriptionEndLabel = subscriptionEndDateIso
    ? new Date(subscriptionEndDateIso).toLocaleDateString('en-IN', { dateStyle: 'long' })
    : null;

  return (
    <div className="flex-1 space-y-8 p-6 sm:p-8 max-w-6xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight font-heading text-foreground">
              {t('settings.billing.pageTitle')}
            </h1>
            <Badge
              variant="outline"
              className={
                isActive
                  ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-bold'
                  : isTrial
                  ? 'border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/10 font-bold'
                  : 'border-destructive/30 text-destructive bg-destructive/10 font-bold'
              }
            >
              {subscriptionStatus}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            {t('settings.billing.pageSubtitle')}
          </p>
        </div>
      </div>

      {/* Subscription Status Alert Banner */}
      {isTrial && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-foreground">
                {t('settings.billing.trialTitle', {
                  days: trialDaysRemaining,
                  unit: trialDaysRemaining === 1 ? t('settings.billing.daySingle') : t('settings.billing.dayPlural'),
                })}
              </h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('settings.billing.trialDescPrefix')}{' '}
                <span className="font-semibold text-foreground">{trialEndLabel}</span>
                {t('settings.billing.trialDescSuffix')}
              </p>
            </div>
          </div>
        </div>
      )}

      {isActive && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-foreground">
                {t('settings.billing.activeSubTitle', {
                  plan: currentPlan?.name ?? t('settings.billing.studioPlanFallback'),
                })}
              </h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                {subscriptionEndLabel
                  ? t('settings.billing.activeSubDescUntil', {
                      date: subscriptionEndLabel,
                      cycle: subscriptionCycleLabel,
                    })
                  : t('settings.billing.activeSubUnlimited')}
              </p>
            </div>
          </div>
        </div>
      )}

      {isPastDue && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-destructive/20 text-destructive flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-destructive">{t('settings.billing.pastDueTitle')}</h4>
              <p className="text-xs text-muted-foreground mt-0.5">{t('settings.billing.pastDueDesc')}</p>
            </div>
          </div>
        </div>
      )}

      {/* Resource Utilization & Current Quota Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Branch Quota Card */}
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-semibold uppercase tracking-wider">
                {t('settings.billing.cardBranches')}
              </span>
              <Building2 className="h-4 w-4 text-primary" />
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-2xl font-bold font-heading text-foreground">
              {branchCount}{' '}
              <span className="text-xs font-normal text-muted-foreground">
                / {currentPlan ? currentPlan.maxBranches + extraBranchUnits : 1}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {t('settings.billing.basePlusExtraBranches', {
                base: currentPlan?.maxBranches || 1,
                extra: extraBranchUnits,
              })}
            </p>
          </CardContent>
        </Card>

        {/* Staff Quota Card */}
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-semibold uppercase tracking-wider">
                {t('settings.billing.cardLoginStaff')}
              </span>
              <Users className="h-4 w-4 text-primary" />
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-2xl font-bold font-heading text-foreground">
              {staffCount}{' '}
              <span className="text-xs font-normal text-muted-foreground">
                / {currentPlan ? currentPlan.maxStaff + extraStaffUnits * 5 : 3}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {t('settings.billing.basePlusExtraStaff', {
                base: currentPlan?.maxStaff || 3,
                extra: extraStaffUnits * 5,
              })}
            </p>
          </CardContent>
        </Card>

        {/* AI Event Credits Wallet */}
        <Card className="shadow-xs border-primary/30 bg-primary/5">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                {t('settings.billing.cardAiCredits')}
              </span>
              <Sparkles className="h-4 w-4 text-primary" />
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-2xl font-bold font-heading text-foreground">
              {aiEventCredits}{' '}
              <span className="text-xs font-normal text-muted-foreground">
                {t('settings.billing.unlockedCreditsSuffix')}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">{t('settings.billing.aiCreditsSub')}</p>
          </CardContent>
        </Card>

        {/* Enabled Add-ons Count */}
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-semibold uppercase tracking-wider">
                {t('settings.billing.cardActiveAddons')}
              </span>
              <Sparkles className="h-4 w-4 text-primary" />
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-2xl font-bold font-heading text-foreground">{enabledAddons.length}</div>
            <p className="text-[11px] text-muted-foreground">{t('settings.billing.activeAddonsSub')}</p>
          </CardContent>
        </Card>

        {/* Security & Gateways */}
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-semibold uppercase tracking-wider">
                {t('settings.billing.cardGatewayStatus')}
              </span>
              <CreditCard className="h-4 w-4 text-muted-foreground" />
            </div>
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="text-sm font-bold text-foreground">{t('settings.billing.razorpayAutoSync')}</div>
            <p className="text-[11px] text-muted-foreground">{t('settings.billing.instantActivationSub')}</p>
          </CardContent>
        </Card>
      </div>

      {/* Available Plans & Modular Add-on Customizer */}
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold font-heading text-foreground">
            {t('settings.billing.availablePlansTitle')}
          </h2>
          <p className="text-xs text-muted-foreground">{t('settings.billing.availablePlansDesc')}</p>
        </div>

        <BillingPlansTable
          plans={plans}
          addons={addons}
          currentPlanId={subscriptionPlanId}
          currentBillingCycle={subscriptionBillingCycle ?? undefined}
          subscriptionStatus={subscriptionStatus}
          initialEnabledAddons={enabledAddons}
          initialDealerCode={initialDealerCode}
          isFirstPaymentDiscountEligible={isFirstPaymentDiscountEligible}
          defaultDiscountPercent={defaultDiscountPercent}
          aiEventCredits={aiEventCredits}
          extraBranchUnits={extraBranchUnits}
          extraStaffUnits={extraStaffUnits}
          branchCount={branchCount}
          staffCount={staffCount}
        />
      </div>

      {/* Recent Billing Transactions History */}
      <div className="space-y-4 pt-4">
        <div>
          <h2 className="text-lg font-bold font-heading text-foreground">
            {t('settings.billing.paymentHistoryTitle')}
          </h2>
          <p className="text-xs text-muted-foreground">
            {t('settings.billing.paymentHistoryDesc', { name: tenantName })}
          </p>
        </div>

        {transactions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/80 p-8 text-center text-muted-foreground">
            <Receipt className="h-8 w-8 mx-auto text-muted-foreground/60 mb-2" />
            <p className="text-sm font-medium">{t('settings.billing.noTxTitle')}</p>
            <p className="text-xs text-muted-foreground/80 mt-1">{t('settings.billing.noTxDesc')}</p>
          </div>
        ) : (
          <div className="rounded-xl border border-border/80 overflow-hidden bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border/60 text-muted-foreground uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">{t('settings.billing.colDate')}</th>
                    <th className="py-3 px-4">{t('settings.billing.colOrderId')}</th>
                    <th className="py-3 px-4">{t('settings.billing.colPaymentId')}</th>
                    <th className="py-3 px-4">{t('settings.billing.colAmount')}</th>
                    <th className="py-3 px-4">{t('quotations.colStatus')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4 text-foreground font-medium">
                        {new Date(tx.transactionDateIso).toLocaleDateString('en-IN', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-muted-foreground">
                        {tx.razorpayOrderId || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-muted-foreground">
                        {tx.razorpayPaymentId || '—'}
                      </td>
                      <td className="py-3 px-4 font-bold text-foreground">
                        ₹{tx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4">
                        <Badge
                          variant="outline"
                          className={
                            tx.status === 'SUCCESS'
                              ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 text-[10px]'
                              : tx.status === 'PENDING'
                              ? 'border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/10 text-[10px]'
                              : 'border-destructive/30 text-destructive bg-destructive/10 text-[10px]'
                          }
                        >
                          {tx.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Security & GST Compliance Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-border/40 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>{t('settings.billing.footerSecurity')}</span>
        </div>
        <span>{t('settings.billing.footerGst')}</span>
      </div>
    </div>
  );
}
