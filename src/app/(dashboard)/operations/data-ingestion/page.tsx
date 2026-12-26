import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { Metadata } from 'next';
import { getIngestionDeskDataAction } from '@/actions/data-ingestion.actions';
import { DataIngestionDesk } from '@/components/features/operations/ingestion/data-ingestion-desk';
import { DataIngestionBanner } from '@/components/features/operations/ingestion/data-ingestion-banner';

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
      <DataIngestionBanner />
      <DataIngestionDesk initialData={initialData} />
    </div>
  );
}
