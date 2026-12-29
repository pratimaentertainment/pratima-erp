import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  isValidDriveFileId,
  extractDriveFileIdPure,
  buildDriveDirectDownloadUrl,
  buildR2StorageUrl,
  buildS3StorageUrl,
  isLegacyPlaceholderOrBrokenUrl,
  sanitizeDownloadFilename,
  deduplicateFilename,
  isForbiddenDownloadContentType,
  evaluateZipBatchResult,
  buildByosCorsPolicyJson,
  splitIntoDownloadBatches,
  formatZipPartFilename,
  isValidSelfTestObjectKey,
} from '../src/lib/storage/download-utils';

async function runTests() {
  console.log('Running Stage 1 BYOS & Portal ZIP Download Tests...');

  // 1. Google Drive ID validation & direct download URL construction
  assert.equal(isValidDriveFileId(''), false);
  assert.equal(isValidDriveFileId(null), false);
  assert.equal(isValidDriveFileId('gdrive-1700000000-photo.jpg'), false);
  assert.equal(isValidDriveFileId('https://drive.google.com/file/d/abc'), false);
  assert.equal(isValidDriveFileId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'), true);

  assert.throws(() => buildDriveDirectDownloadUrl('gdrive-12345'));
  assert.equal(
    buildDriveDirectDownloadUrl('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    'https://drive.google.com/uc?export=download&id=1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );

  // 2. Drive file ID extraction
  assert.equal(
    extractDriveFileIdPure(
      'https://drive.google.com/thumbnail?id=1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms&sz=w2500'
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(
    extractDriveFileIdPure(
      'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/view?usp=sharing'
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(
    extractDriveFileIdPure('https://mybucket.s3.ap-south-1.amazonaws.com/photo.jpg'),
    null
  );

  // 3. R2 / S3 storage URL builders (zero *.s3.auto.amazonaws.com leaks)
  const r2WithCustom = buildR2StorageUrl(
    { accountId: 'acc123', bucket: 'studio-media', publicUrl: 'https://cdn.studio.in/' },
    '/tenant-1/folder/IMG_001.jpg'
  );
  assert.equal(r2WithCustom, 'https://cdn.studio.in/tenant-1/folder/IMG_001.jpg');

  const r2WithLegacyCdn = buildR2StorageUrl(
    { accountId: 'acc123', bucket: 'studio-media', cdnUrl: 'https://media.studio.in' },
    'tenant-1/IMG_002.jpg'
  );
  assert.equal(r2WithLegacyCdn, 'https://media.studio.in/tenant-1/IMG_002.jpg');

  const r2Default = buildR2StorageUrl(
    { accountId: 'acc123', bucket: 'studio-media' },
    'tenant-1/IMG_003.jpg'
  );
  assert.equal(r2Default, 'https://acc123.r2.cloudflarestorage.com/studio-media/tenant-1/IMG_003.jpg');
  assert.equal(r2Default.includes('s3.auto.amazonaws.com'), false);
  assert.equal(r2Default.includes('.r2.dev'), false);

  const s3Url = buildS3StorageUrl({ bucket: 'my-studio', region: 'ap-south-1' }, 't1/a.jpg');
  assert.equal(s3Url, 'https://my-studio.s3.ap-south-1.amazonaws.com/t1/a.jpg');

  assert.equal(
    isLegacyPlaceholderOrBrokenUrl('https://bkt.s3.auto.amazonaws.com/key.jpg'),
    true
  );
  assert.equal(
    isLegacyPlaceholderOrBrokenUrl('https://storage.googleapis.com/pratima-erp-vaults/key.mp4'),
    true
  );
  assert.equal(
    isLegacyPlaceholderOrBrokenUrl('https://byos-simulated-cloud.pratimaerp.com/upload/key.jpg'),
    true
  );
  assert.equal(isLegacyPlaceholderOrBrokenUrl(r2Default), false);

  // 4. Filename sanitization & case-insensitive deduplication
  assert.equal(sanitizeDownloadFilename('../../secret/../../photo:1?.jpg'), 'photo_1_.jpg');
  assert.equal(sanitizeDownloadFilename('', 3), 'photo-3.jpg');
  assert.equal(sanitizeDownloadFilename('BrideEntry'), 'BrideEntry.jpg');

  const used = new Set<string>();
  assert.equal(deduplicateFilename('IMG_1001.JPG', used), 'IMG_1001.JPG');
  assert.equal(deduplicateFilename('img_1001.jpg', used), 'img_1001 (1).jpg');
  assert.equal(deduplicateFilename('IMG_1001.JPG', used), 'IMG_1001 (2).JPG');

  // 5. Forbidden error-response MIME detection
  assert.equal(isForbiddenDownloadContentType('text/html; charset=utf-8'), true);
  assert.equal(isForbiddenDownloadContentType('application/xml'), true);
  assert.equal(isForbiddenDownloadContentType('application/json'), true);
  assert.equal(isForbiddenDownloadContentType('image/jpeg'), false);
  assert.equal(isForbiddenDownloadContentType('application/octet-stream'), false);
  assert.equal(isForbiddenDownloadContentType(null), false);

  // 6. Empty-ZIP guard & Drive-only UX evaluation
  const driveOnlyEval = evaluateZipBatchResult({
    totalAttempted: 0,
    addedCount: 0,
    failedCount: 0,
    skippedDriveCount: 12,
  });
  assert.equal(driveOnlyEval.canSaveZip, false);
  assert.equal(driveOnlyEval.status, 'DRIVE_ONLY');

  const failedOnlyEval = evaluateZipBatchResult({
    totalAttempted: 5,
    addedCount: 0,
    failedCount: 5,
    skippedDriveCount: 0,
  });
  assert.equal(failedOnlyEval.canSaveZip, false);
  assert.equal(failedOnlyEval.status, 'EMPTY_FAILED');

  const partialEval = evaluateZipBatchResult({
    totalAttempted: 5,
    addedCount: 4,
    failedCount: 1,
    skippedDriveCount: 2,
  });
  assert.equal(partialEval.canSaveZip, true);
  assert.equal(partialEval.status, 'PARTIAL');

  const okEval = evaluateZipBatchResult({
    totalAttempted: 5,
    addedCount: 5,
    failedCount: 0,
    skippedDriveCount: 0,
  });
  assert.equal(okEval.canSaveZip, true);
  assert.equal(okEval.status, 'SUCCESS');

  // 7. End-to-end JSZip assembly produces non-empty archive with valid entries
  const zip = new JSZip();
  const folderSet = new Set<string>();
  zip.file(deduplicateFilename('Haldi/IMG_1.jpg', folderSet), Uint8Array.from([255, 216, 255, 224, 1, 2, 3, 4]));
  zip.file(deduplicateFilename('Haldi/img_1.jpg', folderSet), Uint8Array.from([255, 216, 255, 224, 5, 6, 7, 8]));
  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  assert.ok(zipBytes.byteLength > 200);
  const reloaded = await JSZip.loadAsync(zipBytes);
  const fileNames = Object.keys(reloaded.files).filter((k) => !reloaded.files[k].dir);
  assert.deepEqual(fileNames.sort(), ['IMG_1.jpg', 'img_1 (1).jpg']);

  // 8. Dynamic SaaS CORS Policy JSON helper
  const customCors = JSON.parse(buildByosCorsPolicyJson('https://studio.framiq.in/settings/storage/'));
  assert.equal(Array.isArray(customCors), true);
  assert.deepEqual(customCors[0].AllowedOrigins, ['https://studio.framiq.in', 'http://localhost:3000']);
  assert.equal(customCors[0].AllowedMethods.includes('DELETE'), false);
  assert.deepEqual(customCors[0].AllowedMethods, ['GET', 'PUT', 'POST', 'HEAD']);
  assert.deepEqual(customCors[0].ExposeHeaders, ['ETag', 'Content-Length', 'Content-Type']);

  const localDedupCors = JSON.parse(buildByosCorsPolicyJson('http://localhost:3000/'));
  assert.deepEqual(localDedupCors[0].AllowedOrigins, ['http://localhost:3000']);

  const fallbackCors = JSON.parse(buildByosCorsPolicyJson('ftp://invalid-origin'));
  assert.deepEqual(fallbackCors[0].AllowedOrigins, ['https://pratima-erp.vercel.app', 'http://localhost:3000']);

  // 9. Part-wise Batch ZIP Slicing & Filename Formatting
  assert.deepEqual(splitIntoDownloadBatches([], 50), []);

  const fiftyItems = Array.from({ length: 50 }, (_, idx) => `item-${idx + 1}`);
  const batches50 = splitIntoDownloadBatches(fiftyItems, 50);
  assert.equal(batches50.length, 1);
  assert.equal(batches50[0].label, '1–50');
  assert.equal(batches50[0].totalParts, 1);

  const items125 = Array.from({ length: 125 }, (_, idx) => `item-${idx + 1}`);
  const batches125 = splitIntoDownloadBatches(items125, 50);
  assert.equal(batches125.length, 3);
  assert.equal(batches125[0].label, '1–50');
  assert.equal(batches125[1].label, '51–100');
  assert.equal(batches125[2].label, '101–125');
  assert.equal(batches125[2].items.length, 25);

  const clampedSmall = splitIntoDownloadBatches(items125, 2);
  assert.equal(clampedSmall[0].items.length, 10, 'batchSize below 10 must clamp to 10');

  assert.equal(formatZipPartFilename('Rohan & Priya Wedding', 1, 1), 'Rohan_Priya_Wedding.zip');
  assert.equal(formatZipPartFilename('../../Secret:Wedding?', 2, 3), 'Secret_Wedding_Part2of3.zip');

  // 10. Strict Self-Test Probe Prefix & Traversal Guard
  assert.equal(isValidSelfTestObjectKey('tenant-a', '__pratima_selftest__/tenant-a/abc-123.txt'), true);
  assert.equal(isValidSelfTestObjectKey('tenant-a', '__pratima_selftest__/tenant-b/abc-123.txt'), false);
  assert.equal(isValidSelfTestObjectKey('tenant-a', '__pratima_selftest__/tenant-a/../tenant-b/abc.txt'), false);
  assert.equal(isValidSelfTestObjectKey('tenant-a', 'tenant-a/selections/wedding/IMG_001.jpg'), false);
  assert.equal(isValidSelfTestObjectKey('tenant-a', '__pratima_selftest__/tenant-a/nested/abc.txt'), false);

  console.log('ALL Stage 1 & Stage 3A Portal ZIP, Batching & BYOS Self-Test assertions passed!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
