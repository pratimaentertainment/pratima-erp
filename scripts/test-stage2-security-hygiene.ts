import assert from 'node:assert/strict';
import {
  MAX_GUEST_SELFIE_LENGTH,
  guestLeadSchema,
  isValidGuestSelfieDataUrl,
} from '../src/schemas/guest-lead.schema';
import {
  generateEditorMagicToken,
  isValidEditorTokenFormat,
  mergeVaultAssetsWithLegacyPhotos,
} from '../src/lib/portal/editor-vault-utils';

function runTests() {
  console.log('Running Stage 2A Security & Hygiene Tests...');

  const validJpegDataUrl = `data:image/jpeg;base64,${'A'.repeat(128)}`;
  const validWebpDataUrl = `data:image/webp;base64,${'B'.repeat(128)}`;

  // 1. DPDP consent enforcement
  const missingConsent = guestLeadSchema.safeParse({
    guestName: 'Aarav Patil',
    whatsappNumber: '9876543210',
    selfieImage: validJpegDataUrl,
  });
  assert.equal(missingConsent.success, false, 'Missing consentAccepted must fail validation');

  const falseConsent = guestLeadSchema.safeParse({
    guestName: 'Aarav Patil',
    whatsappNumber: '9876543210',
    selfieImage: validJpegDataUrl,
    consentAccepted: false,
  });
  assert.equal(falseConsent.success, false, 'consentAccepted: false must fail validation');

  const validSubmission = guestLeadSchema.safeParse({
    guestName: 'Aarav Patil',
    whatsappNumber: '9876543210',
    selfieImage: validWebpDataUrl,
    consentAccepted: true,
  });
  assert.equal(validSubmission.success, true, 'Valid WebP selfie + consentAccepted: true must pass');

  // 2. Selfie Data URL strict MIME & size cap (<= 160 KB)
  assert.equal(isValidGuestSelfieDataUrl(validJpegDataUrl), true);
  assert.equal(isValidGuestSelfieDataUrl(validWebpDataUrl), true);
  assert.equal(isValidGuestSelfieDataUrl(`data:image/svg+xml;base64,${'C'.repeat(64)}`), false);
  assert.equal(isValidGuestSelfieDataUrl(`data:text/html;base64,${'D'.repeat(64)}`), false);
  assert.equal(isValidGuestSelfieDataUrl('https://evil.example.com/photo.jpg'), false);
  assert.equal(isValidGuestSelfieDataUrl(''), false);

  const oversized = `data:image/jpeg;base64,${'A'.repeat(MAX_GUEST_SELFIE_LENGTH)}`;
  assert.equal(isValidGuestSelfieDataUrl(oversized), false, 'Oversized Data URL must be rejected');

  // 3. Editor Magic Link CSPRNG token generation & validator
  const generatedTokens = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const token = generateEditorMagicToken();
    assert.ok(token.length >= 32, `Token length ${token.length} must be >= 32 chars`);
    assert.equal(/^[A-Za-z0-9_-]+$/.test(token), true, 'Token must be strictly URL-safe');
    assert.equal(isValidEditorTokenFormat(token), true);
    generatedTokens.add(token);
  }
  assert.equal(generatedTokens.size, 20, 'CSPRNG tokens must not collide');

  assert.equal(isValidEditorTokenFormat('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidEditorTokenFormat(null), false);
  assert.equal(isValidEditorTokenFormat(''), false);
  assert.equal(isValidEditorTokenFormat('   '), false);
  assert.equal(isValidEditorTokenFormat(' 550e8400-e29b-41d4-a716-446655440000 '), false);
  assert.equal(isValidEditorTokenFormat('short-token'), false);
  assert.equal(isValidEditorTokenFormat('../../bad-token-with-slashes-123456'), false);

  // 4. Vault deduplication: StorageRecord + legacy GalleryPhoto merge
  const driveIdShared = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
  const r2UrlShared = 'https://acc1.r2.cloudflarestorage.com/bkt/t1/IMG_002.jpg';

  const restrictedResult = mergeVaultAssetsWithLegacyPhotos({
    selectionItems: [
      {
        status: 'SELECTED',
        isFavorite: true,
        clientNote: 'Keep warm skin tone',
        storageRecord: {
          id: 'sr-1',
          fileName: 'IMG_001.jpg',
          externalFileId: driveIdShared,
          url: `https://drive.google.com/thumbnail?id=${driveIdShared}&sz=w2500`,
          sizeBytes: BigInt(1024),
          mimeType: 'image/jpeg',
        },
      },
    ],
    bookingStorageRecords: [
      {
        id: 'sr-2',
        fileName: 'IMG_002.jpg',
        externalFileId: 't1/IMG_002.jpg',
        url: r2UrlShared,
        sizeBytes: BigInt(2048),
        mimeType: 'image/jpeg',
      },
    ],
    legacyGalleryFolders: [
      {
        photos: [
          {
            id: 'gp-dup-drive',
            filename: 'IMG_001.jpg',
            url: `https://drive.google.com/file/d/${driveIdShared}/view`,
            isSelected: true,
          },
          {
            id: 'gp-selected-legacy',
            filename: 'IMG_003.jpg',
            url: 'https://cdn.example.com/IMG_003.jpg',
            isSelected: true,
          },
          {
            id: 'gp-unselected-legacy',
            filename: 'IMG_004.jpg',
            url: 'https://cdn.example.com/IMG_004.jpg',
            isSelected: false,
          },
        ],
      },
    ],
    allowFullDataAccess: false,
  });

  assert.deepEqual(
    restrictedResult.selectedAssets.map((a) => a.id),
    ['sr-1', 'gp-selected-legacy'],
    'Restricted vault must include StorageRecord selections + selected legacy photo, deduplicated by Drive ID'
  );
  assert.equal(
    restrictedResult.unselectedAssets.length,
    0,
    'Restricted vault must NOT leak unselected B-Roll when allowFullDataAccess is false'
  );

  const fullAccessResult = mergeVaultAssetsWithLegacyPhotos({
    selectionItems: [
      {
        status: 'SELECTED',
        storageRecord: {
          id: 'sr-1',
          fileName: 'IMG_001.jpg',
          externalFileId: driveIdShared,
          url: `https://drive.google.com/thumbnail?id=${driveIdShared}&sz=w2500`,
          sizeBytes: BigInt(1024),
          mimeType: 'image/jpeg',
        },
      },
    ],
    bookingStorageRecords: [
      {
        id: 'sr-1',
        fileName: 'IMG_001.jpg',
        externalFileId: driveIdShared,
        url: `https://drive.google.com/thumbnail?id=${driveIdShared}&sz=w2500`,
        sizeBytes: BigInt(1024),
        mimeType: 'image/jpeg',
      },
      {
        id: 'sr-2',
        fileName: 'IMG_002.jpg',
        externalFileId: 't1/IMG_002.jpg',
        url: r2UrlShared,
        sizeBytes: BigInt(2048),
        mimeType: 'image/jpeg',
      },
    ],
    legacyGalleryFolders: [
      {
        photos: [
          {
            id: 'gp-dup-r2',
            filename: 'IMG_002.jpg',
            url: r2UrlShared,
            isSelected: false,
          },
          {
            id: 'gp-unique-broll',
            filename: 'IMG_005.jpg',
            url: 'https://cdn.example.com/IMG_005.jpg',
            isSelected: false,
          },
        ],
      },
    ],
    allowFullDataAccess: true,
  });

  assert.deepEqual(
    fullAccessResult.selectedAssets.map((a) => a.id),
    ['sr-1']
  );
  assert.deepEqual(
    fullAccessResult.unselectedAssets.map((a) => a.id),
    ['sr-2', 'gp-unique-broll'],
    'Full-access vault must deduplicate StorageRecord + legacy GalleryPhoto by externalFileId/url cleanly'
  );

  console.log('ALL Stage 2A Security & Hygiene assertions passed!');
}

runTests();
