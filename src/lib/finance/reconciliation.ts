import { fromPaise, toPaise } from './pricing-calculator';

export interface ReconciliationVoucherInput {
  id: string;
  voucherNumber: string;
  type: string;
  referenceId?: string | null;
  isVoided?: boolean;
  entries: Array<{
    type: 'DEBIT' | 'CREDIT' | string;
    amount: number | string;
  }>;
}

export interface ReconciliationInvoiceInput {
  id: string;
  invoiceNumber: string;
  status: string;
  grandTotal: number | string;
}

export interface ReconciliationPaymentInput {
  id: string;
  receiptNumber: string;
  invoiceId?: string | null;
  status: string;
  amount: number | string;
  notes?: string | null;
}

export interface ReconciliationAssignmentInput {
  id: string;
  kind: 'STAFF' | 'EVENT';
  payoutStatus: string;
  amount: number | string | null;
  voucherId?: string | null;
}

export interface DoubleEntryReconciliationReport {
  isHealthy: boolean;
  trialBalance: {
    totalDebitPaise: number;
    totalCreditPaise: number;
    totalDebit: number;
    totalCredit: number;
    differencePaise: number;
    difference: number;
    isBalanced: boolean;
  };
  counts: {
    activeVouchers: number;
    voidedVouchers: number;
    unbalancedVouchers: number;
    duplicateReferenceKeys: number;
    postedInvoices: number;
    invoicesMissingRevenueVoucher: number;
    successfulPayments: number;
    paymentsMissingReceiptVoucher: number;
    eligibleAssignments: number;
    assignmentsMissingAccrualVoucher: number;
  };
  unbalancedVouchers: Array<{
    id: string;
    voucherNumber: string;
    type: string;
    debit: number;
    credit: number;
  }>;
  duplicateReferenceKeys: string[];
  invoicesMissingRevenueVoucher: Array<{
    id: string;
    invoiceNumber: string;
    status: string;
    grandTotal: number;
  }>;
  paymentsMissingReceiptVoucher: Array<{
    id: string;
    receiptNumber: string;
    amount: number;
  }>;
  assignmentsMissingAccrualVoucher: Array<{
    id: string;
    kind: 'STAFF' | 'EVENT';
    payoutStatus: string;
    amount: number;
  }>;
}

/**
 * Pure read-only double-entry invariant & voucher-coverage checker using exact integer paise.
 */
