import * as React from 'react';
import { prisma } from '@/lib/prisma';
import { redirect } from 'next/navigation';
import { getActiveContext } from '@/lib/context';
import { serializePrisma } from '@/lib/serialize';
import { BookingsListClient } from './bookings-list-client';

export const dynamic = 'force-dynamic';

export default async function BookingsRegistryPage() {
  const context = await getActiveContext();
  if (!context || !context.tenantId) {
    redirect('/login');
  }

  const tenantId = context.tenantId;

  // Strict Branch Scoping:
  // If in Owner "All Branches" mode, query all tenant bookings.
  // Otherwise, filter strictly by active branchId.
  const whereClause: any = {
    tenantId,
    deletedAt: null,
  };

  if (!context.isAllBranches && context.branchId) {
    whereClause.branchId = context.branchId;
  }

  const bookings = await prisma.eventBooking.findMany({
    where: whereClause,
    include: {
      branch: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },
      customer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          customerCode: true,
        },
      },
      postProductionJob: {
        select: {
          id: true,
          status: true,
        },
      },
      assignments: {
        select: {
          id: true,
          role: true,
        },
      },
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          grandTotal: true,
          paidAmount: true,
          balanceDue: true,
          status: true,
        },
      },
      quotation: {
        select: {
          id: true,
          totalAmount: true,
        },
      },
    },
    orderBy: { startDate: 'desc' },
    take: 100,
  });

  return (
    <BookingsListClient
      bookings={serializePrisma(bookings)}
      isAllBranches={Boolean(context.isAllBranches)}
      activeBranchName={context.activeBranch?.name || null}
    />
  );
}
