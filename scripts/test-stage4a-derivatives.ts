import assert from 'node:assert/strict';
import {
  DERIVATIVE_SUBFOLDERS,
  buildDerivativeFilename,
  buildDerivativeObjectKey,
  canExposeCleanPreview,
  canExposeOriginalDriveFolder,
  computeScaledDimensions,
  isImageMimeOrName,
} from '../src/lib/storage/derivative-utils';

function runStage4ADerivativeTests() {
  console.log('Running Stage 4A dual-derivative & access gate tests...');

  // 1. Subfolder constants
  assert.deepEqual(DERIVATIVE_SUBFOLDERS, {
    originals: 'originals',
    preview: 'preview',
    watermarked: 'watermarked',
  });

  // 2. isImageMimeOrName filtering
  assert.equal(isImageMimeOrName('image/jpeg', 'IMG_001.jpg'), true);
  assert.equal(isImageMimeOrName('image/png', 'portrait.png'), true);
  assert.equal(isImageMimeOrName('image/webp', 'cover.webp'), true);
  assert.equal(isImageMimeOrName('', 'fallback.JPEG'), true);
  assert.equal(isImageMimeOrName('video/mp4', 'film.mp4'), false);
  assert.equal(isImageMimeOrName('video/quicktime', 'reel.mov'), false);
  assert.equal(isImageMimeOrName('application/pdf', 'contract.pdf'), false);
  assert.equal(isImageMimeOrName('image/x-canon-cr2', 'RAW_001.CR2'), false);
  assert.equal(isImageMimeOrName('application/octet-stream', 'DSC_001.NEF'), false);
  assert.equal(isImageMimeOrName('image/svg+xml', 'logo.svg'), false);

  // 3. computeScaledDimensions (landscape, portrait, small, invalid)
  assert.deepEqual(computeScaledDimensions(6000, 4000, 1600), { width: 1600, height: 1067 });
  assert.deepEqual(computeScaledDimensions(3000, 4500, 1600), { width: 1067, height: 1600 });
  assert.deepEqual(computeScaledDimensions(1200, 800, 1600), { width: 1200, height: 800 });
  assert.deepEqual(computeScaledDimensions(1600, 1600, 1600), { width: 1600, height: 1600 });
  assert.throws(() => computeScaledDimensions(0, 1000, 1600));
  assert.throws(() => computeScaledDimensions(1000, -5, 1600));
  assert.throws(() => computeScaledDimensions(Number.NaN, 1000, 1600));

  // 4. buildDerivativeFilename & buildDerivativeObjectKey + traversal guard
  assert.equal(buildDerivativeFilename('Haldi/Bride Shot (1).JPG', 'preview', 'webp'), 'Bride_Shot__1_preview.webp');
  assert.equal(buildDerivativeFilename('wedding.png', 'watermarked', 'jpg'), 'wedding_watermarked.jpg');

  const keyPreview = buildDerivativeObjectKey('/tenant-1/selections/board-2/Haldi/', 'preview', 'IMG_01_preview.webp');
  assert.equal(keyPreview, 'tenant-1/selections/board-2/Haldi/preview/IMG_01_preview.webp');
  assert.ok(!keyPreview.includes('//'));

  const keyWatermarked = buildDerivativeObjectKey('tenant-1/selections/board-2', 'watermarked', 'IMG_01_watermarked.webp');
  assert.equal(keyWatermarked, 'tenant-1/selections/board-2/watermarked/IMG_01_watermarked.webp');

  assert.throws(() => buildDerivativeObjectKey('tenant-1/../other', 'preview', 'test.webp'));
  assert.throws(() => buildDerivativeObjectKey('tenant-1', 'preview', '../secret.webp'));
  assert.throws(() => buildDerivativeObjectKey('tenant-1', 'originals', 'sub/photo.jpg'));

  // 5. canExposeCleanPreview gating
  assert.equal(
    canExposeCleanPreview({ applyWatermark: true, balanceDue: 5000, hasPreviewDerivative: true }),
    false,
    'Unpaid watermarked gallery must NOT expose clean preview derivative'
  );
  assert.equal(
    canExposeCleanPreview({ applyWatermark: true, balanceDue: 0, hasPreviewDerivative: true }),
    true,
    'Paid gallery should unlock clean preview derivative'
  );
  assert.equal(
    canExposeCleanPreview({ applyWatermark: false, balanceDue: 5000, hasPreviewDerivative: true }),
    true,
    'Explicitly unwatermarked gallery may expose clean preview'
  );
  assert.equal(
    canExposeCleanPreview({ applyWatermark: false, balanceDue: 0, hasPreviewDerivative: false }),
    false,
    'Missing preview derivative must return false cleanly'
  );

  // 6. canExposeOriginalDriveFolder gating (all 4 must hold)
  assert.equal(
    canExposeOriginalDriveFolder({
      balanceDue: 0,
      allowDownloads: true,
      driveOriginalsShared: true,
      hasOriginalsFolderId: true,
    }),
    true
  );
  assert.equal(
    canExposeOriginalDriveFolder({
      balanceDue: 100,
      allowDownloads: true,
      driveOriginalsShared: true,
      hasOriginalsFolderId: true,
    }),
    false
  );
  assert.equal(
    canExposeOriginalDriveFolder({
      balanceDue: 0,
      allowDownloads: false,
      driveOriginalsShared: true,
      hasOriginalsFolderId: true,
    }),
    false
  );
  assert.equal(
    canExposeOriginalDriveFolder({
      balanceDue: 0,
      allowDownloads: true,
      driveOriginalsShared: false,
      hasOriginalsFolderId: true,
    }),
    false
  );
  assert.equal(
    canExposeOriginalDriveFolder({
      balanceDue: 0,
      allowDownloads: true,
      driveOriginalsShared: true,
      hasOriginalsFolderId: false,
    }),
    false
  );

  console.log('ALL STAGE 4A DERIVATIVE TESTS PASSED!');
}

runStage4ADerivativeTests();
