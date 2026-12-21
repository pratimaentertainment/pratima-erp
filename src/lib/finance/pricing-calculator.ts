/**
 * Canonical Integer-Paise Pricing Calculator & Invariant Guard for FRAMIQ
 * Supports both ITEMIZED (`ITEM_WISE`) and LUMP_SUM pricing modes cleanly.
 * All money math uses integer paise (Math.round(amount * 100)) to eliminate float drift.
 */

export type CanonicalPricingMode = 'ITEMIZED' | 'LUMP_SUM';
export type InputPricingMode = 'ITEMIZED' | 'ITEM_WISE' | 'LUMP_SUM' | string | null | undefined;
export type InputDiscountType = 'NONE' | 'PERCENTAGE' | 'FIXED' | 'FIXED_AMOUNT' | string | null | undefined;

export interface PricingLineInput {
  quantity: number;
  unitPrice: number;
  discountType?: InputDiscountType;
  discountValue?: number | null;
  taxPercentage?: number | null;
  isBillable?: boolean;
}

export interface DocumentPricingInput {
  mode?: InputPricingMode;
  items: PricingLineInput[];
  lumpSumAmount?: number | null;
  discountType?: InputDiscountType;
  discountValue?: number | null;
  taxRate?: number | null;
  isInterState?: boolean;
  roundToNearestInt?: boolean;
}

export interface ComputedPricingLine {
  quantity: number;
  unitPrice: number;
  unitPricePaise: number;
  discountType: 'NONE' | 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  calculatedSubtotal: number;
  calculatedDiscountAmount: number;
  calculatedTaxAmount: number;
  calculatedTotal: number;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
}

export interface ComputedDocumentPricing {
  mode: CanonicalPricingMode;
  lumpSumAmount: number | null;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  roundOff: number;
  grandTotal: number;
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  items: ComputedPricingLine[];
}

export function normalizePricingMode(mode?: InputPricingMode): CanonicalPricingMode {
  return mode === 'LUMP_SUM' ? 'LUMP_SUM' : 'ITEMIZED';
}

export function normalizePricingDiscountType(
  discountType?: InputDiscountType
): 'NONE' | 'PERCENTAGE' | 'FIXED' {
  if (discountType === 'PERCENTAGE') return 'PERCENTAGE';
  if (discountType === 'FIXED' || discountType === 'FIXED_AMOUNT') return 'FIXED';
  return 'NONE';
}

export function assertFiniteNonNegative(value: unknown, fieldName: string): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Invalid financial value for ${fieldName}: must be a finite non-negative number.`);
  }
  return num;
}

export function toPaise(amount: number | string | null | undefined): number {
  if (amount === null || amount === undefined || amount === '') return 0;
  const num = Number(amount);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary amount: ${String(amount)}`);
  }
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Number((Math.round(paise) / 100).toFixed(2));
}

function clampTaxRate(rate?: number | null): number {
  if (rate === null || rate === undefined) return 0;
  const num = Number(rate);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error('Tax rate must be a non-negative finite number.');
  }
  return Math.min(100, num);
}

function computeDiscountPaise(
  basePaise: number,
  discountType: 'NONE' | 'PERCENTAGE' | 'FIXED',
  rawDiscountValue: number
): number {
  if (discountType === 'NONE' || rawDiscountValue <= 0 || basePaise <= 0) {
    return 0;
  }
  if (discountType === 'PERCENTAGE') {
    const pct = Math.min(100, Math.max(0, rawDiscountValue));
    return Math.min(basePaise, Math.round((basePaise * pct) / 100));
  }
  return Math.min(basePaise, Math.max(0, toPaise(rawDiscountValue)));
}

/**
 * Pure integer-paise dual-mode pricing calculation.
 * - LUMP_SUM: Sanitizes all line item prices/taxes/totals to 0; computes totals strictly from `lumpSumAmount`.
 * - ITEMIZED: Computes line totals from qty * unitPrice - lineDiscount + lineTax; aggregates cleanly.
 */