export function evaluateDoubleEntryReconciliation(params: {
  vouchers: ReconciliationVoucherInput[];
  invoices: ReconciliationInvoiceInput[];
  payments: ReconciliationPaymentInput[];
  assignments: ReconciliationAssignmentInput[];
}): DoubleEntryReconciliationReport {
  let totalDebitPaise = 0;
  let totalCreditPaise = 0;
  let voidedVouchers = 0;
  let activeVouchers = 0;

  const activeReferenceCounts = new Map<string, number>();
  const activeReferenceSet = new Set<string>();
  const unbalancedVouchers: DoubleEntryReconciliationReport['unbalancedVouchers'] = [];

  for (const v of params.vouchers) {
    if (v.isVoided) {
      voidedVouchers += 1;
    } else {
      activeVouchers += 1;
      if (v.referenceId && v.referenceId.trim()) {
        const ref = v.referenceId.trim();
        activeReferenceSet.add(ref);
        activeReferenceCounts.set(ref, (activeReferenceCounts.get(ref) || 0) + 1);
      }
    }

    let vDebit = 0;
    let vCredit = 0;
    for (const e of v.entries || []) {
      const p = toPaise(e.amount);
      if (e.type === 'DEBIT') vDebit += p;
      else if (e.type === 'CREDIT') vCredit += p;
    }

    if (!v.isVoided) {
      totalDebitPaise += vDebit;
      totalCreditPaise += vCredit;
    }

    if (vDebit !== vCredit) {
      unbalancedVouchers.push({
        id: v.id,
        voucherNumber: v.voucherNumber,
        type: v.type,
        debit: fromPaise(vDebit),
        credit: fromPaise(vCredit),
      });
    }
  }

  const duplicateReferenceKeys = Array.from(activeReferenceCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([ref]) => ref);

  const invoicesMissingRevenueVoucher: DoubleEntryReconciliationReport['invoicesMissingRevenueVoucher'] =
    [];
  let postedInvoices = 0;

  for (const inv of params.invoices) {
    const status = String(inv.status || '').toUpperCase();
    const grandPaise = toPaise(inv.grandTotal);
    if (status === 'DRAFT' || status === 'CANCELLED' || grandPaise <= 0) continue;

    postedInvoices += 1;
    if (!activeReferenceSet.has(`INV-${inv.id}`)) {
      invoicesMissingRevenueVoucher.push({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        status: inv.status,
        grandTotal: fromPaise(grandPaise),
      });
    }
  }

  const paymentsMissingReceiptVoucher: DoubleEntryReconciliationReport['paymentsMissingReceiptVoucher'] =
    [];
  let successfulPayments = 0;

  for (const pmt of params.payments) {
    if (String(pmt.status || '').toUpperCase() !== 'SUCCESS') continue;
    const pmtPaise = toPaise(pmt.amount);
    if (pmtPaise <= 0) continue;

    successfulPayments += 1;
    const hasDirectVoucher = activeReferenceSet.has(`PMT-${pmt.id}`);
    const isAdvanceSetoffReceipt =
      Boolean(pmt.invoiceId) &&
      activeReferenceSet.has(`ADV-REC-${pmt.invoiceId}`) &&
      Boolean(pmt.notes && pmt.notes.toLowerCase().includes('advance deposit'));

    if (!hasDirectVoucher && !isAdvanceSetoffReceipt) {
      paymentsMissingReceiptVoucher.push({
        id: pmt.id,
        receiptNumber: pmt.receiptNumber,
        amount: fromPaise(pmtPaise),
      });
    }
  }

  const assignmentsMissingAccrualVoucher: DoubleEntryReconciliationReport['assignmentsMissingAccrualVoucher'] =
    [];
  let eligibleAssignments = 0;

  for (const asg of params.assignments) {
    const st = String(asg.payoutStatus || '').toUpperCase();
    const amtPaise = asg.amount != null ? toPaise(asg.amount) : 0;
    if ((st !== 'ELIGIBLE_FOR_PAYMENT' && st !== 'PAID') || amtPaise <= 0) continue;

    eligibleAssignments += 1;
    const expectedRef =
      asg.kind === 'STAFF' ? `ASG-STAFF-${asg.id}` : `ASG-PAYOUT-${asg.id}`;
    if (!asg.voucherId && !activeReferenceSet.has(expectedRef)) {
      assignmentsMissingAccrualVoucher.push({
        id: asg.id,
        kind: asg.kind,
        payoutStatus: asg.payoutStatus,
        amount: fromPaise(amtPaise),
      });
    }
  }

  const differencePaise = Math.abs(totalDebitPaise - totalCreditPaise);
  const isBalanced = differencePaise === 0;
  const isHealthy =
    isBalanced &&
    unbalancedVouchers.length === 0 &&
    duplicateReferenceKeys.length === 0 &&
    invoicesMissingRevenueVoucher.length === 0 &&
    paymentsMissingReceiptVoucher.length === 0 &&
    assignmentsMissingAccrualVoucher.length === 0;

  return {
    isHealthy,
    trialBalance: {
      totalDebitPaise,
      totalCreditPaise,
      totalDebit: fromPaise(totalDebitPaise),
      totalCredit: fromPaise(totalCreditPaise),
      differencePaise,
      difference: fromPaise(differencePaise),
      isBalanced,
    },
    counts: {
      activeVouchers,
      voidedVouchers,
      unbalancedVouchers: unbalancedVouchers.length,
      duplicateReferenceKeys: duplicateReferenceKeys.length,
      postedInvoices,
      invoicesMissingRevenueVoucher: invoicesMissingRevenueVoucher.length,
      successfulPayments,
      paymentsMissingReceiptVoucher: paymentsMissingReceiptVoucher.length,
      eligibleAssignments,
      assignmentsMissingAccrualVoucher: assignmentsMissingAccrualVoucher.length,
    },
    unbalancedVouchers,
    duplicateReferenceKeys,
    invoicesMissingRevenueVoucher,
    paymentsMissingReceiptVoucher,
    assignmentsMissingAccrualVoucher,
  };
}
