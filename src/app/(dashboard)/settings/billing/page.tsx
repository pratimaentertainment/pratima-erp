import * as React from 'react';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { type SerializedPlan, type SerializedPlanAddonItem } from './billing-plans-table';
import { BillingSettingsClient, type SerializedBillingTransaction } from './billing-settings-client';
import { ensureAddonPriceListInitialized } from '@/actions/subscription.actions';
import { getCachedSubscriptionPlans, getCachedPlanAddons } from '@/services/catalog-cache.service';

export const metadata: Metadata = {
  title: 'Subscription & Billing - Studio Settings | FRAMIQ',
  description: 'Manage your studio subscription plans, modular add-on capabilities, and Razorpay billing invoices.',
};

export default async function TenantBillingPage() {
  // 1. Enforce authentication and resolve tenant context
  const session = await auth();
  const user = session?.user as { tenantId?: string; role?: string } | undefined;
  const tenantId = user?.tenantId;

  if (!session?.user || !tenantId) {
    redirect('/login');
  }

  await ensureAddonPriceListInitialized();

  // 2. Fetch tenant profile, current subscription, usage quotas, plans, addons, and transactions in parallel
  const [
    tenant,
    tenantSubscription,
    branchCount,
    staffCount,
    allPlans,
    allAddons,
    transactions,
    successfulTxCount,
  ] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        name: true,
        subscriptionStatus: true,
        aiEventCredits: true,
        extraBranchUnits: true,
        extraStaffUnits: true,
        trialEndsAt: true,
        enabledAddons: true,
        referredByDealerId: true,
        firstPaymentDiscountUsed: true,
        referredByDealer: {
          select: {
            dealerCode: true,
            firstPaymentDiscountPercent: true,
            isActive: true,
          },
        },
        createdAt: true,
      },
    }),
    prisma.tenantSubscription.findUnique({
      where: { tenantId },
      include: {
        plan: true,
      },
    }),
    prisma.branch.count({
      where: { tenantId },
    }),
    prisma.user.count({
      where: { tenantId },
    }),
    getCachedSubscriptionPlans(),
    getCachedPlanAddons(),
    prisma.billingTransaction.findMany({
      where: { tenantId },
      orderBy: { transactionDate: 'desc' },
      take: 10,
    }),
    prisma.billingTransaction.count({
      where: { tenantId, status: 'SUCCESS' },
    }),
  ]);

  if (!tenant) {
    redirect('/login');
  }

  // 3. Serialize Decimal fields for Client Component boundary
  const serializedPlans: SerializedPlan[] = allPlans.map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    monthlyPrice: Number(p.monthlyPrice),
    annualPrice: Number(p.annualPrice),
    originalMonthlyPrice: p.originalMonthlyPrice ? Number(p.originalMonthlyPrice) : null,
    originalAnnualPrice: p.originalAnnualPrice ? Number(p.originalAnnualPrice) : null,
    offerBadgeText: p.offerBadgeText,
    isBasePlan: p.isBasePlan,
    sortOrder: p.sortOrder,
    maxBranches: p.maxBranches,
    maxStaff: p.maxStaff,
    features: p.features || [],
    smsCredits: p.smsCredits,
    whatsappCredits: p.whatsappCredits,
    franchiseEnabled: p.franchiseEnabled,
    includedAddons: p.includedAddons,
    isActive: p.isActive,
  }));

  const serializedAddons: SerializedPlanAddonItem[] = allAddons.map((a) => ({
    id: a.id,
    featureKey: a.featureKey,
    name: a.name,
    description: a.description,
    originalMonthlyPrice: a.originalMonthlyPrice ? Number(a.originalMonthlyPrice) : null,
    monthlyPrice: Number(a.monthlyPrice),
    originalAnnualPrice: a.originalAnnualPrice ? Number(a.originalAnnualPrice) : null,
    annualPrice: Number(a.annualPrice),
    billingType: a.billingType,
    creditsIncluded: a.creditsIncluded,
  }));

  // 4. Compute status metrics and trial countdown
  const now = new Date();
  const trialEnds = tenant.trialEndsAt ? new Date(tenant.trialEndsAt) : null;
  const trialDaysRemaining = trialEnds
    ? Math.max(0, Math.ceil((trialEnds.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
    : 0;

  const currentPlan = tenantSubscription?.plan || allPlans[0];
  const isTrial = tenant.subscriptionStatus === 'TRIAL';
  const isActive = tenant.subscriptionStatus === 'ACTIVE';
  const isPastDue = tenant.subscriptionStatus === 'PAST_DUE';

  // 5. First-Payment Partner Discount parameters
  const isFirstPaymentDiscountEligible = !tenant.firstPaymentDiscountUsed && successfulTxCount === 0;
  const initialDealerCode = tenant.referredByDealer?.dealerCode || null;
  const defaultDiscountPercent = tenant.referredByDealer?.isActive
    ? Number(tenant.referredByDealer.firstPaymentDiscountPercent)
    : 0;

  const serializedTransactions: SerializedBillingTransaction[] = transactions.map((tx) => ({
    id: tx.id,
    transactionDateIso: new Date(tx.transactionDate).toISOString(),
    razorpayOrderId: tx.razorpayOrderId,
    razorpayPaymentId: tx.razorpayPaymentId,
    amount: Number(tx.amount),
    status: tx.status,
  }));

  return (
    <BillingSettingsClient
      tenantName={tenant.name}
      subscriptionStatus={tenant.subscriptionStatus}
      isTrial={isTrial}
      isActive={isActive}
      isPastDue={isPastDue}
      trialDaysRemaining={trialDaysRemaining}
      trialEndsAtIso={trialEnds ? trialEnds.toISOString() : null}
      currentPlan={
        currentPlan
          ? {
              id: currentPlan.id,
              name: currentPlan.name,
              maxBranches: currentPlan.maxBranches,
              maxStaff: currentPlan.maxStaff,
            }
          : null
      }
      subscriptionPlanId={tenantSubscription?.planId}
      subscriptionBillingCycle={tenantSubscription?.billingCycle}
      subscriptionEndDateIso={
        tenantSubscription?.endDate ? new Date(tenantSubscription.endDate).toISOString() : null
      }
      branchCount={branchCount}
      staffCount={staffCount}
      aiEventCredits={tenant.aiEventCredits || 0}
      extraBranchUnits={tenant.extraBranchUnits || 0}
      extraStaffUnits={tenant.extraStaffUnits || 0}
      enabledAddons={tenant.enabledAddons || []}
      plans={serializedPlans}
      addons={serializedAddons}
      initialDealerCode={initialDealerCode}
      isFirstPaymentDiscountEligible={isFirstPaymentDiscountEligible}
      defaultDiscountPercent={defaultDiscountPercent}
      transactions={serializedTransactions}
    />
  );
}
