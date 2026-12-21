import assert from 'node:assert/strict';
import { quotationFormSchema } from '../src/validations/quotation.schema';
import {
  calculateDocumentPricing,
  assertFinancialTotalsMatch,
  detectDocumentFinancialAnomaly,
  resolveQuotationCode,
  toPaise,
  fromPaise,
} from '../src/lib/finance/pricing-calculator';
import { QuotationValidators } from '../src/services/quotation/quotation.validators';
import {
  BusinessRuleError,
  InvalidStateTransitionError,
} from '../src/services/quotation/quotation.errors';

function runTest(name: string, fn: () => void): void {
  fn();
  console.log(`PASS: ${name}`);
}

console.log('=== FRAMIQ Dual-Mode Pricing & State Integrity Test Suite ===');

// 1. LUMP_SUM with leaked 50000 default unitPrice and agreed 5000 total
runTest('1. LUMP_SUM sanitizes leaked 50000 unitPrice to 0 when agreed total is 5000', () => {
  const res = calculateDocumentPricing({
    mode: 'LUMP_SUM',
    lumpSumAmount: 5000,
    items: [
      { quantity: 1, unitPrice: 50000, discountType: 'FIXED', discountValue: 500 },
      { quantity: 2, unitPrice: 12500, discountType: 'PERCENTAGE', discountValue: 10 },
    ],
    discountType: 'NONE',
    discountValue: 0,
    taxRate: 0,
  });

  assert.equal(res.mode, 'LUMP_SUM');
  assert.equal(res.subtotal, 5000);
  assert.equal(res.discountAmount, 0);
  assert.equal(res.taxAmount, 0);
  assert.equal(res.grandTotal, 5000);
  assert.equal(res.items.length, 2);
  for (const item of res.items) {
    assert.equal(item.unitPrice, 0);
    assert.equal(item.calculatedSubtotal, 0);
    assert.equal(item.calculatedDiscountAmount, 0);
    assert.equal(item.calculatedTaxAmount, 0);
    assert.equal(item.calculatedTotal, 0);
    assert.equal(item.discountType, 'NONE');
  }

  assertFinancialTotalsMatch({
    calculated: res,
    submittedSubtotal: 5000,
    submittedGrandTotal: 5000,
  });
});

// 2. LUMP_SUM revision preservation
runTest('2. LUMP_SUM preserves package amount cleanly across revisions without line drift', () => {
  const r1 = calculateDocumentPricing({
    mode: 'LUMP_SUM',
    lumpSumAmount: 65000,
    items: [{ quantity: 1, unitPrice: 0 }],
    taxRate: 0,
  });
  const r2 = calculateDocumentPricing({
    mode: 'LUMP_SUM',
    lumpSumAmount: r1.lumpSumAmount,
    items: [
      { quantity: 1, unitPrice: 0 },
      { quantity: 1, unitPrice: 45000 }, // leaked catalog rate in revision payload
    ],
    taxRate: 0,
  });

  assert.equal(r2.subtotal, 65000);
  assert.equal(r2.grandTotal, 65000);
  assert.equal(r2.items[1].unitPrice, 0);
  assertFinancialTotalsMatch({ calculated: r2, submittedSubtotal: 65000, submittedGrandTotal: 65000 });
});