export function calculateDocumentPricing(input: DocumentPricingInput): ComputedDocumentPricing {
  const mode = normalizePricingMode(input.mode);
  const docDiscountType = normalizePricingDiscountType(input.discountType);
  const docDiscountVal =
    input.discountValue != null ? assertFiniteNonNegative(input.discountValue, 'discountValue') : 0;
  const docTaxRate = clampTaxRate(input.taxRate);
  const isInterState = Boolean(input.isInterState);
  const roundToNearestInt = input.roundToNearestInt !== false;

  if (mode === 'LUMP_SUM') {
    if (input.lumpSumAmount === null || input.lumpSumAmount === undefined) {
      throw new Error('Lump-Sum package amount is required in LUMP_SUM pricing mode.');
    }
    const lumpSumNum = assertFiniteNonNegative(input.lumpSumAmount, 'lumpSumAmount');
    const subtotalPaise = toPaise(lumpSumNum);

    const sanitizedItems: ComputedPricingLine[] = (input.items || []).map((item) => {
      const qtyRaw = Number(item.quantity ?? 1);
      if (!Number.isFinite(qtyRaw) || qtyRaw < 1) {
        throw new Error('Item quantity must be at least 1.');
      }
      return {
        quantity: Math.floor(qtyRaw),
        unitPrice: 0,
        unitPricePaise: 0,
        discountType: 'NONE',
        discountValue: 0,
        calculatedSubtotal: 0,
        calculatedDiscountAmount: 0,
        calculatedTaxAmount: 0,
        calculatedTotal: 0,
        subtotalPaise: 0,
        discountPaise: 0,
        taxPaise: 0,
        totalPaise: 0,
      };
    });

    const discountPaise = computeDiscountPaise(subtotalPaise, docDiscountType, docDiscountVal);
    const taxablePaise = Math.max(0, subtotalPaise - discountPaise);
    const taxPaise = docTaxRate > 0 ? Math.round((taxablePaise * docTaxRate) / 100) : 0;
    const gstSplit = isInterState
      ? { cgstPaise: 0, sgstPaise: 0, igstPaise: taxPaise }
      : { cgstPaise: Math.floor(taxPaise / 2), sgstPaise: taxPaise - Math.floor(taxPaise / 2), igstPaise: 0 };

    const exactGrandPaise = taxablePaise + taxPaise;
    const grandTotalPaise = roundToNearestInt
      ? Math.round(exactGrandPaise / 100) * 100
      : exactGrandPaise;
    const roundOffPaise = grandTotalPaise - exactGrandPaise;

    return {
      mode: 'LUMP_SUM',
      lumpSumAmount: fromPaise(subtotalPaise),
      subtotal: fromPaise(subtotalPaise),
      discountAmount: fromPaise(discountPaise),
      taxableAmount: fromPaise(taxablePaise),
      taxAmount: fromPaise(taxPaise),
      cgstAmount: fromPaise(gstSplit.cgstPaise),
      sgstAmount: fromPaise(gstSplit.sgstPaise),
      igstAmount: fromPaise(gstSplit.igstPaise),
      roundOff: fromPaise(roundOffPaise),
      grandTotal: fromPaise(grandTotalPaise),
      subtotalPaise,
      discountPaise,
      taxablePaise,
      taxPaise,
      cgstPaise: gstSplit.cgstPaise,
      sgstPaise: gstSplit.sgstPaise,
      igstPaise: gstSplit.igstPaise,
      roundOffPaise,
      grandTotalPaise,
      items: sanitizedItems,
    };
  }

  // ITEMIZED (ITEM_WISE)
  let subtotalPaise = 0;
  let sumItemTaxPaise = 0;
  let hasExplicitItemTaxRates = false;

  const preLines = (input.items || []).map((item) => {
    const isBillable = item.isBillable !== false;
    const qtyRaw = Number(item.quantity ?? 1);
    if (!Number.isFinite(qtyRaw) || qtyRaw < 1) {
      throw new Error('Item quantity must be at least 1.');
    }
    const quantity = Math.floor(qtyRaw);
    const unitPriceNum = isBillable ? assertFiniteNonNegative(item.unitPrice ?? 0, 'unitPrice') : 0;
    const unitPricePaise = toPaise(unitPriceNum);
    const grossPaise = quantity * unitPricePaise;

    const itemDiscType = isBillable ? normalizePricingDiscountType(item.discountType) : 'NONE';
    const itemDiscVal =
      isBillable && item.discountValue != null
        ? assertFiniteNonNegative(item.discountValue, 'itemDiscountValue')
        : 0;
    const lineDiscPaise = computeDiscountPaise(grossPaise, itemDiscType, itemDiscVal);
    const lineSubPaise = Math.max(0, grossPaise - lineDiscPaise);

    if (item.taxPercentage != null && Number(item.taxPercentage) > 0) {
      hasExplicitItemTaxRates = true;
    }

    const effectiveLineTaxPct = isBillable
      ? clampTaxRate(item.taxPercentage != null ? item.taxPercentage : docTaxRate)
      : 0;
    const rawLineTaxPaise =
      effectiveLineTaxPct > 0 ? Math.round((lineSubPaise * effectiveLineTaxPct) / 100) : 0;

    subtotalPaise += lineSubPaise;
    sumItemTaxPaise += rawLineTaxPaise;

    return {
      quantity,
      unitPricePaise,
      discountType: itemDiscType,
      discountValue: itemDiscVal,
      lineSubPaise,
      lineDiscPaise,
      effectiveLineTaxPct,
      rawLineTaxPaise,
    };
  });

  const discountPaise = computeDiscountPaise(subtotalPaise, docDiscountType, docDiscountVal);
  const taxablePaise = Math.max(0, subtotalPaise - discountPaise);

  let taxPaise = 0;
  if (taxablePaise <= 0) {
    taxPaise = 0;
  } else if (!hasExplicitItemTaxRates) {
    taxPaise = docTaxRate > 0 ? Math.round((taxablePaise * docTaxRate) / 100) : 0;
  } else if (discountPaise === 0) {
    taxPaise = sumItemTaxPaise;
  } else if (subtotalPaise > 0) {
    // Prorate item-level tax proportionally after document-level discount
    taxPaise = Math.round((sumItemTaxPaise * taxablePaise) / subtotalPaise);
  }

  const computedItems: ComputedPricingLine[] = preLines.map((line) => {
    const lineTaxPaise = discountPaise === 0 ? line.rawLineTaxPaise : 0;
    const lineTotalPaise = line.lineSubPaise + lineTaxPaise;
    return {
      quantity: line.quantity,
      unitPrice: fromPaise(line.unitPricePaise),
      unitPricePaise: line.unitPricePaise,
      discountType: line.discountType,
      discountValue: line.discountValue,
      calculatedSubtotal: fromPaise(line.lineSubPaise),
      calculatedDiscountAmount: fromPaise(line.lineDiscPaise),
      calculatedTaxAmount: fromPaise(lineTaxPaise),
      calculatedTotal: fromPaise(lineTotalPaise),
      subtotalPaise: line.lineSubPaise,
      discountPaise: line.lineDiscPaise,
      taxPaise: lineTaxPaise,
      totalPaise: lineTotalPaise,
    };
  });

  const gstSplit = isInterState
    ? { cgstPaise: 0, sgstPaise: 0, igstPaise: taxPaise }
    : {
        cgstPaise: Math.floor(taxPaise / 2),
        sgstPaise: taxPaise - Math.floor(taxPaise / 2),
        igstPaise: 0,
      };

  const exactGrandPaise = taxablePaise + taxPaise;
  const grandTotalPaise = roundToNearestInt
    ? Math.round(exactGrandPaise / 100) * 100
    : exactGrandPaise;
  const roundOffPaise = grandTotalPaise - exactGrandPaise;

  return {
    mode: 'ITEMIZED',
    lumpSumAmount: null,
    subtotal: fromPaise(subtotalPaise),
    discountAmount: fromPaise(discountPaise),
    taxableAmount: fromPaise(taxablePaise),
    taxAmount: fromPaise(taxPaise),
    cgstAmount: fromPaise(gstSplit.cgstPaise),
    sgstAmount: fromPaise(gstSplit.sgstPaise),
    igstAmount: fromPaise(gstSplit.igstPaise),
    roundOff: fromPaise(roundOffPaise),
    grandTotal: fromPaise(grandTotalPaise),
    subtotalPaise,
    discountPaise,
    taxablePaise,
    taxPaise,
    cgstPaise: gstSplit.cgstPaise,
    sgstPaise: gstSplit.sgstPaise,
    igstPaise: gstSplit.igstPaise,
    roundOffPaise,
    grandTotalPaise,
    items: computedItems,
  };
}

