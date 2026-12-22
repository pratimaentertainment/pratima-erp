import { EntryType } from '@prisma/client';
import { fromPaise, toPaise } from './pricing-calculator';

export interface InvoiceRevenueSyncInput {
  id: string;
  invoiceNumber: string;
  status: string;
  grandTotal: number | string;
  taxAmount?: number | string | null;
  cgstAmount?: number | string | null;
  sgstAmount?: number | string | null;
  igstAmount?: number | string | null;
  customerTradeName?: string | null;
}

export interface PlannedRevenueJournalLeg {
  role: 'AR' | 'REVENUE' | 'CGST' | 'SGST' | 'IGST' | 'GST_UNSPLIT';
  accountCode: string;
  preferredNameKeyword: string;
  accountType: 'ASSET' | 'REVENUE' | 'LIABILITY';
  entryType: EntryType;
  amount: number;
  amountPaise: number;
}

export type InvoiceRevenueJournalPlan =
  | {
      action: 'SKIP';
      reason: string;
    }
  | {
      action: 'POST';
      referenceId: string;
      grandTotalPaise: number;
      taxableRevenuePaise: number;
      totalTaxPaise: number;
      legs: PlannedRevenueJournalLeg[];
    };

/**
 * Pure integer-paise double-entry planner for Invoice REVENUE accrual.
 * Uses authoritative invoice grandTotal & tax fields directly (never invoice line items)
 * so LUMP_SUM invoices can never leak item-level base prices into Revenue.
 * Guarantees SUM(Debit Paise) === SUM(Credit Paise) within 0 paise.
 */
export function buildInvoiceRevenueJournalPlan(
  invoice: InvoiceRevenueSyncInput
): InvoiceRevenueJournalPlan {
  const status = String(invoice.status || '').toUpperCase();
  if (status === 'DRAFT' || status === 'CANCELLED') {
    return {
      action: 'SKIP',
      reason: `Invoice #${invoice.invoiceNumber} has status ${status}; revenue accrual is skipped.`,
    };
  }

  const grandTotalPaise = toPaise(invoice.grandTotal);
  if (grandTotalPaise <= 0) {
    return {
      action: 'SKIP',
      reason: `Invoice #${invoice.invoiceNumber} has zero grandTotal; no revenue voucher posted.`,
    };
  }

  const cgstPaise = Math.max(0, toPaise(invoice.cgstAmount ?? 0));
  const sgstPaise = Math.max(0, toPaise(invoice.sgstAmount ?? 0));
  const igstPaise = Math.max(0, toPaise(invoice.igstAmount ?? 0));
  const declaredTaxPaise = Math.max(0, toPaise(invoice.taxAmount ?? 0));

  const splitTaxSum = cgstPaise + sgstPaise + igstPaise;
  let unsplitTaxPaise = 0;
  if (splitTaxSum === 0 && declaredTaxPaise > 0) {
    unsplitTaxPaise = declaredTaxPaise;
  } else if (declaredTaxPaise > splitTaxSum) {
    unsplitTaxPaise = declaredTaxPaise - splitTaxSum;
  }

  const totalTaxPaise = splitTaxSum + unsplitTaxPaise;
  const taxableRevenuePaise = grandTotalPaise - totalTaxPaise;

  if (taxableRevenuePaise < 0) {
    throw new Error(
      `Invoice #${invoice.invoiceNumber} tax (${fromPaise(totalTaxPaise)}) exceeds grandTotal (${fromPaise(grandTotalPaise)}).`
    );
  }

  const legs: PlannedRevenueJournalLeg[] = [
    {
      role: 'AR',
      accountCode: '1100',
      preferredNameKeyword: 'Accounts Receivable',
      accountType: 'ASSET',
      entryType: EntryType.DEBIT,
      amount: fromPaise(grandTotalPaise),
      amountPaise: grandTotalPaise,
    },
  ];

  if (taxableRevenuePaise > 0) {
    legs.push({
      role: 'REVENUE',
      accountCode: '4010',
      preferredNameKeyword: 'Photography Revenue',
      accountType: 'REVENUE',
      entryType: EntryType.CREDIT,
      amount: fromPaise(taxableRevenuePaise),
      amountPaise: taxableRevenuePaise,
    });
  }

  if (cgstPaise > 0) {
    legs.push({
      role: 'CGST',
      accountCode: '2040',
      preferredNameKeyword: 'Output CGST',
      accountType: 'LIABILITY',
      entryType: EntryType.CREDIT,
      amount: fromPaise(cgstPaise),
      amountPaise: cgstPaise,
    });
  }

  if (sgstPaise > 0) {
    legs.push({
      role: 'SGST',
      accountCode: '2050',
      preferredNameKeyword: 'Output SGST',
      accountType: 'LIABILITY',
      entryType: EntryType.CREDIT,
      amount: fromPaise(sgstPaise),
      amountPaise: sgstPaise,
    });
  }

  if (igstPaise > 0) {
    legs.push({
      role: 'IGST',
      accountCode: '2060',
      preferredNameKeyword: 'Output IGST',
      accountType: 'LIABILITY',
      entryType: EntryType.CREDIT,
      amount: fromPaise(igstPaise),
      amountPaise: igstPaise,
    });
  }

  if (unsplitTaxPaise > 0) {
    legs.push({
      role: 'GST_UNSPLIT',
      accountCode: '2100',
      preferredNameKeyword: 'Output Tax Payable',
      accountType: 'LIABILITY',
      entryType: EntryType.CREDIT,
      amount: fromPaise(unsplitTaxPaise),
      amountPaise: unsplitTaxPaise,
    });
  }

  const debitSum = legs
    .filter((l) => l.entryType === EntryType.DEBIT)
    .reduce((acc, l) => acc + l.amountPaise, 0);
  const creditSum = legs
    .filter((l) => l.entryType === EntryType.CREDIT)
    .reduce((acc, l) => acc + l.amountPaise, 0);

  if (debitSum !== creditSum || debitSum !== grandTotalPaise) {
    throw new Error(
      `Double-entry invariant failed for Invoice #${invoice.invoiceNumber}: debit=${debitSum} != credit=${creditSum}.`
    );
  }

  return {
    action: 'POST',
    referenceId: `INV-${invoice.id}`,
    grandTotalPaise,
    taxableRevenuePaise,
    totalTaxPaise,
    legs,
  };
}
