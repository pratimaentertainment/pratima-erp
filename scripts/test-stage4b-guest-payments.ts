import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { canManagePaymentSettings } from '../src/lib/payments/payment-rbac';
import {
  GUEST_ORDER_SCOPE,
  buildTenantRazorpayWebhookUrl,
  canDeliverGuestAssetVariant,
  canTransitionGuestOrderStatus,
  computeGuestOrderTotalPaise,
  generateGuestDownloadToken,
  generateGuestOrderNumber,
  hashDownloadToken,
  isValidRazorpayKeyIdForMode,
  normalizeUtrNumber,
  resolveAuthorizedGuestPhotoIds,
  sanitizeUniqueItemRefs,
  timingSafeTokenHashEquals,
  verifyTenantRazorpayPaymentSignature,
  verifyTenantRazorpayWebhookSignature,
} from '../src/lib/payments/guest-payment-utils';

const ROOT = process.cwd();

async function runTests() {
  // 1. Strict RBAC Matrix (canManagePaymentSettings)
  assert.equal(canManagePaymentSettings({ sessionRole: 'TENANT_OWNER', isActiveUser: true }), true);
  assert.equal(canManagePaymentSettings({ sessionRole: 'STUDIO_OWNER', isActiveUser: true }), true);
  assert.equal(canManagePaymentSettings({ dbUserRole: 'ADMIN', isActiveUser: true }), true);
  assert.equal(canManagePaymentSettings({ sessionRole: 'SUPER_ADMIN', isActiveUser: true }), true);
  assert.equal(
    canManagePaymentSettings({ sessionRole: 'STAFF', permissionModules: ['Finance'], isActiveUser: true }),
    true
  );
  assert.equal(
    canManagePaymentSettings({ sessionRole: 'STAFF', permissionModules: ['Payments'], isActiveUser: true }),
    true
  );
  // Forbidden roles / modules / inactive / cross-tenant
  assert.equal(
    canManagePaymentSettings({ sessionRole: 'MARKETING_MANAGER', permissionModules: ['Marketing', 'CRM'], isActiveUser: true }),
    false
  );
  assert.equal(canManagePaymentSettings({ sessionRole: 'EDITOR', isActiveUser: true }), false);
  assert.equal(canManagePaymentSettings({ sessionRole: 'DESIGNER', isActiveUser: true }), false);
  assert.equal(canManagePaymentSettings({ sessionRole: 'FREELANCER', isActiveUser: true }), false);
  assert.equal(canManagePaymentSettings({ sessionRole: 'STAFF', isActiveUser: true }), false);
  assert.equal(
    canManagePaymentSettings({ sessionRole: 'TENANT_OWNER', isActiveUser: false }),
    false
  );
  assert.equal(
    canManagePaymentSettings({
      sessionRole: 'TENANT_OWNER',
      isActiveUser: true,
      sessionTenantId: 'tenant-1',
      userTenantId: 'tenant-2',
    }),
    false
  );
  console.log('✓ Suite 1 passed: Payment RBAC allows owners/admins/finance & blocks marketing/editor/freelancer/inactive/cross-tenant');

  // 2. Integer-Paise Pricing, Key ID & UTR Validation
  assert.equal(computeGuestOrderTotalPaise(3, 9900), 29700);
  assert.equal(computeGuestOrderTotalPaise(1, 100), 100);
  assert.throws(() => computeGuestOrderTotalPaise(0, 9900));
  assert.throws(() => computeGuestOrderTotalPaise(501, 9900));
  assert.throws(() => computeGuestOrderTotalPaise(2, 99));
  assert.throws(() => computeGuestOrderTotalPaise(1.5 as any, 9900));

  assert.equal(isValidRazorpayKeyIdForMode('rzp_test_ABC123xyz', 'TEST'), true);
  assert.equal(isValidRazorpayKeyIdForMode('rzp_live_ABC123xyz', 'TEST'), false);
  assert.equal(isValidRazorpayKeyIdForMode('rzp_live_ABC123xyz', 'LIVE'), true);
  assert.equal(isValidRazorpayKeyIdForMode('rzp_test_ABC123xyz', 'LIVE'), false);

  assert.equal(normalizeUtrNumber('utr 4123 4567 89ab'), 'UTR4123456789AB');
  assert.equal(normalizeUtrNumber('UTR-4123-4567'), null);
  assert.equal(normalizeUtrNumber('short1'), null);
  assert.equal(normalizeUtrNumber('BAD!CHAR#1234'), null);

  assert.deepEqual(sanitizeUniqueItemRefs([' p1 ', 'p2', 'p1']), ['p1', 'p2']);
  assert.throws(() => sanitizeUniqueItemRefs([]));
  assert.throws(() => sanitizeUniqueItemRefs(['../secret']));
  assert.throws(() => sanitizeUniqueItemRefs(['has space']));
  console.log('✓ Suite 2 passed: Integer-paise totals, mode-locked Key ID, UTR normalization & photo ref sanitization verified');

  // 3. Tenant Razorpay Payment & Webhook Signatures + CSPRNG Download Tokens
  const tenantSecret = 'tenant_secret_test_only_12345';
  const orderId = 'order_Test12345';
  const paymentId = 'pay_Test67890';
  const expectedSig = crypto
    .createHmac('sha256', tenantSecret)
    .update(`${orderId}|${paymentId}`, 'utf8')
    .digest('hex');

  assert.equal(
    verifyTenantRazorpayPaymentSignature({
      orderId,
      paymentId,
      signature: expectedSig,
      keySecret: tenantSecret,
    }),
    true
  );
  assert.equal(
    verifyTenantRazorpayPaymentSignature({
      orderId,
      paymentId: 'pay_TAMPERED',
      signature: expectedSig,
      keySecret: tenantSecret,
    }),
    false
  );

  const webhookSecret = 'whsec_tenant_only_98765';
  const rawPayload = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId } } } });
  const webhookSig = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawPayload, 'utf8')
    .digest('hex');
  assert.equal(
    verifyTenantRazorpayWebhookSignature({
      rawBody: rawPayload,
      signatureHeader: webhookSig,
      webhookSecret,
    }),
    true
  );
  assert.equal(
    verifyTenantRazorpayWebhookSignature({
      rawBody: `${rawPayload} `,
      signatureHeader: webhookSig,
      webhookSecret,
    }),
    false
  );

  const rawToken = generateGuestDownloadToken();
  const tokenHash = hashDownloadToken(rawToken);
  assert.equal(rawToken.length >= 40, true);
  assert.equal(timingSafeTokenHashEquals(rawToken, tokenHash), true);
  assert.equal(timingSafeTokenHashEquals(`${rawToken}x`, tokenHash), false);
  assert.ok(generateGuestOrderNumber(new Date('2026-12-31T00:00:00Z'), 'AB12CD').startsWith('GPO-20261231-'));
  assert.equal(
    buildTenantRazorpayWebhookUrl('https://pratima-erp.vercel.app/', 't-123'),
    'https://pratima-erp.vercel.app/api/webhooks/razorpay-tenant/t-123'
  );
  console.log('✓ Suite 3 passed: Tenant HMAC signatures, webhook URL builder & CSPRNG download tokens verified');

  // 4. Order Status State Machine
  assert.equal(canTransitionGuestOrderStatus('PENDING', 'PAID'), true);
  assert.equal(canTransitionGuestOrderStatus('AWAITING_VERIFICATION', 'PAID'), true);
  assert.equal(canTransitionGuestOrderStatus('AWAITING_VERIFICATION', 'REJECTED'), true);
  assert.equal(canTransitionGuestOrderStatus('PAID', 'PENDING'), false);
  assert.equal(canTransitionGuestOrderStatus('REJECTED', 'PAID'), false);
  assert.equal(canTransitionGuestOrderStatus('EXPIRED', 'PAID'), false);
  console.log('✓ Suite 4 passed: GuestPhotoOrder transition state machine enforced');

  // 5. CRITICAL REGRESSION: Strict Per-Guest, Per-Photo Entitlement Isolation (Zero Group/Other-Guest Leaks)
  const futureExpiry = new Date(Date.now() + 86_400_000);
  const pastExpiry = new Date(Date.now() - 1_000);

  // Guest A paid ONLY for [p1, p2]
  const exactGrant = resolveAuthorizedGuestPhotoIds({
    orderTenantId: 'tenant-A',
    requestTenantId: 'tenant-A',
    orderGuestLeadId: 'guest-A',
    requestGuestLeadId: 'guest-A',
    orderStatus: 'PAID',
    scopeType: GUEST_ORDER_SCOPE,
    accessExpiresAt: futureExpiry,
    downloadCount: 0,
    maxDownloads: 5,
    orderItemRefs: ['p1', 'p2'],
    requestedPhotoIds: ['p1', 'p2'],
    verifiedMatchedPhotoIds: ['p1', 'p2', 'p4'],
  });
  assert.equal(exactGrant.allowed, true);
  assert.deepEqual(exactGrant.photoIds, ['p1', 'p2']);
  assert.deepEqual(exactGrant.deniedPhotoIds, []);

  // Guest A requests [p1, p3] where p3 is another guest's / group photo NOT in orderItemRefs
  const partialGrant = resolveAuthorizedGuestPhotoIds({
    orderTenantId: 'tenant-A',
    requestTenantId: 'tenant-A',
    orderGuestLeadId: 'guest-A',
    requestGuestLeadId: 'guest-A',
    orderStatus: 'PAID',
    scopeType: GUEST_ORDER_SCOPE,
    accessExpiresAt: futureExpiry,
    downloadCount: 1,
    maxDownloads: 5,
    orderItemRefs: ['p1', 'p2'],
    requestedPhotoIds: ['p1', 'p3'],
  });
  assert.equal(partialGrant.allowed, true);
  assert.deepEqual(partialGrant.photoIds, ['p1']);
  assert.deepEqual(partialGrant.deniedPhotoIds, ['p3']);

  // Guest B trying to redeem Guest A's order must FAIL CLOSED
  const crossGuestAttempt = resolveAuthorizedGuestPhotoIds({
    orderTenantId: 'tenant-A',
    requestTenantId: 'tenant-A',
    orderGuestLeadId: 'guest-A',
    requestGuestLeadId: 'guest-B',
    orderStatus: 'PAID',
    scopeType: GUEST_ORDER_SCOPE,
    accessExpiresAt: futureExpiry,
    downloadCount: 0,
    maxDownloads: 5,
    orderItemRefs: ['p1', 'p2'],
    requestedPhotoIds: ['p1'],
  });
  assert.equal(crossGuestAttempt.allowed, false);
  assert.deepEqual(crossGuestAttempt.photoIds, []);

  // Cross-tenant attempt must FAIL CLOSED
  const crossTenantAttempt = resolveAuthorizedGuestPhotoIds({
    orderTenantId: 'tenant-A',
    requestTenantId: 'tenant-OTHER',
    orderGuestLeadId: 'guest-A',
    requestGuestLeadId: 'guest-A',
    orderStatus: 'PAID',
    scopeType: GUEST_ORDER_SCOPE,
    accessExpiresAt: futureExpiry,
    downloadCount: 0,
    maxDownloads: 5,
    orderItemRefs: ['p1'],
    requestedPhotoIds: ['p1'],
  });
  assert.equal(crossTenantAttempt.allowed, false);

  // Unpaid, Expired, Quota-Exhausted, Wrong Scope must FAIL CLOSED
  for (const badCase of [
    { orderStatus: 'AWAITING_VERIFICATION' },
    { orderStatus: 'PENDING' },
    { orderStatus: 'REJECTED' },
    { accessExpiresAt: pastExpiry },
    { downloadCount: 5, maxDownloads: 5 },
    { scopeType: 'FULL_GALLERY' },
    { orderItemRefs: ['p1'], verifiedMatchedPhotoIds: ['p2'] },
  ]) {
    const res = resolveAuthorizedGuestPhotoIds({
      orderTenantId: 'tenant-A',
      requestTenantId: 'tenant-A',
      orderGuestLeadId: 'guest-A',
      requestGuestLeadId: 'guest-A',
      orderStatus: 'PAID',
      scopeType: GUEST_ORDER_SCOPE,
      accessExpiresAt: futureExpiry,
      downloadCount: 0,
      maxDownloads: 5,
      orderItemRefs: ['p1', 'p2'],
      requestedPhotoIds: ['p1'],
      ...badCase,
    });
    assert.equal(res.allowed, false, `Expected failure for case: ${JSON.stringify(badCase)}`);
    assert.deepEqual(res.photoIds, []);
  }
  console.log('✓ Suite 5 passed: Per-guest, per-photo isolation strictly blocks cross-guest, cross-tenant, group-photo, expired & unpaid access');

  // 6. Asset Variant Gating
  assert.equal(
    canDeliverGuestAssetVariant({ guestDeliveryMode: 'PAID_UNLOCK', isPaidAndEntitledForThisPhoto: false, variant: 'watermarked' }),
    true
  );
  assert.equal(
    canDeliverGuestAssetVariant({ guestDeliveryMode: 'PAID_UNLOCK', isPaidAndEntitledForThisPhoto: false, variant: 'preview' }),
    false
  );
  assert.equal(
    canDeliverGuestAssetVariant({ guestDeliveryMode: 'PAID_UNLOCK', isPaidAndEntitledForThisPhoto: false, variant: 'original' }),
    false
  );
  assert.equal(
    canDeliverGuestAssetVariant({ guestDeliveryMode: 'PAID_UNLOCK', isPaidAndEntitledForThisPhoto: true, variant: 'original' }),
    true
  );
  assert.equal(
    canDeliverGuestAssetVariant({ guestDeliveryMode: 'FREE_WATERMARKED', isPaidAndEntitledForThisPhoto: true, variant: 'preview' }),
    false
  );
  assert.equal(
    canDeliverGuestAssetVariant({ guestDeliveryMode: 'FREE_ALL', isPaidAndEntitledForThisPhoto: false, variant: 'original' }),
    true
  );
  console.log('✓ Suite 6 passed: Asset variant gating (watermarked vs preview/original) verified');

  // 7. Static Isolation Guards (Zero Drive public sharing, Zero SaaS billing coupling, Proxy bypasses)
  const isolatedFiles = [
    'src/actions/guest-payment.actions.ts',
    'src/services/payments/tenant-razorpay.service.ts',
    'src/lib/payments/guest-payment-utils.ts',
    'src/app/api/guest/payments/razorpay/order/route.ts',
    'src/app/api/guest/payments/razorpay/verify/route.ts',
    'src/app/api/guest/payments/manual-upi/route.ts',
    'src/app/api/webhooks/razorpay-tenant/[tenantId]/route.ts',
  ];

  const forbiddenTokens = [
    'setDriveFolderAnyoneAccess',
    'makeFilePublic',
    'makeFolderPublic',
    'driveOriginalsShared',
    'drivePreviewShared',
    'clientSelection.update',
    'clientSelection.updateMany',
    'clientSelection.create',
    'clientSelection.delete',
    'clientSelection.upsert',
  ];

  for (const rel of isolatedFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const token of forbiddenTokens) {
      assert.equal(
        content.includes(token),
        false,
        `Forbidden coupling/Drive sharing token "${token}" found in ${rel}`
      );
    }
    assert.equal(
      /process\.env\.RAZORPAY_/.test(content),
      false,
      `Platform SaaS billing env var reference found in tenant payment file ${rel}`
    );
  }

  const proxySrc = fs.readFileSync(path.join(ROOT, 'src/proxy.ts'), 'utf8');
  assert.ok(proxySrc.includes('/api/guest/payments/'), 'proxy.ts must bypass /api/guest/payments/');
  assert.ok(
    proxySrc.includes('/api/webhooks/razorpay-tenant/'),
    'proxy.ts must bypass /api/webhooks/razorpay-tenant/'
  );
  console.log('✓ Suite 7 passed: Static isolation guards verified zero Drive sharing, zero SaaS Razorpay coupling & proxy bypasses');

  console.log('\nALL 7/7 STAGE 4B GUEST PAYMENT SUITES PASSED.');
}

runTests().catch((err) => {
  console.error('❌ Stage 4B Guest Payment tests failed:', err);
  process.exit(1);
});