// 3. LUMP_SUM + Discount + 18% GST (CGST/SGST and IGST) + integer-paise math & rounding
runTest('3. LUMP_SUM with discount, 18% GST split (CGST/SGST & IGST), and decimal paise rounding', () => {
  const intra = calculateDocumentPricing({
    mode: 'LUMP_SUM',
    lumpSumAmount: 10000,
    items: [{ quantity: 1, unitPrice: 99999 }],
    discountType: 'FIXED',
    discountValue: 1000, // taxable = 9000
    taxRate: 18, // 18% of 9000 = 1620 -> CGST 810 + SGST 810 -> total 10620
    isInterState: false,
  });

  assert.equal(intra.subtotal, 10000);
  assert.equal(intra.discountAmount, 1000);
  assert.equal(intra.taxableAmount, 9000);
  assert.equal(intra.taxAmount, 1620);
  assert.equal(intra.cgstAmount, 810);
  assert.equal(intra.sgstAmount, 810);
  assert.equal(intra.igstAmount, 0);
  assert.equal(intra.roundOff, 0);
  assert.equal(intra.grandTotal, 10620);

  const inter = calculateDocumentPricing({
    mode: 'LUMP_SUM',
    lumpSumAmount: 5555,
    items: [{ quantity: 1, unitPrice: 0 }],
    discountType: 'PERCENTAGE',
    discountValue: 10, // disc 555.50 -> taxable 4999.50 -> 18% GST = 899.91 -> exact 5899.41 -> round 5899 (-0.41)
    taxRate: 18,
    isInterState: true,
    roundToNearestInt: true,
  });

  assert.equal(inter.igstAmount, inter.taxAmount);
  assert.equal(inter.cgstAmount, 0);
  assert.equal(inter.sgstAmount, 0);
  assert.equal(
    toPaise(inter.subtotal) - toPaise(inter.discountAmount) + toPaise(inter.taxAmount) + toPaise(inter.roundOff),
    toPaise(inter.grandTotal)
  );
  assertFinancialTotalsMatch({ calculated: inter });
});

// 4. ITEMIZED: 0 + 5000 = 5000
runTest('4. ITEMIZED (ITEM_WISE): ₹0 + ₹5,000 yields exact ₹5,000 subtotal and grandTotal', () => {
  const res = calculateDocumentPricing({
    mode: 'ITEM_WISE',
    items: [
      { quantity: 1, unitPrice: 0 },
      { quantity: 1, unitPrice: 5000 },
    ],
    discountType: 'NONE',
    discountValue: 0,
    taxRate: 0,
  });

  assert.equal(res.mode, 'ITEMIZED');
  assert.equal(res.subtotal, 5000);
  assert.equal(res.grandTotal, 5000);
  assertFinancialTotalsMatch({ calculated: res, submittedSubtotal: 5000, submittedGrandTotal: 5000 });
});

// 5. ITEMIZED: 50000 - 45000 discount = 5000
runTest('5. ITEMIZED: ₹50,000 - ₹45,000 fixed discount = ₹5,000', () => {
  const res = calculateDocumentPricing({
    mode: 'ITEMIZED',
    items: [{ quantity: 1, unitPrice: 50000 }],
    discountType: 'FIXED_AMOUNT',
    discountValue: 45000,
    taxRate: 0,
  });

  assert.equal(res.subtotal, 50000);
  assert.equal(res.discountAmount, 45000);
  assert.equal(res.taxableAmount, 5000);
  assert.equal(res.grandTotal, 5000);
  assertFinancialTotalsMatch({ calculated: res, submittedSubtotal: 50000, submittedGrandTotal: 5000 });
});

// 6. ITEMIZED mismatch guard: 50000 subtotal with 0 discount cannot match submitted 5000 grandTotal
runTest('6. ITEMIZED mismatch guard rejects ₹50,000 - ₹0 != ₹5,000', () => {
  const res = calculateDocumentPricing({
    mode: 'ITEMIZED',
    items: [{ quantity: 1, unitPrice: 50000 }],
    discountType: 'NONE',
    discountValue: 0,
    taxRate: 0,
  });

  assert.equal(res.grandTotal, 50000);
  assert.throws(
    () =>
      assertFinancialTotalsMatch({
        calculated: res,
        submittedSubtotal: 50000,
        submittedGrandTotal: 5000,
      }),
    /does not match server-calculated total/
  );
});

