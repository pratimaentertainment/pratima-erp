import assert from 'node:assert/strict';
import { canManageStorageSettings } from '../src/lib/storage/storage-rbac';
import {
  buildStreamGatewayDownloadUrl,
  isDriveStreamGatewayConfigured,
  isValidGatewaySecret,
  normalizeStreamGatewayUrl,
  signGatewayManifestRequest,
  signStreamTicket,
  verifyGatewayManifestRequest,
  verifyStreamTicket,
} from '../src/lib/storage/stream-ticket';

function runStage3BTests() {
  console.log('Running Stage 3B stream gateway & storage RBAC tests...');

  // 1. Storage RBAC: Allowed owner/admin roles & storage modules
  for (const role of ['TENANT_OWNER', 'TENANT_ADMIN', 'STUDIO_OWNER', 'OWNER', 'ADMIN']) {
    assert.equal(
      canManageStorageSettings({
        sessionRole: role,
        dbUserRole: role,
        isActiveUser: true,
        sessionTenantId: 'tenant-1',
        userTenantId: 'tenant-1',
      }),
      true,
      `${role} should manage storage settings`
    );
  }

  assert.equal(
    canManageStorageSettings({
      sessionRole: 'STAFF',
      dbUserRole: 'STAFF',
      isSystemRole: true,
      isActiveUser: true,
      sessionTenantId: 'tenant-1',
      userTenantId: 'tenant-1',
    }),
    true,
    'System role should manage storage settings'
  );

  for (const mod of ['settings', 'storage', 'integrations', 'byos']) {
    assert.equal(
      canManageStorageSettings({
        sessionRole: 'STAFF',
        dbUserRole: 'STAFF',
        permissionModules: [mod],
        isActiveUser: true,
        sessionTenantId: 'tenant-1',
        userTenantId: 'tenant-1',
      }),
      true,
      `Module ${mod} should manage storage settings`
    );
  }

  // 2. Storage RBAC: Denied marketing/leads/editor/freelancer/inactive/cross-tenant
  for (const role of ['MARKETING_MANAGER', 'MANAGER', 'BRANCH_MANAGER', 'EDITOR', 'DESIGNER', 'FREELANCER']) {
    assert.equal(
      canManageStorageSettings({
        sessionRole: role,
        dbUserRole: role,
        isActiveUser: true,
        sessionTenantId: 'tenant-1',
        userTenantId: 'tenant-1',
      }),
      false,
      `${role} MUST be blocked from BYOS storage management`
    );
  }

  for (const mod of ['marketing', 'leads', 'inquiries', 'guest_leads']) {
    assert.equal(
      canManageStorageSettings({
        sessionRole: 'STAFF',
        dbUserRole: 'STAFF',
        permissionModules: [mod],
        isActiveUser: true,
        sessionTenantId: 'tenant-1',
        userTenantId: 'tenant-1',
      }),
      false,
      `Marketing/CRM module ${mod} MUST NOT grant BYOS storage access`
    );
  }

  assert.equal(
    canManageStorageSettings({
      sessionRole: 'TENANT_OWNER',
      dbUserRole: 'TENANT_OWNER',
      isActiveUser: false,
      sessionTenantId: 'tenant-1',
      userTenantId: 'tenant-1',
    }),
    false,
    'Inactive user must be blocked'
  );

  assert.equal(
    canManageStorageSettings({
      sessionRole: 'TENANT_OWNER',
      dbUserRole: 'TENANT_OWNER',
      isActiveUser: true,
      sessionTenantId: 'tenant-1',
      userTenantId: 'tenant-2',
    }),
    false,
    'Cross-tenant owner must be blocked'
  );

  assert.equal(
    canManageStorageSettings({
      sessionRole: 'SUPER_ADMIN',
      dbUserRole: 'SUPER_ADMIN',
      isActiveUser: true,
      sessionTenantId: 'tenant-1',
      userTenantId: 'tenant-2',
    }),
    true,
    'SUPER_ADMIN should bypass tenant equality guard'
  );

  // 3. Gateway config helpers
  const strongSecret = '0123456789abcdef0123456789abcdef';
  assert.equal(isValidGatewaySecret('too-short'), false);
  assert.equal(isValidGatewaySecret(strongSecret), true);
  assert.equal(normalizeStreamGatewayUrl('https://stream.pratima.app/'), 'https://stream.pratima.app');
  assert.equal(normalizeStreamGatewayUrl('http://localhost:8080/'), 'http://localhost:8080');
  assert.equal(normalizeStreamGatewayUrl('http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.equal(normalizeStreamGatewayUrl('http://public-domain.com'), null, 'Non-local HTTP must be rejected');

  assert.equal(
    isDriveStreamGatewayConfigured({
      STREAM_GATEWAY_URL: 'https://stream.pratima.app',
      STREAM_GATEWAY_SECRET: strongSecret,
    }),
    true
  );
  assert.equal(
    isDriveStreamGatewayConfigured({
      STREAM_GATEWAY_URL: 'https://stream.pratima.app',
      STREAM_GATEWAY_SECRET: 'short',
    }),
    false
  );
  assert.equal(isDriveStreamGatewayConfigured({}), false);

  // 4. Ticket sign & verify (single + zip + tamper + expiry)
  const fixedNowMs = 1_700_000_000_000;
  const singleTicket = signStreamTicket(
    {
      selectionId: 'sel-123',
      tenantId: 'ten-456',
      mode: 'single',
      itemId: 'item-789',
      ttlSeconds: 600,
      nowMs: fixedNowMs,
    },
    strongSecret
  );
  const singleVerified = verifyStreamTicket(singleTicket, strongSecret, fixedNowMs + 300_000);
  assert.equal(singleVerified.valid, true);
  if (singleVerified.valid) {
    assert.equal(singleVerified.payload.mode, 'single');
    assert.equal(singleVerified.payload.itemId, 'item-789');
  }

  const zipTicket = signStreamTicket(
    {
      selectionId: 'sel-123',
      tenantId: 'ten-456',
      mode: 'zip',
      part: 2,
      batchSize: 50,
      ttlSeconds: 600,
      nowMs: fixedNowMs,
    },
    strongSecret
  );
  const zipVerified = verifyStreamTicket(zipTicket, strongSecret, fixedNowMs + 599_000);
  assert.equal(zipVerified.valid, true);
  if (zipVerified.valid) {
    assert.equal(zipVerified.payload.mode, 'zip');
    assert.equal(zipVerified.payload.part, 2);
    assert.equal(zipVerified.payload.batchSize, 50);
  }

  const tampered = verifyStreamTicket(`${zipTicket.split('.')[0]}.badSig`, strongSecret, fixedNowMs);
  assert.equal(tampered.valid, false);

  const expired = verifyStreamTicket(zipTicket, strongSecret, fixedNowMs + 601_000);
  assert.equal(expired.valid, false);

  assert.throws(() =>
    signStreamTicket(
      {
        selectionId: 'sel-123',
        tenantId: 'ten-456',
        mode: 'single',
      },
      strongSecret
    )
  );

  // 5. Gateway manifest HMAC request signing & skew checks
  const tsSec = Math.floor(fixedNowMs / 1000);
  const body = JSON.stringify({ ticket: zipTicket });
  const sig = signGatewayManifestRequest(body, tsSec, strongSecret);
  assert.equal(verifyGatewayManifestRequest(body, String(tsSec), sig, strongSecret, fixedNowMs, 120), true);
  assert.equal(
    verifyGatewayManifestRequest(`${body} `, String(tsSec), sig, strongSecret, fixedNowMs, 120),
    false,
    'Body tampering must fail HMAC check'
  );
  assert.equal(
    verifyGatewayManifestRequest(body, String(tsSec), sig, strongSecret, fixedNowMs + 121_000, 120),
    false,
    'Skew > 120s must be rejected'
  );

  // 6. Download URL construction
  const fileUrl = buildStreamGatewayDownloadUrl({
    gatewayBaseUrl: 'https://stream.pratima.app/',
    mode: 'single',
    ticket: singleTicket,
  });
  assert.ok(fileUrl.startsWith('https://stream.pratima.app/v1/file?ticket='));

  const zipUrl = buildStreamGatewayDownloadUrl({
    gatewayBaseUrl: 'http://localhost:8080/',
    mode: 'zip',
    ticket: zipTicket,
  });
  assert.ok(zipUrl.startsWith('http://localhost:8080/v1/zip?ticket='));

  console.log('ALL STAGE 3B STREAM GATEWAY & RBAC TESTS PASSED!');
}

runStage3BTests();
