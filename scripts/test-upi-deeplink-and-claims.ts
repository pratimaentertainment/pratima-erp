import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  UPI_HIGH_VALUE_INTENT_THRESHOLD_INR,
  buildPaymentShareWhatsAppText,
  buildUpiPayUri,
  isHighValueUpiAdvance,
  normalizePaymentDetails,
  normalizeUpiId,
  sanitizeUpiText,
} from '../src/lib/validations/payment-details.schema';
import {
  CLAIM_PAYMENT_METHODS,
  canTransitionClaimStatus,
  formatCopyableAmount,
  generateManualClaimNumber,
  normalizeBankReference,
  rupeesToPaiseSafe,
  validateClaimAmount,
} from '../src/lib/payments/manual-payment-claim-utils';

function runTests() {
  let passedSuites = 0;

  // Suite 1: normalizeUpiId normalization & validation
  assert.equal(normalizeUpiId('  Pratima.Studio@OKAXIS  '), 'pratima.studio@okaxis');
  assert.equal(normalizeUpiId('9822012345\u200B@YBL\uFEFF'), '9822012345@ybl');
  assert.equal(normalizeUpiId('studio_01@hdfc12'), 'studio_01@hdfc12');
  assert.equal(normalizeUpiId('invalid-upi'), null);
  assert.equal(normalizeUpiId('a@b'), null);
  assert.equal(normalizeUpiId(''), null);
  assert.equal(normalizeUpiId(null), null);
  const normalizedDetails = normalizePaymentDetails({ upiId: '  Studio@OKSBI\u200B ' });
  assert.equal(normalizedDetails.upiId, 'studio@oksbi');
  const invalidNormalizedDetails = normalizePaymentDetails({ upiId: 'not-a-vpa' });
  assert.equal(invalidNormalizedDetails.upiId, null);
  passedSuites++;
  console.log('✓ Suite 1 passed: normalizeUpiId trims, lowercases, strips zero-width chars, handles numeric bank suffixes');

  // Suite 2: sanitizeUpiText stripping & truncation
  assert.equal(
    sanitizeUpiText('Pratima Studio & Films #1? + Extra/Quote "Test" 🎉'),
    'Pratima Studio Films 1 Extra Quote Test'
  );
  assert.equal(
    sanitizeUpiText('प्रतिमा स्टुडिओ Studio 2027', 50, 'Studio Payment'),
    'Studio 2027'
  );
  assert.equal(
    sanitizeUpiText('प्रतिमा स्टुडिओ', 50, 'Studio Payment'),
    'Studio Payment'
  );
  assert.equal(
    sanitizeUpiText('Very Long Photography Studio Name That Exceeds Maximum Character Limit', 24).length <= 24,
    true
  );
  passedSuites++;
  console.log('✓ Suite 2 passed: sanitizeUpiText strips Devanagari, special URI chars, emojis & enforces maxLen');

  // Suite 3: buildUpiPayUri encoding (%20, zero +, zero unsigned merchant params, <= 100000 cap, includeAmount: false)
  const sampleUri = buildUpiPayUri({
    upiId: '  PratimaStudio@OKAXIS  ',
    payeeName: 'Pratima Studio & Films',
    amount: 25000,
    note: 'LED 0001 R1',
  });
  assert.ok(sampleUri, 'Expected non-null UPI URI');
  assert.ok(sampleUri.startsWith('upi://pay?'), 'Must start with upi://pay?');
  assert.equal(sampleUri.includes('+'), false, 'URI query string must NEVER use + for spaces');
  assert.ok(sampleUri.includes('Pratima%20Studio%20Films'), 'Spaces must be encoded as %20');
  assert.ok(sampleUri.includes('am=25000.00'), 'Amount must format strictly with .toFixed(2)');
  assert.ok(sampleUri.includes('cu=INR'), 'Currency must be INR');
  for (const forbidden of ['mc=', 'tr=', 'mode=', 'orgid=', 'sign=', 'url=']) {
    assert.equal(sampleUri.includes(forbidden), false, `Unsigned URI must NOT include ${forbidden}`);
  }

  const noAmountUri = buildUpiPayUri({
    upiId: 'pratimastudio@okaxis',
    payeeName: 'Pratima Studio',
    amount: 25000,
    note: 'LED-0001-R1',
    includeAmount: false,
  });
  assert.ok(noAmountUri, 'Expected manual-amount URI');
  assert.equal(noAmountUri.includes('am='), false, 'includeAmount: false must omit am=');
  assert.ok(noAmountUri.includes('pa='), 'includeAmount: false must retain pa=');
  assert.ok(noAmountUri.includes('pn='), 'includeAmount: false must retain pn=');
  assert.ok(noAmountUri.includes('cu=INR'), 'includeAmount: false must retain cu=INR');
  assert.ok(noAmountUri.includes('tn=LED-0001-R1'), 'includeAmount: false must retain tn=');

  const overCapUri = buildUpiPayUri({
    upiId: 'pratimastudio@okaxis',
    payeeName: 'Pratima Studio',
    amount: 150000,
    note: 'LED-0002',
  });
  assert.ok(overCapUri, 'Expected safe fallback URI above ₹1,00,000');
  assert.equal(overCapUri.includes('am='), false, 'Amounts > 100000 must omit am= cleanly');
  passedSuites++;
  console.log('✓ Suite 3 passed: buildUpiPayUri uses %20 (0 +), omits unsigned merchant params, enforces ₹1L cap & includeAmount:false');

  // Suite 4: High-value threshold & WhatsApp share text hygiene
  assert.equal(UPI_HIGH_VALUE_INTENT_THRESHOLD_INR, 2000);
  assert.equal(isHighValueUpiAdvance(2000), false);
  assert.equal(isHighValueUpiAdvance(2001), true);
  assert.equal(isHighValueUpiAdvance(25000), true);
  assert.equal(isHighValueUpiAdvance(null), false);

  const waText = buildPaymentShareWhatsAppText({
    studioName: 'Pratima Studio',
    clientName: 'Rohan',
    referenceLabel: 'LED-0001-R1',
    amountDue: 25000,
    bankDetails: { upiId: 'pratimastudio@okaxis', bankName: 'HDFC' },
  });
  assert.ok(waText.includes('pratimastudio@okaxis'), 'WhatsApp text must include UPI ID');
  assert.ok(waText.includes('25,000'), 'WhatsApp text must include formatted INR amount');
  assert.equal(waText.includes('upi://pay'), false, 'WhatsApp share text must NOT embed raw upi://pay deep link');
  passedSuites++;
  console.log('✓ Suite 4 passed: isHighValueUpiAdvance (>2000) & WhatsApp text hygiene (zero raw upi://pay) verified');

  // Suite 5: Manual Payment Claim utilities & strict state machine
  assert.equal(CLAIM_PAYMENT_METHODS.length, 5);
  assert.equal(normalizeBankReference('  utr 4012 3456 7890\u200B '), 'UTR401234567890');
  assert.equal(normalizeBankReference('imps/98765432-1'), 'IMPS/98765432-1');
  assert.equal(normalizeBankReference('short'), null);
  assert.equal(normalizeBankReference('invalid@ref$'), null);

  assert.equal(rupeesToPaiseSafe(25000), 2500000);
  assert.equal(rupeesToPaiseSafe('1500.50'), 150050);
  assert.equal(rupeesToPaiseSafe(0), null);
  assert.equal(rupeesToPaiseSafe(-100), null);
  assert.equal(rupeesToPaiseSafe(Number.NaN), null);

  assert.equal(formatCopyableAmount(25000), '25000.00');
  assert.equal(formatCopyableAmount(1500.5), '1500.50');
  assert.equal(formatCopyableAmount(0), '0.00');

  assert.equal(canTransitionClaimStatus('AWAITING_VERIFICATION', 'APPROVED'), true);
  assert.equal(canTransitionClaimStatus('AWAITING_VERIFICATION', 'REJECTED'), true);
  assert.equal(canTransitionClaimStatus('APPROVED', 'APPROVED'), false);
  assert.equal(canTransitionClaimStatus('APPROVED', 'REJECTED'), false);
  assert.equal(canTransitionClaimStatus('REJECTED', 'APPROVED'), false);
  assert.equal(canTransitionClaimStatus('APPROVED', 'AWAITING_VERIFICATION'), false);

  const claimNo = generateManualClaimNumber(new Date('2027-01-01T10:00:00Z'), 'ab12cd');
  assert.equal(claimNo, 'MPC-20270101-AB12CD');
  assert.match(generateManualClaimNumber(), /^MPC-\d{8}-[A-Z0-9]{6}$/);

  assert.equal(validateClaimAmount({ claimedPaise: 2500000, maxExpectedPaise: 5000000 }).valid, true);
  assert.equal(validateClaimAmount({ claimedPaise: 0, maxExpectedPaise: 5000000 }).valid, false);
  assert.equal(validateClaimAmount({ claimedPaise: 999999999999, maxExpectedPaise: 5000000 }).valid, false);
  passedSuites++;
  console.log('✓ Suite 5 passed: Manual claim UTR normalization, paise helpers, claim number & transition guards verified');

  // Suite 6: Static integration check (no duplicate inline upi://pay & fallback UX present)
  const guestGallerySrc = fs.readFileSync(
    path.resolve(__dirname, '../src/components/guest/guest-match-gallery-client.tsx'),
    'utf8'
  );
  assert.equal(
    guestGallerySrc.includes('upi://pay?'),
    false,
    'guest-match-gallery-client.tsx must reuse buildUpiPayUri instead of inline upi://pay? template'
  );
  assert.ok(
    guestGallerySrc.includes('buildUpiPayUri('),
    'guest-match-gallery-client.tsx must call buildUpiPayUri'
  );

  const paymentCardSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/components/finance/studio-payment-details-card.tsx'),
    'utf8'
  );
  assert.ok(paymentCardSrc.includes('Copy Amount'), 'StudioPaymentDetailsCard must expose Copy Amount button');
  assert.ok(
    paymentCardSrc.includes('includeAmount: false'),
    'StudioPaymentDetailsCard must expose manual-amount fallback (includeAmount: false)'
  );
  passedSuites++;
  console.log('✓ Suite 6 passed: Zero duplicate inline upi://pay builders & Copy Amount / fallback UX present');

  console.log(`\nALL ${passedSuites}/6 UPI DEEPLINK & MANUAL CLAIM SUITES PASSED.`);
}

runTests();
