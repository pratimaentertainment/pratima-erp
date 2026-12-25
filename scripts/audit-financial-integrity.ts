import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { evaluateDoubleEntryReconciliation } from '../src/lib/finance/reconciliation';

const connectionString = `${process.env.DATABASE_URL || ''}`;
const isLocalTarget = connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const toNum = (v: unknown): number => {
  if (v === null || v === undefined) return 0;
  if (typeof (v as { toNumber?: () => number })?.toNumber === 'function') {
    return (v as { toNumber: () => number }).toNumber();
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const toPaise = (v: unknown): number => Math.round(toNum(v) * 100);

async function runAudit() {
  console.log('=== FRAMIQ READ-ONLY FINANCIAL FORENSICS AUDIT ===');
  console.log('Timestamp:', new Date().toISOString());
  console.log('Target Type:', isLocalTarget ? 'LOCAL_POSTGRES' : 'REMOTE_POSTGRES');

  // 1. Identify tenants without leaking connection strings
  const tenants = await prisma.tenant.findMany({
    select: { id: true, name: true, slug: true },
    orderBy: { createdAt: 'asc' },
  });
  console.log(`\nTenants in DB (${tenants.length}):`);
  tenants.forEach((t) => console.log(`  - ${t.name} [${t.slug}] (${t.id})`));

  // 2. Targeted Forensics for Quotation 0772c059-* / Ganesh Ekunde / INV-0002 / Customer efe79ba9-*
  const targetCustomers = await prisma.customer.findMany({
    where: {
      OR: [
        { id: 'efe79ba9-2706-4de2-96c3-317a235ad41c' },
        { firstName: { contains: 'Ganesh', mode: 'insensitive' } },
        { lastName: { contains: 'Ekunde', mode: 'insensitive' } },
      ],
    },
    include: {
      tenant: { select: { id: true, name: true, slug: true } },
      leads: {
        include: {
          quotations: {
            include: {
              quotationRevisions: {
                include: {
                  items: {
                    include: {
                      package: {
                        select: { id: true, packageCode: true, name: true, basePrice: true, notes: true },
                      },
                    },
                  },
                },
                orderBy: { revisionNumber: 'asc' },
              },
              functions: true,
              deliverables: true,
              eventBooking: true,
              invoice: {
                include: {
                  items: true,
                  payments: true,
                },
              },
            },
          },
        },
      },
      invoices: {
        include: {
          items: true,
          payments: true,
          quotation: { select: { id: true, status: true, pricingMode: true, lumpSumAmount: true, totalAmount: true } },
        },
      },
    },
  });

  console.log(`\n=== TARGETED CASE FORENSICS (Ganesh Ekunde / 0772c059 / efe79ba9) ===`);
  if (targetCustomers.length === 0) {
    console.log('  [INFO] No matching Ganesh Ekunde / efe79ba9 customer in currently connected DB.');
  } else {
    for (const c of targetCustomers) {
      console.log(`\nCustomer: ${c.firstName} ${c.lastName} (${c.id}) | Tenant: ${c.tenant.name}`);
      for (const l of c.leads) {
        console.log(`  Lead: ${l.leadCode} (${l.id}) | status=${l.status}`);
        for (const q of l.quotations) {
          console.log(
            `  Quotation: ${q.id} | status=${q.status} | pricingMode=${q.pricingMode} | lumpSumAmount=${toNum(q.lumpSumAmount)} | totalAmount=${toNum(q.totalAmount)} | advanceRequired=${q.advanceRequired != null ? toNum(q.advanceRequired) : null}`
          );
          for (const rev of q.quotationRevisions) {
            console.log(
              `    Rev #${rev.revisionNumber} (${rev.id}): status=${rev.status} | pricingMode=${rev.pricingMode} | lumpSumAmount=${rev.lumpSumAmount != null ? toNum(rev.lumpSumAmount) : null} | subtotal=${toNum(rev.subtotal)} | discount=${toNum(rev.discountAmount)} | tax=${toNum(rev.taxAmount)} | roundOff=${toNum(rev.roundOff)} | totalAmount=${toNum(rev.totalAmount)} | grandTotal=${toNum(rev.grandTotal)}`
            );
            for (const item of rev.items) {
              console.log(
                `      Item (${item.id}): "${item.itemName}" | desc="${item.description || ''}" | qty=${item.quantity} | unitPrice=${toNum(item.unitPrice)} | calcSub=${toNum(item.calculatedSubtotal)} | calcDisc=${toNum(item.calculatedDiscountAmount)} | calcTax=${toNum(item.calculatedTaxAmount)} | calcTotal=${toNum(item.calculatedTotal)} | pkg=${item.package?.packageCode}:${item.package?.name}(base=${toNum(item.package?.basePrice)})`
              );
            }
          }
          if (q.eventBooking) {
            console.log(
              `    Linked Booking: ${q.eventBooking.bookingNumber} (${q.eventBooking.id}) | status=${q.eventBooking.status} | total=${toNum((q.eventBooking as any).totalAmount)} | advance=${toNum((q.eventBooking as any).advanceAmount)}`
            );
          }
          if (q.invoice) {
            console.log(
              `    Linked Invoice: ${q.invoice.invoiceNumber} (${q.invoice.id}) | status=${q.invoice.status} | subtotal=${toNum(q.invoice.subtotal)} | discount=${toNum(q.invoice.discountAmount)} | cgst=${toNum((q.invoice as any).cgstAmount)} | sgst=${toNum((q.invoice as any).sgstAmount)} | igst=${toNum((q.invoice as any).igstAmount)} | tax=${toNum(q.invoice.taxAmount)} | roundOff=${toNum((q.invoice as any).roundOff)} | grandTotal=${toNum(q.invoice.grandTotal)} | paid=${toNum(q.invoice.paidAmount)} | due=${toNum(q.invoice.balanceDue)} | notes="${q.invoice.notes || ''}"`
            );
            for (const ii of q.invoice.items) {
              console.log(
                `      InvItem (${ii.id}): "${ii.name}" | qty=${ii.quantity} | unitPrice=${toNum(ii.unitPrice)} | tax=${toNum(ii.taxAmount)} | disc=${toNum(ii.discountAmount)} | totalPrice=${toNum(ii.totalPrice)}`
              );
            }
            for (const p of q.invoice.payments) {
              console.log(
                `      Payment (${p.id} / ${p.receiptNumber}): amount=${toNum(p.amount)} | method=${p.paymentMethod} | status=${p.status} | date=${p.paymentDate?.toISOString?.() || p.createdAt?.toISOString?.()} | deletedAt=${p.deletedAt}`
              );
            }
            const refIds = [
              `INV-${q.invoice.id}`,
              ...(q.eventBooking ? [`BKG-ADV-${q.eventBooking.id}`] : []),
              ...q.invoice.payments.map((p) => `PMT-${p.id}`),
            ];
            const linkedVouchers = await prisma.financialVoucher.findMany({
              where: {
                deletedAt: null,
                OR: [
                  { referenceId: { in: refIds } },
                  { narration: { contains: q.invoice.invoiceNumber } },
                ],
              },
              include: { entries: { include: { account: { select: { code: true, name: true } } } } },
            });
            for (const lv of linkedVouchers) {
              const entrySummary = lv.entries
                .map((e) => `${e.type} ${e.account?.code || ''}:${e.account?.name || ''}=${toNum(e.amount)}`)
                .join(' | ');
              console.log(
                `      Voucher (${lv.voucherNumber} / ${lv.type}): ref=${lv.referenceId} | ${entrySummary}`
              );
            }
          }
        }
      }
    }
  }

  // Also lookup quotation directly by prefix in case lead linkage differs
  const allQuotations = await prisma.quotation.findMany({
    include: {
      lead: {
        select: {
          id: true,
          leadCode: true,
          tenantId: true,
          tenant: { select: { name: true, slug: true } },
          customer: { select: { id: true, firstName: true, lastName: true } },
        },
      },
      quotationRevisions: {
        include: { items: true },
        orderBy: { revisionNumber: 'asc' },
      },
      invoice: {
        include: { items: true, payments: true },
      },
      eventBooking: true,
    },
  });

  const matchingPrefixQuotes = allQuotations.filter((q) => q.id.toLowerCase().startsWith('0772c059'));
  if (matchingPrefixQuotes.length > 0 && targetCustomers.length === 0) {
    console.log('\nMatching 0772c059 Quotations:');
    for (const q of matchingPrefixQuotes) {
      console.log(`  ${q.id} | tenant=${q.lead?.tenant?.name} | status=${q.status} | total=${toNum(q.totalAmount)}`);
    }
  }

  // 3. Full-DB Anomaly Scan Across All Tenants
  console.log('\n=== FULL-DB READ-ONLY ANOMALY SCAN (ALL TENANTS) ===');
  const anomalies: string[] = [];

  for (const q of allQuotations) {
    const tenantTag = q.lead?.tenant?.slug || q.lead?.tenantId || 'unknown';
    const qLabel = `${tenantTag} :: ${q.lead?.leadCode || q.id.slice(0, 8)} (${q.id})`;

    for (const rev of q.quotationRevisions) {
      if (rev.deletedAt) continue;
      const revLabel = `${qLabel} Rev#${rev.revisionNumber}`;

      // Line item arithmetic check (qty * unitPrice - discount + tax ~= total)
      let sumCalcTotalsPaise = 0;
      let sumCalcSubtotalsPaise = 0;
      for (const item of rev.items) {
        sumCalcTotalsPaise += toPaise(item.calculatedTotal);
        sumCalcSubtotalsPaise += toPaise(item.calculatedSubtotal);

        const expectedLineSub =
          item.quantity * toPaise(item.unitPrice) - toPaise(item.calculatedDiscountAmount);
        if (Math.abs(expectedLineSub - toPaise(item.calculatedSubtotal)) > 5) {
          anomalies.push(
            `[c.LineItem] ${revLabel} item "${item.itemName}": qty(${item.quantity})*unit(${toNum(item.unitPrice)}) - disc(${toNum(item.calculatedDiscountAmount)}) != calcSub(${toNum(item.calculatedSubtotal)})`
          );
        }
        const expectedLineTotal = toPaise(item.calculatedSubtotal) + toPaise(item.calculatedTaxAmount);
        if (Math.abs(expectedLineTotal - toPaise(item.calculatedTotal)) > 5) {
          anomalies.push(
            `[c.LineItem] ${revLabel} item "${item.itemName}": calcSub(${toNum(item.calculatedSubtotal)}) + tax(${toNum(item.calculatedTaxAmount)}) != calcTotal(${toNum(item.calculatedTotal)})`
          );
        }

        // a. LUMP_SUM leaked non-zero line prices
        if (
          rev.pricingMode === 'LUMP_SUM' &&
          (toPaise(item.unitPrice) !== 0 ||
            toPaise(item.calculatedSubtotal) !== 0 ||
            toPaise(item.calculatedTaxAmount) !== 0 ||
            toPaise(item.calculatedTotal) !== 0)
        ) {
          anomalies.push(
            `[a.LumpSumLeak] ${revLabel} item "${item.itemName}" has non-zero line pricing: unit=${toNum(item.unitPrice)}, calcTotal=${toNum(item.calculatedTotal)} while grandTotal=${toNum(rev.grandTotal)}`
          );
        }
      }

      if (rev.pricingMode === 'LUMP_SUM') {
        const lumpPaise = rev.lumpSumAmount != null ? toPaise(rev.lumpSumAmount) : toPaise(rev.grandTotal);
        if (
          Math.abs(toPaise(rev.subtotal) - lumpPaise) > 5 &&
          Math.abs(toPaise(rev.subtotal) - toPaise(rev.grandTotal)) > 5
        ) {
          anomalies.push(
            `[a.LumpSumSubtotalMismatch] ${revLabel}: LUMP_SUM subtotal=${toNum(rev.subtotal)}, lumpSumAmount=${toNum(rev.lumpSumAmount)}, grandTotal=${toNum(rev.grandTotal)}`
          );
        }
      } else {
        // b. ITEMIZED math mismatch
        const expectedGrand =
          toPaise(rev.subtotal) -
          toPaise(rev.discountAmount) +
          toPaise(rev.taxAmount) +
          toPaise(rev.roundOff);
        if (Math.abs(expectedGrand - toPaise(rev.grandTotal)) > 5) {
          anomalies.push(
            `[b.ItemizedMath] ${revLabel}: subtotal(${toNum(rev.subtotal)}) - disc(${toNum(rev.discountAmount)}) + tax(${toNum(rev.taxAmount)}) + round(${toNum(rev.roundOff)}) != grandTotal(${toNum(rev.grandTotal)})`
          );
        }
        if (rev.items.length > 0 && Math.abs(sumCalcSubtotalsPaise - toPaise(rev.subtotal)) > 5) {
          anomalies.push(
            `[b.ItemSumVsSubtotal] ${revLabel}: sum(item.calcSub)=${sumCalcSubtotalsPaise / 100} != rev.subtotal=${toNum(rev.subtotal)}`
          );
        }
      }
    }

    // d. Linked Booking / Invoice drift vs Quotation total
    if (q.invoice && !q.invoice.deletedAt) {
      const qPaise = toPaise(q.totalAmount);
      const invPaise = toPaise(q.invoice.grandTotal);
      if (Math.abs(qPaise - invPaise) > 5) {
        anomalies.push(
          `[d.QuoteVsInvoice] ${qLabel}: quotation.totalAmount=${toNum(q.totalAmount)} != invoice(${q.invoice.invoiceNumber}).grandTotal=${toNum(q.invoice.grandTotal)}`
        );
      }
    }

    // h. Status consistency on ACCEPTED / converted quotes
    if (q.status === 'ACCEPTED' && q.eventBooking && !q.invoice) {
      anomalies.push(`[h.AcceptedNoInvoice] ${qLabel} is ACCEPTED with Booking ${q.eventBooking.bookingNumber} but no linked Invoice`);
    }
  }

  // e & f. Invoices Scan
  const allInvoices = await prisma.invoice.findMany({
    where: { deletedAt: null },
    include: {
      tenant: { select: { slug: true } },
      items: true,
      payments: { where: { deletedAt: null } },
      quotation: {
        select: { id: true, pricingMode: true, lumpSumAmount: true, totalAmount: true },
      },
    },
  });

  const quotesWithInvoices = new Map<string, string[]>();
  for (const inv of allInvoices) {
    const label = `${inv.tenant?.slug || inv.tenantId} :: ${inv.invoiceNumber} (${inv.id})`;
    if (inv.quotationId) {
      const list = quotesWithInvoices.get(inv.quotationId) || [];
      list.push(inv.invoiceNumber);
      quotesWithInvoices.set(inv.quotationId, list);
    }

    const expectedInvGrand =
      toPaise(inv.subtotal) - toPaise(inv.discountAmount) + toPaise(inv.taxAmount) + toPaise((inv as any).roundOff);
    if (Math.abs(expectedInvGrand - toPaise(inv.grandTotal)) > 5) {
      anomalies.push(
        `[e.InvoiceTotals] ${label}: subtotal(${toNum(inv.subtotal)}) - disc(${toNum(inv.discountAmount)}) + tax(${toNum(inv.taxAmount)}) != grandTotal(${toNum(inv.grandTotal)})`
      );
    }

    if (inv.items.length > 0) {
      let itemTotalSumPaise = 0;
      for (const ii of inv.items) {
        itemTotalSumPaise += toPaise(ii.totalPrice);
        if (inv.quotation?.pricingMode === 'LUMP_SUM' && (toPaise(ii.unitPrice) !== 0 || toPaise(ii.totalPrice) !== 0)) {
          anomalies.push(
            `[a.InvoiceLumpSumLeak] ${label} item "${ii.name}": unit=${toNum(ii.unitPrice)}, total=${toNum(ii.totalPrice)} (linked LUMP_SUM quote total=${toNum(inv.quotation.totalAmount)})`
          );
        }
      }
      if (
        inv.quotation?.pricingMode !== 'LUMP_SUM' &&
        Math.abs(itemTotalSumPaise - toPaise(inv.grandTotal)) > 5 &&
        Math.abs(itemTotalSumPaise - toPaise(inv.subtotal)) > 5
      ) {
        anomalies.push(
          `[e.InvoiceLineSum] ${label}: sum(items.totalPrice)=${itemTotalSumPaise / 100} contradicts subtotal=${toNum(inv.subtotal)} / grandTotal=${toNum(inv.grandTotal)}`
        );
      }
    }

    const successPaymentsPaise = inv.payments
      .filter((p) => p.status === 'SUCCESS')
      .reduce((acc, p) => acc + toPaise(p.amount), 0);

    if (Math.abs(successPaymentsPaise - toPaise(inv.paidAmount)) > 5) {
      anomalies.push(
        `[f.PaidMismatch] ${label}: sum(SUCCESS Payments)=${successPaymentsPaise / 100} != invoice.paidAmount=${toNum(inv.paidAmount)}`
      );
    }

    const expectedDue = Math.max(0, toPaise(inv.grandTotal) - toPaise(inv.paidAmount));
    if (inv.status !== 'CANCELLED' && Math.abs(expectedDue - toPaise(inv.balanceDue)) > 5) {
      anomalies.push(
        `[f.BalanceDueMismatch] ${label}: grandTotal(${toNum(inv.grandTotal)}) - paid(${toNum(inv.paidAmount)}) != balanceDue(${toNum(inv.balanceDue)})`
      );
    }
  }

  for (const [qId, invList] of quotesWithInvoices.entries()) {
    if (invList.length > 1) {
      anomalies.push(`[h.DuplicateInvoices] Quotation ${qId} has multiple invoices: ${invList.join(', ')}`);
    }
  }

  // g. Double-entry FinancialVoucher balance scan
  const allVouchers = await prisma.financialVoucher.findMany({
    where: { deletedAt: null },
    include: {
      tenant: { select: { slug: true } },
      entries: true,
    },
  });

  for (const v of allVouchers) {
    let debitPaise = 0;
    let creditPaise = 0;
    for (const e of v.entries) {
      if (e.type === 'DEBIT') debitPaise += toPaise(e.amount);
      else if (e.type === 'CREDIT') creditPaise += toPaise(e.amount);
    }
    if (Math.abs(debitPaise - creditPaise) > 1) {
      anomalies.push(
        `[g.UnbalancedVoucher] ${v.tenant?.slug || v.tenantId} :: ${v.voucherNumber} (${v.type}): DEBIT=${debitPaise / 100} != CREDIT=${creditPaise / 100}`
      );
    }
  }

  // i. Master Packages / Services scan (50000 or suspicious typos)
  const packages = await prisma.package.findMany({
    where: { deletedAt: null },
    include: {
      tenant: { select: { slug: true } },
      items: { include: { serviceComponent: true } },
    },
  });
  const suspiciousPackages: string[] = [];
  for (const p of packages) {
    const base = toNum(p.basePrice);
    if (base === 50000 || /fucnction|functon/i.test(`${p.name} ${p.notes || ''}`)) {
      suspiciousPackages.push(
        `${p.tenant?.slug || p.tenantId} :: ${p.packageCode} "${p.name}" basePrice=${base}`
      );
    }
    for (const pi of p.items) {
      const ov = toNum(pi.priceOverride);
      const text = `${pi.description || ''} ${pi.serviceComponent?.name || ''}`;
      if (ov === 50000 || /fucnction|functon/i.test(text)) {
        suspiciousPackages.push(
          `${p.tenant?.slug || p.tenantId} :: ${p.packageCode} item "${text.trim()}" priceOverride=${ov}`
        );
      }
    }
  }

  const totalPaymentsCount = await prisma.payment.count({ where: { deletedAt: null } });
  console.log(`\nScanned: ${tenants.length} tenants, ${allQuotations.length} quotations, ${allInvoices.length} invoices, ${totalPaymentsCount} payments, ${allVouchers.length} vouchers, ${packages.length} packages.`);

  // j. Per-tenant Double-Entry Reconciliation Summary (Read-Only)
  const allPaymentsForRecon = await prisma.payment.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      tenantId: true,
      receiptNumber: true,
      invoiceId: true,
      status: true,
      amount: true,
      notes: true,
    },
  });
  const allStaffForRecon = await prisma.staffAssignment.findMany({
    where: { deletedAt: null },
    select: { id: true, tenantId: true, payoutStatus: true, payoutAmount: true, voucherId: true },
  });
  const allEventAsgForRecon = await prisma.eventAssignment.findMany({
    where: {
      eventBooking: { deletedAt: null },
    },
    include: { eventBooking: { select: { tenantId: true, deletedAt: true } } },
  });

  console.log('\n=== PER-TENANT DOUBLE-ENTRY RECONCILIATION SUMMARY ===');
  for (const t of tenants) {
    const recon = evaluateDoubleEntryReconciliation({
      vouchers: allVouchers
        .filter((v) => v.tenantId === t.id)
        .map((v) => ({
          id: v.id,
          voucherNumber: v.voucherNumber,
          type: v.type,
          referenceId: v.referenceId,
          isVoided: v.isVoided,
          entries: v.entries.map((e) => ({ type: e.type, amount: e.amount.toString() })),
        })),
      invoices: allInvoices
        .filter((i) => i.tenantId === t.id && !i.deletedAt)
        .map((i) => ({
          id: i.id,
          invoiceNumber: i.invoiceNumber,
          status: i.status,
          grandTotal: i.grandTotal.toString(),
        })),
      payments: allPaymentsForRecon
        .filter((p) => p.tenantId === t.id)
        .map((p) => ({
          id: p.id,
          receiptNumber: p.receiptNumber,
          invoiceId: p.invoiceId,
          status: p.status,
          amount: p.amount.toString(),
          notes: p.notes,
        })),
      assignments: [
        ...allStaffForRecon
          .filter((s) => s.tenantId === t.id)
          .map((s) => ({
            id: s.id,
            kind: 'STAFF' as const,
            payoutStatus: s.payoutStatus,
            amount: s.payoutAmount != null ? s.payoutAmount.toString() : null,
            voucherId: s.voucherId,
          })),
        ...allEventAsgForRecon
          .filter((e) => e.eventBooking?.tenantId === t.id && !e.eventBooking?.deletedAt)
          .map((e) => ({
            id: e.id,
            kind: 'EVENT' as const,
            payoutStatus: e.payoutStatus,
            amount: e.agreedPayment != null ? e.agreedPayment.toString() : null,
            voucherId: e.voucherId,
          })),
      ],
    });

    console.log(
      `  - ${t.name} [${t.slug}]: healthy=${recon.isHealthy} | TB_diff=${recon.trialBalance.differencePaise}p | missingInvRev=${recon.counts.invoicesMissingRevenueVoucher} | missingPmtRec=${recon.counts.paymentsMissingReceiptVoucher} | missingPayout=${recon.counts.assignmentsMissingAccrualVoucher} | dupRefs=${recon.counts.duplicateReferenceKeys}`
    );
  }
  console.log(`\nAnomalies Found (${anomalies.length}):`);
  if (anomalies.length === 0) {
    console.log('  None');
  } else {
    anomalies.forEach((a) => console.log('  ' + a));
  }

  console.log(`\nSuspicious Packages / Typos (${suspiciousPackages.length}):`);
  if (suspiciousPackages.length === 0) {
    console.log('  None');
  } else {
    suspiciousPackages.forEach((s) => console.log('  ' + s));
  }
}

runAudit()
  .catch((err) => {
    console.error('[AUDIT_ERROR]', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
