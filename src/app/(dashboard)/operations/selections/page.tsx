import React, { Suspense } from 'react';
import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { listAllSelectionBoardsAction } from '@/actions/selection.actions';
import { prisma } from '@/lib/prisma';
import { SelectionBoardsClient } from './selection-boards-client';
import { FeatureLockGate } from '@/components/billing/feature-lock-gate';
import { getTenantEntitlements } from '@/services/billing/entitlement.service';
import { Skeleton } from '@/components/ui/skeleton';

export const metadata = {
  title: 'Client Photo Selections | FRAMIQ',
  description: 'Manage client photo proofing boards, deadline extensions, and editor Lightroom exports.',
};

function SelectionBoardsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-10 w-72 rounded-lg" />
        <Skeleton className="h-10 w-36 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="border rounded-xl bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-4 w-32" />
            </div>
            <div className="pt-2 border-t flex items-center justify-between">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-24 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

async function SelectionBoardsDataLoader({ tenantId }: { tenantId: string }) {
  const [result, tenant] = await Promise.all([
    listAllSelectionBoardsAction(),
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, slug: true },
    }),
  ]);
  const initialBoards = result.success && result.data ? (result.data as any[]) : [];

  return (
    <SelectionBoardsClient
      initialBoards={initialBoards}
      tenantSlug={tenant?.slug || tenant?.id || tenantId}
    />
  );
}

export default async function SelectionBoardsPage() {
  const session = await auth();
  const user = session?.user as any;

  if (!user?.tenantId) {
    redirect('/login');
  }

  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  let isUnlocked = isSuperAdmin;
  if (!isUnlocked && user.tenantId) {
    const entitlements = await getTenantEntitlements(user.tenantId);
    isUnlocked = entitlements.features.includes('CLIENT_PROOFING');
  }

  return (
    <FeatureLockGate featureKey="CLIENT_PROOFING" isUnlocked={isUnlocked}>
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <Suspense fallback={<SelectionBoardsSkeleton />}>
          <SelectionBoardsDataLoader tenantId={user.tenantId} />
        </Suspense>
      </div>
    </FeatureLockGate>
  );
}
