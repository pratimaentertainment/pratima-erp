import Link from 'next/link';
import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { Metadata } from 'next';
import { Info, ArrowRight } from 'lucide-react';
import { getUpcomingShootsAction } from '@/actions/shoot-logistics.actions';
import { ShootLogisticsWorkbench } from '@/components/features/operations/logistics/shoot-logistics-workbench';

export const metadata: Metadata = {
  title: 'Crew & Gear Schedule | FRAMIQ',
  description:
    'Cross-studio crew allocation, equipment conflict checking, and WhatsApp call sheet dispatch.',
};

export default async function OperationsDispatchPage() {
  const session = await auth();
  const user = session?.user as any;

  if (!user?.tenantId) {
    redirect('/login');
  }

  // Fetch upcoming confirmed shoots with logistics metadata
  const shootsResult = await getUpcomingShootsAction();
  const initialShoots = shootsResult.success && shootsResult.data ? shootsResult.data : [];

  return (
    <div className="container mx-auto py-6 px-4 sm:px-6 max-w-7xl space-y-4">
      <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>
            <strong className="text-foreground">Cross-Studio Schedule View</strong> — to manage a single booking end-to-end, open it via{' '}
            <strong className="text-foreground">Bookings &amp; Projects → Manage Project</strong>.
          </span>
        </div>
        <Link
          href="/operations/bookings"
          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline shrink-0"
        >
          <span>Go to Bookings &amp; Projects</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
      <ShootLogisticsWorkbench initialShoots={initialShoots} />
    </div>
  );
}
