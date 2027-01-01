import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canDeliverGuestAssetVariant,
  resolveEffectiveGuestDeliverySettings,
  validateGuestDeliveryOverrideInput,
} from '../src/lib/payments/guest-payment-utils';
import { canManagePaymentSettings } from '../src/lib/payments/payment-rbac';

function runTests() {
  let passedSuites = 0;

  // Suite 1: resolveEffectiveGuestDeliverySettings across defaults, overrides & fail-closed edge cases
  const inherited = resolveEffectiveGuestDeliverySettings({
    studioGateway: { guestDeliveryMode: 'PAID_UNLOCK', defaultPhotoPricePaise: 2000 },
    selectionOverride: { guestDeliveryModeOverride: null, guestPhotoPricePaiseOverride: null },
  });
  assert.equal(inherited.effectiveDeliveryMode, 'PAID_UNLOCK');
  assert.equal(inherited.effectivePhotoPricePaise, 2000);
  assert.equal(inherited.isModeOverridden, false);
  assert.equal(inherited.isPriceOverridden, false);
  assert.equal(inherited.canStartPaidCheckout, true);

  // Event A: FREE_ALL overriding studio PAID_UNLOCK
  const eventA = resolveEffectiveGuestDeliverySettings({
    studioGateway: { guestDeliveryMode: 'PAID_UNLOCK', defaultPhotoPricePaise: 5000 },
    selectionOverride: { guestDeliveryModeOverride: 'FREE_ALL', guestPhotoPricePaiseOverride: null },
  });
  assert.equal(eventA.effectiveDeliveryMode, 'FREE_ALL');
  assert.equal(eventA.isModeOverridden, true);
  assert.equal(eventA.canStartPaidCheckout, false);
  assert.equal(
    canDeliverGuestAssetVariant({
      guestDeliveryMode: eventA.effectiveDeliveryMode,
      isPaidAndEntitledForThisPhoto: false,
      variant: 'original',
    }),
    true
  );

  // Event B: PAID_UNLOCK + ₹50 (5000 paise) overriding studio FREE_ALL + ₹0
  const eventB = resolveEffectiveGuestDeliverySettings({
    studioGateway: { guestDeliveryMode: 'FREE_ALL', defaultPhotoPricePaise: 0 },
    selectionOverride: {
      guestDeliveryModeOverride: 'PAID_UNLOCK',
      guestPhotoPricePaiseOverride: 5000,
    },
  });
  assert.equal(eventB.effectiveDeliveryMode, 'PAID_UNLOCK');
  assert.equal(eventB.effectivePhotoPricePaise, 5000);
  assert.equal(eventB.isModeOverridden, true);
  assert.equal(eventB.isPriceOverridden, true);
  assert.equal(eventB.canStartPaidCheckout, true);
  assert.equal(
    canDeliverGuestAssetVariant({
      guestDeliveryMode: eventB.effectiveDeliveryMode,
      isPaidAndEntitledForThisPhoto: false,
      variant: 'original',
    }),
    false
  );

  // Event C: PAID_UNLOCK with null price override & ₹0 studio default -> fail-closed canStartPaidCheckout: false
  const eventC = resolveEffectiveGuestDeliverySettings({
    studioGateway: { guestDeliveryMode: 'FREE_ALL', defaultPhotoPricePaise: 0 },
    selectionOverride: {
      guestDeliveryModeOverride: 'PAID_UNLOCK',
      guestPhotoPricePaiseOverride: null,
    },
  });
  assert.equal(eventC.effectiveDeliveryMode, 'PAID_UNLOCK');
  assert.equal(eventC.effectivePhotoPricePaise, 0);
  assert.equal(eventC.canStartPaidCheckout, false);

  // Event D: FREE_WATERMARKED overriding PAID_UNLOCK
  const eventD = resolveEffectiveGuestDeliverySettings({
    studioGateway: { guestDeliveryMode: 'PAID_UNLOCK', defaultPhotoPricePaise: 3000 },
    selectionOverride: {
      guestDeliveryModeOverride: 'FREE_WATERMARKED',
      guestPhotoPricePaiseOverride: null,
    },
  });
  assert.equal(eventD.effectiveDeliveryMode, 'FREE_WATERMARKED');
  assert.equal(eventD.canStartPaidCheckout, false);
  assert.equal(
    canDeliverGuestAssetVariant({
      guestDeliveryMode: eventD.effectiveDeliveryMode,
      isPaidAndEntitledForThisPhoto: true,
      variant: 'preview',
    }),
    false
  );

  // Corrupt override string falls back cleanly to studio default
  const corrupt = resolveEffectiveGuestDeliverySettings({
    studioGateway: { guestDeliveryMode: 'FREE_WATERMARKED', defaultPhotoPricePaise: 1500 },
    selectionOverride: {
      guestDeliveryModeOverride: 'BOGUS_MODE',
      guestPhotoPricePaiseOverride: 50,
    },
  });
  assert.equal(corrupt.effectiveDeliveryMode, 'FREE_WATERMARKED');
  assert.equal(corrupt.overrideMode, null);
  assert.equal(corrupt.overridePricePaise, null);
  assert.equal(corrupt.effectivePhotoPricePaise, 1500);
  passedSuites++;
  console.log('✓ Suite 1 passed: resolveEffectiveGuestDeliverySettings handles Event A/B/C/D & corrupt overrides');

  // Suite 2: validateGuestDeliveryOverrideInput boundaries
  assert.deepEqual(
    validateGuestDeliveryOverrideInput({
      guestDeliveryModeOverride: null,
      guestPhotoPricePaiseOverride: null,
    }),
    { ok: true, guestDeliveryModeOverride: null, guestPhotoPricePaiseOverride: null }
  );
  assert.deepEqual(
    validateGuestDeliveryOverrideInput({
      guestDeliveryModeOverride: 'PAID_UNLOCK',
      guestPhotoPricePaiseOverride: 100,
    }),
    { ok: true, guestDeliveryModeOverride: 'PAID_UNLOCK', guestPhotoPricePaiseOverride: 100 }
  );
  assert.deepEqual(
    validateGuestDeliveryOverrideInput({
      guestDeliveryModeOverride: 'FREE_ALL',
      guestPhotoPricePaiseOverride: 10_000_000,
    }),
    { ok: true, guestDeliveryModeOverride: 'FREE_ALL', guestPhotoPricePaiseOverride: 10_000_000 }
  );
  for (const invalid of [
    { guestDeliveryModeOverride: 'INVALID_MODE', guestPhotoPricePaiseOverride: null },
    { guestDeliveryModeOverride: 'PAID_UNLOCK', guestPhotoPricePaiseOverride: 0 },
    { guestDeliveryModeOverride: 'PAID_UNLOCK', guestPhotoPricePaiseOverride: 50 },
    { guestDeliveryModeOverride: 'PAID_UNLOCK', guestPhotoPricePaiseOverride: -100 },
    { guestDeliveryModeOverride: 'PAID_UNLOCK', guestPhotoPricePaiseOverride: 250.5 },
    { guestDeliveryModeOverride: 'PAID_UNLOCK', guestPhotoPricePaiseOverride: Number.NaN },
    { guestDeliveryModeOverride: 'PAID_UNLOCK', guestPhotoPricePaiseOverride: 10_000_001 },
  ]) {
    assert.equal(
      validateGuestDeliveryOverrideInput(invalid).ok,
      false,
      `Expected rejection for ${JSON.stringify(invalid)}`
    );
  }
  passedSuites++;
  console.log('✓ Suite 2 passed: validateGuestDeliveryOverrideInput enforces mode enum & integer paise bounds');

  // Suite 3: Strict RBAC guard for modifying overrides
  for (const deniedRole of ['MARKETING_MANAGER', 'EDITOR', 'DESIGNER', 'FREELANCER', 'STAFF']) {
    assert.equal(
      canManagePaymentSettings({
        sessionRole: deniedRole,
        dbUserRole: deniedRole,
        isActiveUser: true,
        sessionTenantId: 't1',
        userTenantId: 't1',
      }),
      false,
      `Role ${deniedRole} must be denied`
    );
  }
  assert.equal(
    canManagePaymentSettings({
      sessionRole: 'OWNER',
      dbUserRole: 'OWNER',
      isActiveUser: false,
      sessionTenantId: 't1',
      userTenantId: 't1',
    }),
    false,
    'Inactive user must be denied'
  );
  assert.equal(
    canManagePaymentSettings({
      sessionRole: 'ADMIN',
      dbUserRole: 'ADMIN',
      isActiveUser: true,
      sessionTenantId: 't1',
      userTenantId: 't2',
    }),
    false,
    'Cross-tenant caller must be denied'
  );
  for (const mod of ['settings', 'payments', 'finance']) {
    assert.equal(
      canManagePaymentSettings({
        sessionRole: 'STAFF',
        dbUserRole: 'STAFF',
        permissionModules: [mod],
        isActiveUser: true,
        sessionTenantId: 't1',
        userTenantId: 't1',
      }),
      true,
      `Module "${mod}" should grant access`
    );
  }
  passedSuites++;
  console.log('✓ Suite 3 passed: canManagePaymentSettings enforces strict role, active & tenant checks');

  // Suite 4: Static wiring & Drive public-sharing isolation guard
  const wiredFiles = [
    '../src/services/ai/face-search-media.service.ts',
    '../src/app/api/guest/payments/razorpay/order/route.ts',
    '../src/app/api/guest/payments/manual-upi/route.ts',
    '../src/app/api/guest/matches/download/route.ts',
  ];
  for (const rel of wiredFiles) {
    const src = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
    assert.ok(
      src.includes('resolveEffectiveGuestDeliverySettings'),
      `${rel} must call resolveEffectiveGuestDeliverySettings`
    );
  }

  const isolationCheckFiles = [
    ...wiredFiles,
    '../src/actions/face-search.actions.ts',
    '../src/lib/payments/guest-payment-utils.ts',
  ];
  for (const rel of isolationCheckFiles) {
    const src = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
    for (const forbidden of [
      'setDriveFolderAnyoneAccess',
      'makeFilePublic',
      'makeFolderPublic',
      'driveOriginalsShared',
      'drivePreviewShared',
    ]) {
      assert.equal(
        src.includes(forbidden),
        false,
        `${rel} must NOT reference Drive sharing helper "${forbidden}"`
      );
    }
  }
  passedSuites++;
  console.log('✓ Suite 4 passed: Static wiring & zero Drive public-sharing guards verified');

  console.log(`\nALL ${passedSuites}/4 PER-EVENT GUEST PRICING SUITES PASSED.`);
}

runTests();
