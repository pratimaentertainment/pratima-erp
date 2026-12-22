import * as React from 'react';
import { redirect } from 'next/navigation';
import { QuotationForm } from '@/features/quotations/components/QuotationForm';
import { LeadService } from '@/services/lead.service';
import { PackageService } from '@/services/package.service';
import { buildContextAndAuthorize } from '@/lib/application/utils/context';
import { prisma } from '@/lib/prisma';
import { resolveCommitmentTenets } from '@/constants/commitment-tenets.constants';

export const dynamic = 'force-dynamic';

export default async function QuotationCreatePage(props: {
  searchParams?: Promise<{ leadId?: string }>;
}) {
  const searchParams = await props.searchParams;
  if (searchParams?.leadId) {
    redirect(`/quotations/create/${searchParams.leadId}`);
  }

  const ctx = await buildContextAndAuthorize();

  const [leadsRaw, rawPackages, tenant] = await Promise.all([
    LeadService.findAll(ctx).catch(() => []),
    PackageService.findAll(ctx).catch(() => []),
    prisma.tenant.findUnique({
      where: { id: ctx.tenantId },
      select: { commitmentTenets: true, whyChooseUs: true },
    }).catch(() => null),
  ]);

  const defaultCommitmentTenets = resolveCommitmentTenets({
    tenantTenets: tenant?.commitmentTenets,
    legacyWhyChooseUs: tenant?.whyChooseUs,
  });

  const leads = (Array.isArray(leadsRaw) ? leadsRaw : []).map((l: any) => ({
    id: l.id,
    leadCode: l.leadCode,
    tenantId: l.tenantId || ctx.tenantId,
    branchId: l.branchId || ctx.branchId || '',
    customerId: l.customerId || l.customer?.id || '',
    customerName: l.customer
      ? `${l.customer.firstName} ${l.customer.lastName || ''}`.trim()
      : (l.customerName || 'N/A'),
    customerPhone: l.customer?.phone || l.customerPhone || 'N/A',
    customerEmail: l.customer?.email || l.customerEmail || null,
    status: l.status,
    budgetRange: l.budgetRange || null,
    eventType: l.inquiry?.eventType || l.eventType || null,
  }));

  const list = Array.isArray(rawPackages) ? rawPackages : (rawPackages?.packages || []);
  const packages = list.map((p: any) => ({
    id: p.id,
    name: p.name,
    packageCode: p.packageCode,
    basePrice: Number(p.basePrice) || 0,
    description: p.notes || null,
  }));

  return (
    <div className="container max-w-7xl py-2 sm:py-4 px-1 sm:px-2">
      <QuotationForm
        leads={leads}
        packages={packages}
        defaultCommitmentTenets={defaultCommitmentTenets}
      />
    </div>
  );
}
