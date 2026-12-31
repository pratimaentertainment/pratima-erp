import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_REKOGNITION_IMAGE_BYTES,
  buildAwsSigV4Headers,
  buildFaceCollectionId,
  canAttemptGuestFaceSearch,
  dedupeBestFaceMatches,
  detectSupportedFaceImageFormat,
  extractSafeEventQuerySelectionId,
  generateGuestMatchToken,
  hashMatchToken,
  inspectFaceImageBuffer,
  intersectMatchedPhotoIdsForGuest,
  timingSafeMatchTokenEquals,
} from '../src/lib/ai/face-search-utils';
import {
  UnconfiguredFaceSearchProvider,
  getFaceSearchProvider,
} from '../src/lib/ai/face-search-provider';
import { canDeliverGuestAssetVariant } from '../src/lib/payments/guest-payment-utils';

const ROOT = process.cwd();

async function runTests() {
  // 1. Collection ID sanitization & isolation
  const colA = buildFaceCollectionId({
    envPrefix: 'prod/env',
    tenantId: '11111111-1111-4111-8111-111111111111',
    selectionId: '22222222-2222-4222-8222-222222222222',
  });
  const colB = buildFaceCollectionId({
    envPrefix: 'prod/env',
    tenantId: '11111111-1111-4111-8111-111111111111',
    selectionId: '33333333-3333-4333-8333-333333333333',
  });
  assert.notEqual(colA, colB);
  assert.ok(colA.length <= 255);
  assert.match(colA, /^[a-zA-Z0-9_.\-]+$/);
  assert.equal(
    extractSafeEventQuerySelectionId('22222222-2222-4222-8222-222222222222'),
    '22222222-2222-4222-8222-222222222222'
  );
  assert.equal(extractSafeEventQuerySelectionId('../bad'), null);
  console.log('✓ Suite 1 passed: buildFaceCollectionId & selection query UUID validation verified');

  // 2. Magic-byte format & size ceiling detection
  const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const webpBuf = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1');
  const gifBuf = Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1');
  const pdfBuf = Buffer.from('%PDF-1.7\n', 'latin1');

  assert.equal(detectSupportedFaceImageFormat(jpegBuf), 'image/jpeg');
  assert.equal(detectSupportedFaceImageFormat(pngBuf), 'image/png');
  assert.equal(detectSupportedFaceImageFormat(webpBuf), null);
  assert.equal(inspectFaceImageBuffer(webpBuf).isWebP, true);
  assert.equal(detectSupportedFaceImageFormat(gifBuf), null);
  assert.equal(detectSupportedFaceImageFormat(pdfBuf), null);
  assert.equal(detectSupportedFaceImageFormat(Buffer.alloc(0)), null);
  const oversized = Buffer.alloc(MAX_REKOGNITION_IMAGE_BYTES + 1, 0);
  oversized[0] = 0xff;
  oversized[1] = 0xd8;
  oversized[2] = 0xff;
  assert.equal(detectSupportedFaceImageFormat(oversized), null);
  assert.equal(inspectFaceImageBuffer(oversized).tooLarge, true);
  console.log('✓ Suite 2 passed: Magic-byte JPEG/PNG validation & WebP/oversized rejection verified');

  // 3. AWS SigV4 Header Signing (Zero SDK dependencies, zero secret leaks)
  const testSecret = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';
  const payload = JSON.stringify({ CollectionId: 'framiq_t1_s1' });
  const headers = buildAwsSigV4Headers({
    service: 'rekognition',
    region: 'ap-south-1',
    host: 'rekognition.ap-south-1.amazonaws.com',
    target: 'RekognitionService.CreateCollection',
    payload,
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: testSecret,
    amzDate: '20261231T120000Z',
  });

  assert.equal(headers['X-Amz-Target'], 'RekognitionService.CreateCollection');
  assert.equal(headers['X-Amz-Date'], '20261231T120000Z');
  assert.equal(
    headers['X-Amz-Content-Sha256'],
    crypto.createHash('sha256').update(payload, 'utf8').digest('hex')
  );
  assert.ok(
    headers.Authorization.startsWith(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20261231/ap-south-1/rekognition/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date;x-amz-target, Signature='
    )
  );
  assert.equal(headers.Authorization.includes(testSecret), false);

  // Different payload -> different signature
  const headersModified = buildAwsSigV4Headers({
    service: 'rekognition',
    region: 'ap-south-1',
    host: 'rekognition.ap-south-1.amazonaws.com',
    target: 'RekognitionService.CreateCollection',
    payload: JSON.stringify({ CollectionId: 'framiq_t1_s2' }),
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: testSecret,
    amzDate: '20261231T120000Z',
  });
  assert.notEqual(headers.Authorization, headersModified.Authorization);
  console.log('✓ Suite 3 passed: Native AWS Rekognition SigV4 header signing verified');

  // 4. Unconfigured Provider Fail-Closed Behavior (Zero fake matches)
  const unconfigured = new UnconfiguredFaceSearchProvider('ap-south-1');
  assert.equal(unconfigured.isConfigured(), false);
  const ensureRes = await unconfigured.ensureCollection('col_1');
  assert.equal(ensureRes.ok, false);
  assert.equal(ensureRes.status, 'NOT_CONFIGURED');
  const searchRes = await unconfigured.searchFacesByImage();
  assert.equal(searchRes.ok, false);
  assert.equal(searchRes.status, 'NOT_CONFIGURED');
  assert.deepEqual(searchRes.matches, []);
  const factoryMissing = getFaceSearchProvider({});
  assert.equal(factoryMissing.isConfigured(), false);
  const factoryConfigured = getFaceSearchProvider({
    AWS_REKOGNITION_ACCESS_KEY_ID: 'AKIA_TEST_123',
    AWS_REKOGNITION_SECRET_ACCESS_KEY: 'SECRET_TEST_123',
    AWS_REKOGNITION_REGION: 'ap-south-1',
  });
  assert.equal(factoryConfigured.isConfigured(), true);
  assert.equal(factoryConfigured.region, 'ap-south-1');
  console.log('✓ Suite 4 passed: UnconfiguredFaceSearchProvider returns honest NOT_CONFIGURED with zero fake matches');

  // 5. DB-Backed Serverless Cooldown Rate Limiter (5 / hour)
  const t0 = new Date('2026-12-31T12:00:00Z');
  const r1 = canAttemptGuestFaceSearch({
    lastAttemptAt: null,
    windowStart: null,
    attemptCount: 0,
    now: t0,
  });
  assert.equal(r1.allowed, true);
  assert.equal(r1.nextAttemptCount, 1);

  const rBlocked = canAttemptGuestFaceSearch({
    lastAttemptAt: new Date(t0.getTime() + 60_000),
    windowStart: t0,
    attemptCount: 5,
    now: new Date(t0.getTime() + 120_000),
  });
  assert.equal(rBlocked.allowed, false);
  assert.ok(rBlocked.retryAfterSeconds > 3000);

  const rReset = canAttemptGuestFaceSearch({
    lastAttemptAt: new Date(t0.getTime() + 60_000),
    windowStart: t0,
    attemptCount: 5,
    now: new Date(t0.getTime() + 3_600_001),
  });
  assert.equal(rReset.allowed, true);
  assert.equal(rReset.nextAttemptCount, 1);
  console.log('✓ Suite 5 passed: DB-backed 5/hour guest face lookup cooldown verified');

  // 6. Deduplication, Token Hashing & Cross-Guest Strict Match Isolation
  const deduped = dedupeBestFaceMatches(
    [
      { photoId: 'p2', photoSource: 'STORAGE_RECORD', similarity: 88.4, providerFaceId: 'f1' },
      { photoId: 'p2', photoSource: 'STORAGE_RECORD', similarity: 96.2, providerFaceId: 'f2' },
      { photoId: 'p1', photoSource: 'STORAGE_RECORD', similarity: 91.5, providerFaceId: 'f3' },
      { photoId: 'p_low', photoSource: 'STORAGE_RECORD', similarity: 84.9, providerFaceId: 'f4' },
    ],
    85
  );
  assert.deepEqual(
    deduped.map((d) => ({ id: d.photoId, sim: d.similarity })),
    [
      { id: 'p2', sim: 96.2 },
      { id: 'p1', sim: 91.5 },
    ]
  );

  const token = generateGuestMatchToken();
  const hash = hashMatchToken(token);
  assert.equal(timingSafeMatchTokenEquals(token, hash), true);
  assert.equal(timingSafeMatchTokenEquals(`${token}0`, hash), false);
  assert.equal(timingSafeMatchTokenEquals('', hash), false);

  // Guest B's match set excludes Guest A's group/other photos even under FREE_ALL or tampered requests
  const guestBMatches = new Set(['p_guest_b_1']);
  assert.deepEqual(
    intersectMatchedPhotoIdsForGuest(['p_guest_b_1', 'p_group_paid_by_a', 'p_unmatched'], guestBMatches),
    ['p_guest_b_1']
  );
  assert.equal(
    canDeliverGuestAssetVariant({
      guestDeliveryMode: 'PAID_UNLOCK',
      isPaidAndEntitledForThisPhoto: false,
      variant: 'preview',
    }),
    false
  );
  assert.equal(
    canDeliverGuestAssetVariant({
      guestDeliveryMode: 'PAID_UNLOCK',
      isPaidAndEntitledForThisPhoto: false,
      variant: 'original',
    }),
    false
  );
  console.log('✓ Suite 6 passed: Best-face deduplication, match token timing-safe hash & cross-guest isolation verified');

  // 7. Static Isolation & Scope Boundary Guards
  const stage4cFiles = [
    'src/lib/ai/face-search-utils.ts',
    'src/lib/ai/face-search-provider.ts',
    'src/services/ai/face-search-media.service.ts',
    'src/actions/face-search.actions.ts',
    'src/app/api/guest/matches/search/route.ts',
    'src/app/api/guest/matches/gallery/route.ts',
    'src/app/api/guest/matches/download/route.ts',
    'src/components/guest/guest-match-gallery-client.tsx',
    'src/components/gallery/face-search-controls.tsx',
  ];

  const forbiddenDriveTokens = [
    'setDriveFolderAnyoneAccess',
    'makeFilePublic',
    'makeFolderPublic',
    'driveOriginalsShared',
    'drivePreviewShared',
  ];

  const forbiddenOutOfScopeAiTokens = [
    'Gemini',
    'Whisper',
    'OpenAI',
    'Photoshop',
    'Premiere',
    'AfterEffects',
    'After Effects',
  ];

  for (const rel of stage4cFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const tokenStr of forbiddenDriveTokens) {
      assert.equal(
        src.includes(tokenStr),
        false,
        `Forbidden Drive public-sharing token "${tokenStr}" found in ${rel}`
      );
    }
    for (const aiToken of forbiddenOutOfScopeAiTokens) {
      assert.equal(
        src.includes(aiToken),
        false,
        `Out-of-scope AI/editing token "${aiToken}" found in ${rel}`
      );
    }
  }

  const proxySrc = fs.readFileSync(path.join(ROOT, 'src/proxy.ts'), 'utf8');
  assert.ok(proxySrc.includes("'/guest/'"), 'proxy.ts must bypass /guest/');
  assert.ok(proxySrc.includes("'/api/guest/'"), 'proxy.ts must bypass /api/guest/');
  console.log('✓ Suite 7 passed: Static guards verified zero Drive sharing, zero out-of-scope AI stubs & proxy bypasses');

  console.log('\nALL 7/7 STAGE 4C FACE SEARCH SUITES PASSED.');
}

runTests().catch((err) => {
  console.error('❌ Stage 4C Face Search tests failed:', err);
  process.exit(1);
});
