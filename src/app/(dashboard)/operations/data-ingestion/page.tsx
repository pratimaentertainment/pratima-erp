import Link from 'next/link';
import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { Metadata } from 'next';
import { Info, ArrowRight } from 'lucide-react';
import { getIngestionDeskDataAction } from '@/actions/data-ingestion.actions';
import { DataIngestionDesk } from '@/components/features/operations/ingestion/data-ingestion-desk';

export const metadata: Metadata = {
  title: 'Raw Data Log & Payout Verification | FRAMIQ',
  description:
    'Cross-studio media backup queue, checksum verification, and crew payout unlock log.',
};

export default async function DataIngestionPage() {
  const session = await auth();
  const user = session?.user as any;

  if (!user?.tenantId) {
    redirect('/login');
  }

  const res = await getIngestionDeskDataAction();
  const initialData = res.success && res.data ? res.data : { bookings: [], jobs: [], teamMembers: [] };

  return (
    <div className="container mx-auto py-6 px-4 sm:px-6 max-w-7xl space-y-4">
      <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>
            <strong className="text-foreground">Cross-Studio Backup View</strong> — to manage a single booking end-to-end, open it via{' '}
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
      <DataIngestionDesk initialData={initialData} />
    </div>
  );
}
