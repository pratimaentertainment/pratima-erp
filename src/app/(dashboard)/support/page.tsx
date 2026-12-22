import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { getMySupportTicketsAction } from '@/actions/support.actions';
import { SupportCenterClient } from '@/components/support/support-center-client';

export const dynamic = 'force-dynamic';

interface SupportPageProps {
  searchParams: Promise<{
    tab?: string;
    url?: string;
    ref?: string;
  }>;
}

export default async function SupportPage({ searchParams }: SupportPageProps) {
  const session = await auth();
  const sessionUser = session?.user as { id?: string; tenantId?: string } | undefined;
  if (!sessionUser?.id || !sessionUser?.tenantId) {
    redirect('/login?callbackUrl=/support');
  }

  const resolvedParams = await searchParams;
  const rawTab = (resolvedParams.tab || '').toLowerCase();
  const initialTab =
    rawTab === 'tickets' || rawTab === 'faq' || rawTab === 'report'
      ? rawTab
      : resolvedParams.ref || resolvedParams.url
        ? 'report'
        : 'report';

  const [ticketsRes, tenant] = await Promise.all([
    getMySupportTicketsAction(),
    prisma.tenant.findUnique({
      where: { id: sessionUser.tenantId },
      select: { name: true },
    }),
  ]);

  return (
    <div className="flex-1 space-y-6 p-4 md:p-6 max-w-6xl mx-auto w-full">
      <SupportCenterClient
        initialTickets={ticketsRes.tickets}
        initialTab={initialTab}
        initialPageUrl={resolvedParams.url || ''}
        initialErrorRef={resolvedParams.ref || ''}
        studioName={tenant?.name || 'Your Studio'}
      />
    </div>
  );
}