/**
 * Validates that calculated totals match any client-submitted totals within 1 paisa,
 * and ensures LUMP_SUM items never carry non-zero prices.
 */
export function assertFinancialTotalsMatch(params: {
  calculated: ComputedDocumentPricing;
  submittedSubtotal?: number | null;
  submittedGrandTotal?: number | null;
}): void {
  const { calculated, submittedSubtotal, submittedGrandTotal } = params;

  const expectedGrandFromParts =
    calculated.subtotalPaise -
    calculated.discountPaise +
    calculated.taxPaise +
    calculated.roundOffPaise;
  if (Math.abs(expectedGrandFromParts - calculated.grandTotalPaise) > 1) {
    throw new Error(
      `Internal pricing mismatch: expected ${fromPaise(expectedGrandFromParts)}, computed ${calculated.grandTotal}.`
    );
  }

  if (calculated.mode === 'LUMP_SUM') {
    for (const item of calculated.items) {
      if (item.unitPricePaise !== 0 || item.subtotalPaise !== 0 || item.taxPaise !== 0 || item.totalPaise !== 0) {
        throw new Error('LUMP_SUM quotation line items must carry 0 individual pricing.');
      }
    }
  }

  if (submittedSubtotal !== undefined && submittedSubtotal !== null) {
    const subPaise = toPaise(submittedSubtotal);
    if (Math.abs(subPaise - calculated.subtotalPaise) > 1) {
      throw new Error(
        `Submitted subtotal (${fromPaise(subPaise)}) does not match server-calculated subtotal (${calculated.subtotal}).`
      );
    }
  }

  if (submittedGrandTotal !== undefined && submittedGrandTotal !== null) {
    const grandPaise = toPaise(submittedGrandTotal);
    if (Math.abs(grandPaise - calculated.grandTotalPaise) > 1) {
      throw new Error(
        `Submitted grand total (${fromPaise(grandPaise)}) does not match server-calculated total (${calculated.grandTotal}).`
      );
    }
  }
}

