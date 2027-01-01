import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CLIENT_PAYMENT_DOMAIN,
  canTransitionClientOrderStatus,
  computeServerAllowedClientPayPaise,
  generateClientOrderNumber,
  isClientPaymentWebhookEvent,
  resolveClientRazorpayModeFlags,
} from '../src/lib/payments/client-online-payment-utils';

function runTests() {
  let passedSuites = 0;

  // Suite 1: computeServerAllowedClientPayPaise clamping & defaults
  const qDefault = computeServerAllowedClientPayPaise({
    sourceType: 'QUOTATION',
    advanceRequiredPaise: 2000000,
    totalAmountPaise: 13000000,
  });
  assert.deepEqual(qDefault, { ok: true, amountPaise: 2000000 });

  const qClampedToBalance = computeServerAllowedClientPayPaise({
    sourceType: 'QUOTATION',
    advanceRequiredPaise: 5000000,
    balanceDuePaise: 3000000,
    totalAmountPaise: 10000000,
  });
  assert.deepEqual(qClampedToBalance, { ok: true, amountPaise: 3000000 });

  const portalDefault = computeServerAllowedClientPayPaise({
    sourceType: 'PORTAL',
    balanceDuePaise: 4500000,
    totalAmountPaise: 10000000,
  });
  assert.deepEqual(portalDefault, { ok: true, amountPaise: 4500000 });

  assert.equal(
    computeServerAllowedClientPayPaise({
      sourceType: 'PORTAL',
      requestedPaise: 5000000,
      balanceDuePaise: 4500000,
    }).ok,
    false,
    'Must reject requestedPaise > balanceDuePaise'
  );
  assert.equal(
    computeServerAllowedClientPayPaise({
      sourceType: 'QUOTATION',
      requestedPaise: 0,
      advanceRequiredPaise: 2000000,
    }).ok,
    false,
    'Must reject requestedPaise <= 0'
  );
  assert.equal(
    computeServerAllowedClientPayPaise({
      sourceType: 'PORTAL',
      balanceDuePaise: 0,
    }).ok,
    false,
    'Must reject already settled balanceDuePaise <= 0'
  );
  passedSuites++;
  console.log('✓ Suite 1 passed: computeServerAllowedClientPayPaise enforces > 0, clamps to balanceDue, and defaults cleanly');

  // Suite 2: canTransitionClientOrderStatus strict state machine
  assert.equal(canTransitionClientOrderStatus('PENDING', 'PAID'), true);
  assert.equal(canTransitionClientOrderStatus('PENDING', 'FAILED'), true);
  assert.equal(canTransitionClientOrderStatus('FAILED', 'PAID'), true);
  assert.equal(canTransitionClientOrderStatus('PAID', 'REFUNDED'), true);
  assert.equal(canTransitionClientOrderStatus('PAID', 'PAID'), false, 'Blocks PAID -> PAID double settlement');
  assert.equal(canTransitionClientOrderStatus('REFUNDED', 'PAID'), false, 'Blocks REFUNDED -> PAID resurrection');
  assert.equal(canTransitionClientOrderStatus('PAID', 'PENDING'), false);
  passedSuites++;
  console.log('✓ Suite 2 passed: canTransitionClientOrderStatus enforces strict settlement & refund transitions');

  // Suite 3: resolveClientRazorpayModeFlags requires both flags + key + secret
  assert.equal(
    resolveClientRazorpayModeFlags({
      razorpayEnabled: true,
      clientPaymentsRazorpayEnabled: true,
      razorpayKeyId: 'rzp_test_123456',
      hasKeySecret: true,
      razorpayMode: 'TEST',
      clientPaymentsFeeNote: '  UPI & Cards supported  ',
    }).canShowOnlineCheckout,
    true
  );
  assert.equal(
    resolveClientRazorpayModeFlags({
      razorpayEnabled: true,
      clientPaymentsRazorpayEnabled: false,
      razorpayKeyId: 'rzp_test_123456',
      hasKeySecret: true,
    }).canShowOnlineCheckout,
    false,
    'Must stay OFF if clientPaymentsRazorpayEnabled is false'
  );
  assert.equal(
    resolveClientRazorpayModeFlags({
      razorpayEnabled: false,
      clientPaymentsRazorpayEnabled: true,
      razorpayKeyId: 'rzp_live_123456',
      hasKeySecret: true,
    }).canShowOnlineCheckout,
    false,
    'Must stay OFF if razorpayEnabled is false'
  );
  assert.equal(
    resolveClientRazorpayModeFlags({
      razorpayEnabled: true,
      clientPaymentsRazorpayEnabled: true,
      razorpayKeyId: 'rzp_live_123456',
      hasKeySecret: false,
    }).canShowOnlineCheckout,
    false,
    'Must stay OFF when keySecret missing'
  );
  passedSuites++;
  console.log('✓ Suite 3 passed: resolveClientRazorpayModeFlags gates strictly on dual toggle + key + secret');

  // Suite 4: Webhook domain isolation & order number format
  assert.equal(isClientPaymentWebhookEvent({ paymentDomain: CLIENT_PAYMENT_DOMAIN }), true);
  assert.equal(isClientPaymentWebhookEvent({ scopeType: 'GUEST_MATCHED_ITEMS' }), false);
  assert.equal(isClientPaymentWebhookEvent(null), false);

  const orderNo = generateClientOrderNumber(new Date('2027-01-01T10:00:00Z'), 'xy98zt');
  assert.equal(orderNo, 'CPO-20270101-XY98ZT');
  assert.match(generateClientOrderNumber(), /^CPO-\d{8}-[A-Z0-9]{6}$/);
  passedSuites++;
  console.log('✓ Suite 4 passed: isClientPaymentWebhookEvent & CPO-YYYYMMDD-XXXXXX order number format verified');

  // Suite 5: Static isolation guard (zero GuestPhotoOrder Drive coupling, zero SaaS Razorpay env usage)
  const filesToCheck = [
    '../src/lib/payments/client-online-payment-utils.ts',
    '../src/services/finance/client-payment-settlement.service.ts',
    '../src/app/api/client/payments/razorpay/order/route.ts',
    '../src/app/api/client/payments/razorpay/verify/route.ts',
  ];

  for (const relPath of filesToCheck) {
    const src = fs.readFileSync(path.resolve(__dirname, relPath), 'utf8');
    for (const forbidden of [
      'guestPhotoOrder',
      'GuestPhotoOrder',
      'setDriveFolderAnyoneAccess',
      'makeFilePublic',
      'RAZORPAY_KEY_SECRET',
      'RAZORPAY_WEBHOOK_SECRET',
      '/api/billing/razorpay',
    ]) {
      assert.equal(
        src.includes(forbidden),
        false,
        `${relPath} must NOT contain "${forbidden}"`
      );
    }
  }
  passedSuites++;
  console.log('✓ Suite 5 passed: Static isolation guard verified zero GuestPhotoOrder Drive or SaaS Razorpay coupling');

  console.log(`\nALL ${passedSuites}/5 PHASE 2 CLIENT RAZORPAY BYOP SUITES PASSED.`);
}

runTests();
