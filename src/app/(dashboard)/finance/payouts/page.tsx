import React from 'react';
import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { getPendingFreelancerPayoutsAction } from '@/actions/payout.actions';
import { FreelancerPayoutWorkbench } from '@/components/features/finance/payouts/freelancer-payout-workbench';

export const metadata = {
  title: 'Freelancer Crew Payouts & TDS | FRAMIQ',
  description: 'Multi-mode disbursement workbench for freelance photographers, cinematographers, and crew with statutory TDS withholding.',
};

export default async function FreelancerPayoutsPage() {
  const session = await auth();
  const user = session?.user as any;

  if (!user?.tenantId) {
    redirect('/login');
  }

  const payoutsRes = await getPendingFreelancerPayoutsAction();

  const data = payoutsRes.success && payoutsRes.data
    ? payoutsRes.data
    : {
        pendingPayouts: [],
        sourceAccounts: [],
        isTdsEnabled: false,
      };

  return (
    <div className="flex-1 space-y-6 p-4 md:p-8 pt-6">
      <FreelancerPayoutWorkbench
        initialPendingPayouts={data.pendingPayouts}
        initialSourceAccounts={data.sourceAccounts}
        isTdsEnabled={data.isTdsEnabled}
      />
    </div>
  );
}
