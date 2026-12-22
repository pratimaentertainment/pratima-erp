import assert from 'node:assert/strict';
import {
  calculateReceiptSettlementPaise,
  calculateTdsBreakdownPaise,
  resolveStaffAccrualPlan,
  toPaise,
} from '../src/lib/finance/pricing-calculator';
import {
  hasCallSheetDetailsChanged,
  hasSubEventScheduleOrLocationChanged,
} from '../src/lib/utils/sub-event-schedule';

function runTest(name: string, fn: () => void): void {
  fn();
  console.log(`PASS: ${name}`);
}

console.log('=== FRAMIQ Payout Accrual, TDS & Receipt Settlement Math Tests ===');

runTest('1. Multi-SubEvent payout accrues full combined sum (₹3,000 + ₹7,000 = ₹10,000) and stays idempotent on repeat unlock', () => {
  const siblings = [
    { id: 'sa-haldi', payoutAmount: '3000.00', voucherId: null as string | null },
    { id: 'sa-wedding', payoutAmount: '7000.00', voucherId: null as string | null },
  ];

  // First pass unlock on SubEvent 1 (Haldi)
  const plan1 = resolveStaffAccrualPlan({
    staffAssignment: siblings[0],
    siblingStaffAssignments: siblings,
  });
  assert.equal(plan1.action, 'POST_VOUCHER');
  if (plan1.action === 'POST_VOUCHER') {
    assert.equal(plan1.referenceId, 'ASG-STAFF-sa-haldi');
    assert.equal(plan1.payoutAmount, 3000);
    siblings[0].voucherId = 'voucher-haldi';
  }

  // First pass unlock on SubEvent 2 (Wedding)
  const plan2 = resolveStaffAccrualPlan({
    staffAssignment: siblings[1],
    siblingStaffAssignments: siblings,
  });
  assert.equal(plan2.action, 'POST_VOUCHER');
  if (plan2.action === 'POST_VOUCHER') {
    assert.equal(plan2.referenceId, 'ASG-STAFF-sa-wedding');
    assert.equal(plan2.payoutAmount, 7000);
    siblings[1].voucherId = 'voucher-wedding';
  }

  const totalAccrued =
    (plan1.action === 'POST_VOUCHER' ? plan1.payoutAmount : 0) +
    (plan2.action === 'POST_VOUCHER' ? plan2.payoutAmount : 0);
  assert.equal(totalAccrued, 10000);

  // Repeated unlock pass must skip both cleanly (no double-posting)
  const repeat1 = resolveStaffAccrualPlan({
    staffAssignment: siblings[0],
    siblingStaffAssignments: siblings,
  });
  const repeat2 = resolveStaffAccrualPlan({
    staffAssignment: siblings[1],
    siblingStaffAssignments: siblings,
  });
  assert.equal(repeat1.action, 'SKIP_ALREADY_SYNCED');
  assert.equal(repeat2.action, 'SKIP_ALREADY_SYNCED');
});

runTest('2. Legacy single-subevent ASG-PAYOUT-* voucher links cleanly without double-posting, and partial multi-subevent legacy accrues missing delta', () => {
  // Historical single-subevent booking
  const singleSiblings = [{ id: 'sa-1', payoutAmount: '5000', voucherId: null }];
  const singlePlan = resolveStaffAccrualPlan({
    staffAssignment: singleSiblings[0],
    siblingStaffAssignments: singleSiblings,
    legacyEventVoucher: { id: 'v-legacy-1', totalDebitAmount: 5000 },
  });
  assert.equal(singlePlan.action, 'LINK_EXISTING_VOUCHER');

  // Historical partial multi-subevent booking (legacy voucher only accrued SubEvent 1's 3000)
  const multiSiblings = [
    { id: 'sa-1', payoutAmount: '3000', voucherId: null as string | null },
    { id: 'sa-2', payoutAmount: '7000', voucherId: null as string | null },
  ];
  const multiPlan1 = resolveStaffAccrualPlan({
    staffAssignment: multiSiblings[0],
    siblingStaffAssignments: multiSiblings,
    legacyEventVoucher: { id: 'v-legacy-partial', totalDebitAmount: 3000 },
  });
  assert.equal(multiPlan1.action, 'LINK_EXISTING_VOUCHER');
  multiSiblings[0].voucherId = 'v-legacy-partial';

  const multiPlan2 = resolveStaffAccrualPlan({
    staffAssignment: multiSiblings[1],
    siblingStaffAssignments: multiSiblings,
    legacyEventVoucher: { id: 'v-legacy-partial', totalDebitAmount: 3000 },
  });
  assert.equal(multiPlan2.action, 'POST_VOUCHER');
  if (multiPlan2.action === 'POST_VOUCHER') {
    assert.equal(multiPlan2.payoutAmount, 7000);
    assert.equal(multiPlan2.referenceId, 'ASG-STAFF-sa-2');
  }
});