/**
 * Detects historical data integrity anomalies on persisted Quotations or Invoices
 * without mutating database records, so UI surfaces can display a clear amber warning.
 */
export function detectDocumentFinancialAnomaly(doc: {
  pricingMode?: InputPricingMode;
  lumpSumAmount?: number | string | null;
  subtotal?: number | string | null;
  discountAmount?: number | string | null;
  taxAmount?: number | string | null;
  roundOff?: number | string | null;
  grandTotal?: number | string | null;
  items?: Array<{
    unitPrice?: number | string | null;
    calculatedSubtotal?: number | string | null;
    calculatedTotal?: number | string | null;
    totalPrice?: number | string | null;
  }>;
}): { hasAnomaly: boolean; reason: string | null } {
  const mode = normalizePricingMode(doc.pricingMode);
  const subPaise = toPaise(Number(doc.subtotal ?? 0));
  const discPaise = toPaise(Number(doc.discountAmount ?? 0));
  const taxPaise = toPaise(Number(doc.taxAmount ?? 0));
  const roundPaise = toPaise(Number(doc.roundOff ?? 0));
  const grandPaise = toPaise(Number(doc.grandTotal ?? 0));
  const items = Array.isArray(doc.items) ? doc.items : [];

  if (mode === 'LUMP_SUM') {
    const hasLeakedLinePrice = items.some((it) => {
      const up = toPaise(Number(it.unitPrice ?? 0));
      const ct = toPaise(Number(it.calculatedTotal ?? it.totalPrice ?? 0));
      return up !== 0 || ct !== 0;
    });
    const lumpPaise =
      doc.lumpSumAmount != null ? toPaise(Number(doc.lumpSumAmount)) : null;

    if (hasLeakedLinePrice) {
      return {
        hasAnomaly: true,
        reason:
          'This legacy Lump-Sum record contains non-zero line-item pricing stored before dual-mode sanitization. The displayed Grand Total remains authoritative.',
      };
    }

    if (lumpPaise !== null && Math.abs(subPaise - lumpPaise) > 5) {
      return {
        hasAnomaly: true,
        reason:
          'Stored subtotal differs from the Lump-Sum package amount on this historical record.',
      };
    }
  }

  const expectedGrandPaise = subPaise - discPaise + taxPaise + roundPaise;
  if (Math.abs(expectedGrandPaise - grandPaise) > 5) {
    return {
      hasAnomaly: true,
      reason: `Stored financial breakdown (Subtotal ₹${fromPaise(subPaise)} − Discount ₹${fromPaise(discPaise)} + Tax ₹${fromPaise(taxPaise)} = ₹${fromPaise(expectedGrandPaise)}) does not reconcile with stored Grand Total (₹${fromPaise(grandPaise)}).`,
    };
  }

  if (mode === 'ITEMIZED' && items.length > 0) {
    const sumItemSub = items.reduce(
      (acc, it) => acc + toPaise(Number(it.calculatedSubtotal ?? it.unitPrice ?? 0)),
      0
    );
    const sumItemTotal = items.reduce(
      (acc, it) => acc + toPaise(Number(it.calculatedTotal ?? it.totalPrice ?? 0)),
      0
    );
    if (Math.abs(sumItemSub - subPaise) > 5 && Math.abs(sumItemTotal - subPaise) > 5 && Math.abs(sumItemTotal - grandPaise) > 5) {
      return {
        hasAnomaly: true,
        reason:
          'Line-item amounts on this historical record do not match the document subtotal.',
      };
    }
  }

  return { hasAnomaly: false, reason: null };
}

/**
 * Formats a human-readable Quotation code (e.g. LED-0001-R1) instead of raw UUID slices.
 */
export function resolveQuotationCode(quotation?: {
  id?: string | null;
  quoteNumber?: string | null;
  quotationNumber?: string | null;
  lead?: { leadCode?: string | null } | null;
  quotationRevisions?: Array<{ revisionNumber?: number | null }> | null;
  version?: number | null;
} | null): string | null {
  if (!quotation) return null;
  if (quotation.quoteNumber) return quotation.quoteNumber;
  if (quotation.quotationNumber) return quotation.quotationNumber;
  const revNum = quotation.quotationRevisions?.[0]?.revisionNumber ?? quotation.version;
  if (quotation.lead?.leadCode) {
    return revNum ? `${quotation.lead.leadCode}-R${revNum}` : quotation.lead.leadCode;
  }
  return quotation.id ? `QT-${quotation.id.slice(0, 8)}` : null;
}
