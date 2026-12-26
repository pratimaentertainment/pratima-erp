import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { serializePrisma } from '@/lib/serialize';
import { AgreementBuilderClient } from './agreement-builder-client';
import { AgreementsHeader } from './agreements-header';

export const metadata = {
  title: 'Agreement Templates | FRAMIQ',
  description: 'Design and manage legal document templates, freelancer NDAs, and quotation terms.',
};

export default async function AgreementsSettingsPage() {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.tenantId) {
    redirect('/login');
  }

  const templates = await prisma.documentTemplate.findMany({
    where: {
      tenantId: user.tenantId,
      deletedAt: null,
    },
    include: {
      userAgreements: {
        where: { deletedAt: null },
        select: { id: true, status: true, userId: true },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return (
    <div className="space-y-6">
      <AgreementsHeader />
      <AgreementBuilderClient initialTemplates={serializePrisma(templates)} />
    </div>
  );
}