runTest('3. Fractional TDS integer-paise math maintains exact gross === tds + net invariant', () => {
  for (const gross of [1000.33, 3333.33, 19999.99, 5000]) {
    for (const rate of [0, 1, 2, 10, 20]) {
      const res = calculateTdsBreakdownPaise({ grossAmount: gross, tdsRate: rate });
      assert.equal(res.tdsPaise + res.netPayablePaise, res.grossPaise);
      assert.equal(toPaise(res.tdsAmount) + toPaise(res.netPayableAmount), toPaise(res.grossAmount));
    }
  }

  assert.throws(() => calculateTdsBreakdownPaise({ grossAmount: -100, tdsRate: 10 }));
  assert.throws(() => calculateTdsBreakdownPaise({ grossAmount: 0, tdsRate: 10 }));
  assert.throws(() => calculateTdsBreakdownPaise({ grossAmount: Number.NaN, tdsRate: 10 }));
});

runTest('4. Receipt settlement integer-paise allocation guarantees exact amount === settle + surplus', () => {
  const autoSplit = calculateReceiptSettlementPaise({
    amount: 1000.55,
    surplusAmount: 333.22,
  });
  assert.equal(autoSplit.settleAmount, 667.33);
  assert.equal(autoSplit.settlePaise + autoSplit.surplusPaise, autoSplit.amountPaise);

  const explicitSplit = calculateReceiptSettlementPaise({
    amount: '15000.75',
    settleAmount: '12000.50',
    surplusAmount: '3000.25',
  });
  assert.equal(explicitSplit.settlePaise + explicitSplit.surplusPaise, explicitSplit.amountPaise);

  assert.throws(() =>
    calculateReceiptSettlementPaise({ amount: 100, settleAmount: 60, surplusAmount: 50 })
  );
  assert.throws(() => calculateReceiptSettlementPaise({ amount: 100, surplusAmount: 150 }));
  assert.throws(() => calculateReceiptSettlementPaise({ amount: -10 }));
  assert.throws(() => calculateReceiptSettlementPaise({ amount: Number.NaN }));
});

runTest('5. SubEvent schedule diff ignores unchanged/equivalent inputs and flags real edits cleanly', () => {
  const existing = {
    startTime: '09:30',
    endTime: '18:00',
    eventStartTime: '11:15',
    locationVenue: 'Grand Palace Hall',
    venueAddress: 'MG Road, Pune',
    googleMapsUrl: 'https://maps.google.com/?q=18.52,73.85',
    crewReportingNote: 'Enter via Gate 2',
  };

  // Identical fields (even with AM/PM vs 24h or extra whitespace) must NOT count as changed
  assert.equal(
    hasSubEventScheduleOrLocationChanged(existing, {
      callTime: '9:30 AM',
      packUpTime: '06:00 PM',
      eventStartTime: '11:15 AM',
      venue: '  Grand Palace Hall ',
      address: 'MG Road, Pune',
      googleMapsUrl: 'https://maps.google.com/?q=18.52,73.85',
      crewReportingNote: 'Enter via Gate 2',
    }),
    false
  );

  // Changing venue or call time or crew note triggers scheduleUpdatedAt
  assert.equal(
    hasSubEventScheduleOrLocationChanged(existing, {
      callTime: '09:00',
      packUpTime: '18:00',
      eventStartTime: '11:15',
      venue: 'Grand Palace Hall',
      address: 'MG Road, Pune',
      googleMapsUrl: 'https://maps.google.com/?q=18.52,73.85',
      crewReportingNote: 'Enter via Gate 2',
    }),
    true
  );

  // Legacy SubEvent without scheduleUpdatedAt must never show false alarm even if updatedAt > callSheet.updatedAt
  assert.equal(
    hasCallSheetDetailsChanged(
      { scheduleUpdatedAt: null },
      { updatedAt: '2026-12-20T10:00:00Z', createdAt: '2026-12-20T10:00:00Z' }
    ),
    false
  );

  // Real schedule edit after CallSheet dispatch triggers badge; re-dispatch clears it
  assert.equal(
    hasCallSheetDetailsChanged(
      { scheduleUpdatedAt: '2026-12-20T12:00:00Z' },
      { updatedAt: '2026-12-20T10:00:00Z', createdAt: '2026-12-20T10:00:00Z' }
    ),
    true
  );
  assert.equal(
    hasCallSheetDetailsChanged(
      { scheduleUpdatedAt: '2026-12-20T12:00:00Z' },
      { updatedAt: '2026-12-20T12:05:00Z', createdAt: '2026-12-20T10:00:00Z' }
    ),
    false
  );
});

console.log('ALL PAYOUT, TDS & RECEIPT MATH TESTS PASSED.');
