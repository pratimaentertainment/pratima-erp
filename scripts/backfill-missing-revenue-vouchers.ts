import 'dotenv/config';
import { prisma } from '../src/lib/prisma';
import { AccountingSyncService } from '../src/services/accounting-sync.service';
import { fromPaise, toPaise } from '../src/lib/finance/pricing-calculator';

interface CliOptions {
  apply: boolean;
  tenantSlug: string | null;
}

function parseCliArgs(argv: string[]): CliOptions {
  const apply = argv.includes('--apply');
  const tenantArg = argv.find((a) => a.startsWith('--tenant='));
  const tenantSlug = tenantArg ? tenantArg.slice('--tenant='.length).trim() || null : null;
  return { apply, tenantSlug };
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const dbUrl = String(process.env.DATABASE_URL || '');
  const targetType =
    dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1')
      ? 'LOCAL_POSTGRES'
      : 'REMOTE_POSTGRES';

  console.log('=== FRAMIQ INVOICE REVENUE VOUCHER BACKFILL TOOL ===');
  console.log('Mode:', opts.apply ? 'APPLY (WRITING VOUCHERS)' : 'DRY-RUN (READ-ONLY)');
  console.log('Target Type:', targetType);
  console.log('Tenant Filter:', opts.tenantSlug || 'ALL');

  const invoices = await prisma.invoice.findMany({
    where: {
      deletedAt: null,
      status: { notIn: ['DRAFT', 'CANCELLED'] },
      grandTotal: { gt: 0 },
      ...(opts.tenantSlug ? { tenant: { slug: opts.tenantSlug } } : {}),
    },
    include: {
      tenant: { select: { id: true, slug: true, name: true } },
      payments: {
        where: { deletedAt: null, status: 'SUCCESS' },
        select: { id: true, receiptNumber: true, amount: true },
      },
    },
    orderBy: [{ tenantId: 'asc' }, { issueDate: 'asc' }],
  });

  const tenantIds = Array.from(new Set(invoices.map((i) => i.tenantId)));
  const activeVouchers =
    tenantIds.length > 0
      ? await prisma.financialVoucher.findMany({
          where: {
            tenantId: { in: tenantIds },
            deletedAt: null,
            isVoided: false,
            referenceId: { not: null },
          },
          select: {
            id: true,
            tenantId: true,
            voucherNumber: true,
            referenceId: true,
          },
        })
      : [];

  const voucherByTenantAndRef = new Map<string, { id: string; voucherNumber: string }>();
  for (const v of activeVouchers) {
    if (v.referenceId) {
      voucherByTenantAndRef.set(`${v.tenantId}::${v.referenceId}`, {
        id: v.id,
        voucherNumber: v.voucherNumber,
      });
    }
  }

  let eligibleCount = 0;
  let skippedSyncedCount = 0;
  let appliedCount = 0;
  let errorCount = 0;

  console.log(`\nInspected ${invoices.length} posted non-draft/non-cancelled invoices:\n`);

  for (const inv of invoices) {
    const invRef = `INV-${inv.id}`;
    const existingRev = voucherByTenantAndRef.get(`${inv.tenantId}::${invRef}`);
    const pmtVoucherCount = inv.payments.filter((p) =>
      voucherByTenantAndRef.has(`${inv.tenantId}::PMT-${p.id}`)
    ).length;
    const grandTotalNum = fromPaise(toPaise(inv.grandTotal.toString()));

    if (existingRev) {
      skippedSyncedCount += 1;
      console.log(
        `  [SKIP_ALREADY_SYNCED] ${inv.tenant.slug} :: ${inv.invoiceNumber} (${inv.status}, ₹${grandTotalNum}) | payments=${inv.payments.length} (PMT vouchers=${pmtVoucherCount}) | existing=${existingRev.voucherNumber} (${invRef})`
      );
      continue;
    }

    eligibleCount += 1;
    if (!opts.apply) {
      console.log(
        `  [ELIGIBLE_DRY_RUN]    ${inv.tenant.slug} :: ${inv.invoiceNumber} (${inv.status}, ₹${grandTotalNum}) | payments=${inv.payments.length} (PMT vouchers=${pmtVoucherCount}) | wouldPost=${invRef}`
      );
      continue;
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        return AccountingSyncService.syncInvoiceRevenueToAccounts({
          invoiceId: inv.id,
          tenantId: inv.tenantId,
          userId: 'system',
          tx,
        });
      });

      if (result.alreadySynced) {
        skippedSyncedCount += 1;
        console.log(
          `  [SKIP_ALREADY_SYNCED] ${inv.tenant.slug} :: ${inv.invoiceNumber} (${invRef})`
        );
      } else if (result.skipped) {
        console.log(
          `  [SKIP_ZERO_OR_STATUS] ${inv.tenant.slug} :: ${inv.invoiceNumber} (${result.message})`
        );
      } else {
        appliedCount += 1;
        console.log(
          `  [APPLIED_VOUCHER]     ${inv.tenant.slug} :: ${inv.invoiceNumber} -> ${result.voucher?.voucherNumber || 'POSTED'} (${invRef}, ₹${grandTotalNum})`
        );
      }
    } catch (err: unknown) {
      errorCount += 1;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  [ERROR]               ${inv.tenant.slug} :: ${inv.invoiceNumber}: ${msg}`);
    }
  }

  console.log('\n=== SUMMARY ===');
  console.log(`Total Inspected:      ${invoices.length}`);
  console.log(`Already Synced Skip:  ${skippedSyncedCount}`);
  console.log(`Eligible Missing INV: ${eligibleCount}`);
  if (opts.apply) {
    console.log(`Vouchers Created:     ${appliedCount}`);
    console.log(`Errors:               ${errorCount}`);
    if (errorCount > 0) {
      process.exitCode = 1;
    }
  } else {
    console.log('No database writes were performed (--dry-run). Pass --apply to execute.');
  }
}

main()
  .catch((err) => {
    console.error('[BACKFILL_ERROR]', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
