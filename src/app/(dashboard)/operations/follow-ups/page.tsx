import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { getCentralizedFollowUpsAction } from '@/actions/follow-up-dashboard.actions';
import { FollowUpClient } from './follow-up-client';

export const metadata = {
  title: 'Sales Follow-up & Task Dashboard | FRAMIQ',
  description: 'Centralized queue for sales follow-ups, calls, WhatsApp touches, and scheduled tasks.',
};

export default async function FollowUpsDashboardPage() {
  const session = await auth();
  const user = session?.user as any;

  if (!user?.tenantId) {
    redirect('/login');
  }

  const result = await getCentralizedFollowUpsAction();

  const initialData = result.success && result.data
    ? result.data
    : {
        overdue: [],
        today: [],
        upcoming: [],
        completed: [],
        stats: {
          totalPending: 0,
          overdueCount: 0,
          todayCount: 0,
          upcomingCount: 0,
          completedCount: 0,
        },
      };

  const referenceNowIso = new Date().toISOString();

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <FollowUpClient initialData={initialData} referenceNowIso={referenceNowIso} />
    </div>
  );
}