// 7. Quotation state-machine lock on ACCEPTED / booked / invoiced quotations
runTest('7. State-machine blocks ACCEPTED -> REJECTED / SENT and blocks revisions on accepted/booked quotes', () => {
  assert.throws(
    () => QuotationValidators.validateStatusTransition('ACCEPTED', 'REJECTED'),
    InvalidStateTransitionError
  );
  assert.throws(
    () => QuotationValidators.validateStatusTransition('ACCEPTED', 'SENT'),
    InvalidStateTransitionError
  );
  assert.throws(
    () => QuotationValidators.validateRevisionCreation('q-1', 'ACCEPTED'),
    BusinessRuleError
  );
  assert.throws(
    () => QuotationValidators.validateRevisionCreation('q-1', 'SENT', { hasBooking: true }),
    BusinessRuleError
  );
  assert.throws(
    () =>
      QuotationValidators.validateNotLocked({
        id: 'q-1',
        status: 'ACCEPTED',
        eventBooking: { id: 'b-1' },
        invoice: { id: 'inv-1' },
      }),
    BusinessRuleError
  );
});

// 8. Anomaly detector & readable quotation code resolver
runTest('8. detectDocumentFinancialAnomaly catches legacy leak while clearing clean quotes, and resolveQuotationCode formats LED-0001-R1', () => {
  const dirty = detectDocumentFinancialAnomaly({
    pricingMode: 'LUMP_SUM',
    lumpSumAmount: 5000,
    subtotal: 50000,
    discountAmount: 0,
    taxAmount: 0,
    grandTotal: 5000,
    items: [
      { unitPrice: 0, calculatedTotal: 0 },
      { unitPrice: 50000, calculatedTotal: 50000 },
    ],
  });
  assert.equal(dirty.hasAnomaly, true);

  const clean = detectDocumentFinancialAnomaly({
    pricingMode: 'LUMP_SUM',
    lumpSumAmount: 5000,
    subtotal: 5000,
    discountAmount: 0,
    taxAmount: 0,
    grandTotal: 5000,
    items: [{ unitPrice: 0, calculatedTotal: 0 }],
  });
  assert.equal(clean.hasAnomaly, false);

  const code = resolveQuotationCode({
    id: '0772c059-01e2-4d6a-b606-03297e770b3',
    lead: { leadCode: 'LED-0001' },
    quotationRevisions: [{ revisionNumber: 1 }],
  });
  assert.equal(code, 'LED-0001-R1');
  assert.equal(fromPaise(toPaise(123.456)), 123.46);
});

// 9. Quotation form empty-default & strict submit validation rules
runTest('9. Quotation form schema rejects blank item title, missing ITEMIZED rate, and missing LUMP_SUM total without NaN', () => {
  const baseLead = '11111111-1111-4111-8111-111111111111';

  const blankItemRes = quotationFormSchema.safeParse({
    leadId: baseLead,
    title: 'Wedding Proposal',
    pricingMode: 'ITEMIZED',
    items: [{ itemName: '   ', quantity: 1, unitPrice: 5000 }],
  });
  assert.equal(blankItemRes.success, false);

  const missingItemizedRateRes = quotationFormSchema.safeParse({
    leadId: baseLead,
    title: 'Wedding Proposal',
    pricingMode: 'ITEMIZED',
    items: [{ itemName: 'Candid Photography', quantity: 1, unitPrice: '' }],
  });
  assert.equal(missingItemizedRateRes.success, false);

  const explicitZeroRateRes = quotationFormSchema.safeParse({
    leadId: baseLead,
    title: 'Wedding Proposal',
    pricingMode: 'ITEMIZED',
    items: [{ itemName: 'Complimentary Couple Portrait', quantity: 1, unitPrice: 0 }],
  });
  assert.equal(explicitZeroRateRes.success, true);

  const missingLumpSumRes = quotationFormSchema.safeParse({
    leadId: baseLead,
    title: 'Wedding Package',
    pricingMode: 'LUMP_SUM',
    lumpSumAmount: '',
    items: [{ itemName: 'Candid Photography', quantity: 1, unitPrice: null }],
  });
  assert.equal(missingLumpSumRes.success, false);

  const validLumpSumRes = quotationFormSchema.safeParse({
    leadId: baseLead,
    title: 'Wedding Package',
    pricingMode: 'LUMP_SUM',
    lumpSumAmount: 55000,
    items: [{ itemName: 'Candid Photography', quantity: 1, unitPrice: null }],
  });
  assert.equal(validLumpSumRes.success, true);
});

console.log('ALL FINANCIAL INTEGRITY REGRESSION TESTS PASSED.');
