import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_DEADLINE_POLICY_NOTE,
  MAX_PIN_FAILED_ATTEMPTS,
  PIN_LOCKOUT_MS,
  buildSignedSelectionUnlockCookieValue,
  canSelectMorePhotos,
  chunkArray,
  evaluatePinAttemptLock,
  generateRandomSelectionPin,
  getDeadlineUrgencyLevel,
  hashSelectionPinDigest,
  neutralizeCsvCell,
  timingSafePinEquals,
  verifySignedSelectionUnlockCookieValue,
} from '../src/lib/storage/selection-safety-utils';

function runTests() {
  let suites = 0;

  // 1. timingSafePinEquals & CSPRNG PIN generation
  assert.equal(timingSafePinEquals('4821', '4821'), true);
  assert.equal(timingSafePinEquals(' 4821 ', '4821'), true);
  assert.equal(timingSafePinEquals('4822', '4821'), false);
  assert.equal(timingSafePinEquals('482', '4821'), false);
  assert.equal(timingSafePinEquals('48210', '4821'), false);
  assert.equal(timingSafePinEquals('', '4821'), false);
  assert.equal(timingSafePinEquals('4821', null), false);

  const generatedPin = generateRandomSelectionPin(4);
  assert.match(generatedPin, /^\d{4}$/, 'Generated PIN must be 4 numeric digits');
  suites++;
  console.log('✓ Suite 1 passed: timingSafePinEquals & CSPRNG PIN generation verified');

  // 2. evaluatePinAttemptLock (5 failures -> 15 min lockout, auto-reset after expiry)
  const baseNow = 1_700_000_000_000;
  assert.equal(MAX_PIN_FAILED_ATTEMPTS, 5);
  assert.equal(PIN_LOCKOUT_MS, 15 * 60 * 1000);

  const attempt1 = evaluatePinAttemptLock({ failedAttempts: 0, lockedUntil: null, now: baseNow });
  assert.equal(attempt1.isLocked, false);
  assert.equal(attempt1.nextFailedAttempts, 1);
  assert.equal(attempt1.nextLockedUntil, null);

  const attempt5 = evaluatePinAttemptLock({ failedAttempts: 4, lockedUntil: null, now: baseNow });
  assert.equal(attempt5.isLocked, false);
  assert.equal(attempt5.nextFailedAttempts, 5);
  assert.ok(attempt5.nextLockedUntil instanceof Date);
  assert.equal(attempt5.nextLockedUntil!.getTime(), baseNow + PIN_LOCKOUT_MS);

  const whileLocked = evaluatePinAttemptLock({
    failedAttempts: 5,
    lockedUntil: attempt5.nextLockedUntil,
    now: baseNow + 60_000,
  });
  assert.equal(whileLocked.isLocked, true);
  assert.equal(whileLocked.remainingMs, PIN_LOCKOUT_MS - 60_000);

  const afterLockExpires = evaluatePinAttemptLock({
    failedAttempts: 5,
    lockedUntil: attempt5.nextLockedUntil,
    now: baseNow + PIN_LOCKOUT_MS + 1_000,
  });
  assert.equal(afterLockExpires.isLocked, false);
  assert.equal(afterLockExpires.nextFailedAttempts, 1);
  suites++;
  console.log('✓ Suite 2 passed: evaluatePinAttemptLock 5-attempt / 15-min lockout lifecycle verified');

  // 3. Signed HttpOnly Selection Unlock Cookie HMAC round-trip & fail-closed guards
  const secret = 'framiq-selection-test-hmac-secret-key-2027';
  const pinDigest = hashSelectionPinDigest('4821');
  const cookieVal = buildSignedSelectionUnlockCookieValue({
    selectionId: 'sel-123',
    tenantId: 'ten-456',
    pinDigest,
    expiresAt: baseNow + 60_000,
    secret,
  });

  const validCheck = verifySignedSelectionUnlockCookieValue(cookieVal, {
    selectionId: 'sel-123',
    tenantId: 'ten-456',
    pinDigest,
    secret,
    now: baseNow + 10_000,
  });
  assert.equal(validCheck.valid, true);

  // Tampered signature fails closed
  const parts = cookieVal.split('.');
  const tamperedCookie = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}AA`;
  assert.equal(
    verifySignedSelectionUnlockCookieValue(tamperedCookie, {
      selectionId: 'sel-123',
      tenantId: 'ten-456',
      pinDigest,
      secret,
      now: baseNow + 10_000,
    }).valid,
    false
  );

  // Wrong selectionId fails closed
  assert.equal(
    verifySignedSelectionUnlockCookieValue(cookieVal, {
      selectionId: 'sel-OTHER',
      tenantId: 'ten-456',
      pinDigest,
      secret,
      now: baseNow + 10_000,
    }).valid,
    false
  );

  // Expired token fails closed
  assert.equal(
    verifySignedSelectionUnlockCookieValue(cookieVal, {
      selectionId: 'sel-123',
      tenantId: 'ten-456',
      pinDigest,
      secret,
      now: baseNow + 120_000,
    }).valid,
    false
  );

  // Rotated PIN invalidates old cookie via pinDigest mismatch
  assert.equal(
    verifySignedSelectionUnlockCookieValue(cookieVal, {
      selectionId: 'sel-123',
      tenantId: 'ten-456',
      pinDigest: hashSelectionPinDigest('9999'),
      secret,
      now: baseNow + 10_000,
    }).valid,
    false
  );
  suites++;
  console.log('✓ Suite 3 passed: Signed selection unlock cookie HMAC & fail-closed checks verified');

  // 4. neutralizeCsvCell formula injection & RFC-4180 escaping
  assert.equal(neutralizeCsvCell('=SUM(A1)'), '"\'=SUM(A1)"');
  assert.equal(neutralizeCsvCell('+1+1'), '"\'+1+1"');
  assert.equal(neutralizeCsvCell('-2*3'), '"\'-2*3"');
  assert.equal(neutralizeCsvCell('@cmd'), '"\'@cmd"');
  assert.equal(neutralizeCsvCell('\tfoo'), '"\'\tfoo"');
  assert.equal(neutralizeCsvCell('\rbar'), '"\'\rbar"');
  assert.equal(neutralizeCsvCell('  =HYPERLINK("x")'), '"\'  =HYPERLINK(""x"")"');
  assert.equal(neutralizeCsvCell('Normal note, keep "warm"'), '"Normal note, keep ""warm"""');
  assert.equal(neutralizeCsvCell(null), '""');
  suites++;
  console.log('✓ Suite 4 passed: neutralizeCsvCell formula neutralization & RFC-4180 quoting verified');

  // 5. canSelectMorePhotos limit guard
  assert.equal(
    canSelectMorePhotos({ currentSelectedCount: 50, maxSelections: 50, targetIsSelected: true }).allowed,
    false
  );
  assert.equal(
    canSelectMorePhotos({ currentSelectedCount: 50, maxSelections: 50, targetIsSelected: false }).allowed,
    true
  );
  assert.equal(
    canSelectMorePhotos({ currentSelectedCount: 55, maxSelections: 50, targetIsSelected: false }).allowed,
    true
  );
  assert.equal(
    canSelectMorePhotos({ currentSelectedCount: 49, maxSelections: 50, targetIsSelected: true }).allowed,
    true
  );
  assert.equal(
    canSelectMorePhotos({ currentSelectedCount: 500, maxSelections: null, targetIsSelected: true }).allowed,
    true
  );
  suites++;
  console.log('✓ Suite 5 passed: canSelectMorePhotos server & client limit checks verified');

  // 6. getDeadlineUrgencyLevel & default studio policy copy
  assert.equal(getDeadlineUrgencyLevel({ deadline: null, now: baseNow }), 'NONE');
  assert.equal(
    getDeadlineUrgencyLevel({ deadline: new Date(baseNow + 3600_000), now: baseNow, isSubmitted: true }),
    'SUBMITTED'
  );
  assert.equal(getDeadlineUrgencyLevel({ deadline: new Date(baseNow - 1000), now: baseNow }), 'EXPIRED');
  assert.equal(
    getDeadlineUrgencyLevel({ deadline: new Date(baseNow + 12 * 3600_000), now: baseNow }),
    'URGENT_24H'
  );
  assert.equal(
    getDeadlineUrgencyLevel({ deadline: new Date(baseNow + 48 * 3600_000), now: baseNow }),
    'SOON_72H'
  );
  assert.equal(
    getDeadlineUrgencyLevel({ deadline: new Date(baseNow + 5 * 24 * 3600_000), now: baseNow }),
    'NORMAL'
  );
  assert.ok(DEFAULT_DEADLINE_POLICY_NOTE.includes('studio policy'));
  suites++;
  console.log('✓ Suite 6 passed: getDeadlineUrgencyLevel & policy fallback verified');

  // 7. chunkArray for S3/R2 DeleteObjectsCommand <= 1000 keys
  const keys = Array.from({ length: 2501 }, (_, i) => `tenant/key_${i}`);
  const chunks = chunkArray(keys, 1000);
  assert.deepEqual(
    chunks.map((c) => c.length),
    [1000, 1000, 501]
  );
  suites++;
  console.log('✓ Suite 7 passed: chunkArray 2501 -> [1000, 1000, 501] verified');

  // 8. Static Security & Wiring Guards
  const root = path.resolve(__dirname, '..');
  const selectionActionsSrc = fs.readFileSync(
    path.join(root, 'src', 'actions', 'selection.actions.ts'),
    'utf8'
  );
  const byosSyncSrc = fs.readFileSync(
    path.join(root, 'src', 'actions', 'byos-sync.actions.ts'),
    'utf8'
  );
  const clientGallerySrc = fs.readFileSync(
    path.join(root, 'src', 'app', 'gallery', 'selection', '[id]', 'client-selection-gallery.tsx'),
    'utf8'
  );
  const boardsClientSrc = fs.readFileSync(
    path.join(root, 'src', 'app', '(dashboard)', 'operations', 'selections', 'selection-boards-client.tsx'),
    'utf8'
  );

  // RBAC guards on destructive/studio mutations
  assert.ok(selectionActionsSrc.includes('authorizeSelectionAdmin({ requireStorageAdmin: true })'));
  const purgeFnSlice = selectionActionsSrc.slice(
    selectionActionsSrc.indexOf('export async function purgeSelectionStorageAction')
  );
  assert.ok(purgeFnSlice.includes('authorizeSelectionAdmin({ requireStorageAdmin: true })'));
  assert.ok(purgeFnSlice.includes('chunkArray(objectKeys, 1000)'));
  assert.ok(purgeFnSlice.includes('previewStorageKey'));
  assert.ok(purgeFnSlice.includes('watermarkedStorageKey'));

  const unlockFnSlice = selectionActionsSrc.slice(
    selectionActionsSrc.indexOf('export async function unlockClientSelectionAction')
  );
  assert.ok(unlockFnSlice.includes('authorizeSelectionAdmin()'));

  // IDOR + maxSelections + CSV formula guards
  const toggleFnSlice = selectionActionsSrc.slice(
    selectionActionsSrc.indexOf('export async function toggleGalleryPhotoSelectionAction'),
    selectionActionsSrc.indexOf('export async function requestSelectionExtensionAction')
  );
  assert.ok(toggleFnSlice.includes('selectionId: string'));
  assert.ok(toggleFnSlice.includes('board.id !== selectionId'));
  assert.ok(toggleFnSlice.includes('canSelectMorePhotos'));

  const exportFnSlice = selectionActionsSrc.slice(
    selectionActionsSrc.indexOf('export async function exportSelectionDataAction'),
    selectionActionsSrc.indexOf('export async function listAllSelectionBoardsAction')
  );
  assert.ok(exportFnSlice.includes('neutralizeCsvCell'));

  // Dual-source SelectionItem unification
  assert.ok(byosSyncSrc.includes('selectionItem.createMany'));

  // Sticky top-0 deadline strip inside <header className="sticky top-0
  const headerStart = clientGallerySrc.indexOf('<header className="sticky top-0');
  const headerEnd = clientGallerySrc.indexOf('</header>', headerStart);
  const headerBlock = clientGallerySrc.slice(headerStart, headerEnd);
  assert.ok(headerStart !== -1 && headerEnd !== -1);
  assert.ok(headerBlock.includes('getDeadlineUrgencyLevel'));
  assert.ok(headerBlock.includes('DEFAULT_DEADLINE_POLICY_NOTE'));
  assert.match(
    clientGallerySrc,
    /toggleGalleryPhotoSelectionAction\(\s*board\.id/
  );

  // Studio UI enhancements
  assert.ok(boardsClientSrc.includes('lightroomQueryWithoutExt'));
  assert.ok(boardsClientSrc.includes('updateSelectionBoardSettingsAction'));
  assert.ok(boardsClientSrc.includes('archiveSelectionBoardAction'));

  suites++;
  console.log('✓ Suite 8 passed: Static security, RBAC, IDOR, purge chunking & sticky UI wiring guards verified');

  console.log(`\nALL ${suites}/8 SELECTION PHASE 1 SAFETY SUITES PASSED.`);
}

runTests();
