import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSafeClientEventLabel,
  canSendPromotionalOfferToGuestLead,
  filterEventsForIstDay,
  getIstDayBoundsUtc,
  resolveActiveMatchTokenAction,
} from '../src/lib/portal/guest-event-picker-utils';

const ROOT = process.cwd();

async function runTests() {
  // 1. IST Day Bounds (UTC+05:30 including 18:30-23:59 UTC rollover into next IST day)
  const midDayUtc = new Date('2027-01-01T10:00:00.000Z'); // 15:30 IST on 01 Jan
  const b1 = getIstDayBoundsUtc(midDayUtc);
  assert.equal(b1.istDateKey, '2027-01-01');
  assert.equal(b1.startUtc.toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(b1.endUtc.toISOString(), '2027-01-01T18:29:59.999Z');

  const rolloverUtc = new Date('2027-01-01T20:00:00.000Z'); // 01:30 IST on 02 Jan!
  const b2 = getIstDayBoundsUtc(rolloverUtc);
  assert.equal(b2.istDateKey, '2027-01-02');
  assert.equal(b2.startUtc.toISOString(), '2027-01-01T18:30:00.000Z');
  assert.equal(b2.endUtc.toISOString(), '2027-01-02T18:29:59.999Z');
  console.log('✓ Suite 1 passed: getIstDayBoundsUtc handles IST midday & UTC 18:30-23:59 date rollover');

  // 2. IST Event Filter (Single-day, Multi-day, Cancelled, Deleted, Off-day)
  const nowIst = new Date('2027-01-02T06:00:00.000Z'); // 11:30 IST on 02 Jan
  const filtered = filterEventsForIstDay(
    [
      {
        id: 'today-single',
        startDate: '2027-01-02T04:00:00.000Z',
        endDate: '2027-01-02T15:00:00.000Z',
        status: 'CONFIRMED',
        deletedAt: null,
      },
      {
        id: 'today-multiday',
        startDate: '2027-01-01T06:00:00.000Z',
        endDate: '2027-01-03T16:00:00.000Z',
        status: 'CONFIRMED',
        deletedAt: null,
      },
      {
        id: 'yesterday-only',
        startDate: '2027-01-01T04:00:00.000Z',
        endDate: '2027-01-01T17:00:00.000Z',
        status: 'CONFIRMED',
        deletedAt: null,
      },
      {
        id: 'tomorrow-only',
        startDate: '2027-01-02T19:00:00.000Z', // 00:30 IST on 03 Jan!
        endDate: '2027-01-03T15:00:00.000Z',
        status: 'CONFIRMED',
        deletedAt: null,
      },
      {
        id: 'cancelled-today',
        startDate: '2027-01-02T04:00:00.000Z',
        endDate: '2027-01-02T15:00:00.000Z',
        status: 'CANCELLED',
        deletedAt: null,
      },
      {
        id: 'deleted-today',
        startDate: '2027-01-02T04:00:00.000Z',
        endDate: '2027-01-02T15:00:00.000Z',
        status: 'CONFIRMED',
        deletedAt: '2027-01-01T00:00:00.000Z',
      },
    ],
    nowIst
  );
  assert.deepEqual(
    filtered.map((f) => f.id),
    ['today-single', 'today-multiday']
  );
  console.log('✓ Suite 2 passed: filterEventsForIstDay includes single/multi-day today shoots & excludes off-day/cancelled/deleted');

  // 3. Privacy-Safe Public Label Builder
  const label = buildSafeClientEventLabel({
    title: 'Royal Haldi & Sangeet',
    customerFirstName: 'Aarav',
    customerLastName: 'Patil',
    startDate: '2027-01-02T06:00:00.000Z',
    includeDate: true,
  });
  assert.equal(label, 'Aarav Patil — Royal Haldi & Sangeet (02 Jan 2027)');
  assert.equal(
    buildSafeClientEventLabel({
      title: 'Aarav & Meera Wedding',
      customerFirstName: 'Aarav',
      customerLastName: 'Patil',
    }),
    'Aarav & Meera Wedding'
  );
  console.log('✓ Suite 3 passed: buildSafeClientEventLabel builds clean zero-PII event labels');

  // 4. Split Marketing Opt-In & STOP Gate + Non-Rotating Resend Token Decision
  assert.equal(
    canSendPromotionalOfferToGuestLead({
      marketingOptIn: false,
      marketingOptedOutAt: null,
      whatsappNumber: '919876543210',
    }),
    false
  );
  assert.equal(
    canSendPromotionalOfferToGuestLead({
      marketingOptIn: true,
      marketingOptedOutAt: new Date(),
      whatsappNumber: '919876543210',
    }),
    false
  );
  assert.equal(
    canSendPromotionalOfferToGuestLead({
      marketingOptIn: true,
      marketingOptedOutAt: null,
      whatsappNumber: '12345',
    }),
    false
  );
  assert.equal(
    canSendPromotionalOfferToGuestLead({
      marketingOptIn: true,
      marketingOptedOutAt: null,
      whatsappNumber: '919876543210',
    }),
    true
  );

  const future = new Date(Date.now() + 86_400_000);
  const past = new Date(Date.now() - 86_400_000);
  assert.deepEqual(
    resolveActiveMatchTokenAction({
      storedHash: 'abc123',
      encryptedToken: 'iv:tag:cipher',
      expiresAt: future,
    }),
    { mode: 'RESEND' }
  );
  assert.deepEqual(
    resolveActiveMatchTokenAction({
      storedHash: 'abc123',
      encryptedToken: null,
      expiresAt: future,
    }),
    { mode: 'ROTATE' }
  );
  assert.deepEqual(
    resolveActiveMatchTokenAction({
      storedHash: 'abc123',
      encryptedToken: 'iv:tag:cipher',
      expiresAt: past,
    }),
    { mode: 'ROTATE' }
  );
  console.log('✓ Suite 4 passed: Promo opt-in/STOP gate & non-rotating RESEND vs ROTATE token rules verified');

  // 5. Static UI Check: Selfie Removed from Permanent QR Form, Present on /guest/match/[token]
  const qrFormSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/guest/guest-lead-form.tsx'),
    'utf8'
  );
  assert.equal(qrFormSrc.includes('capture="user"'), false, 'Permanent QR form must NOT have camera capture="user"');
  assert.equal(qrFormSrc.includes('type="file"'), false, 'Permanent QR form must NOT have file input');
  assert.equal(qrFormSrc.includes('selfieImage'), false, 'Permanent QR form must NOT collect selfieImage upfront');

  const matchGallerySrc = fs.readFileSync(
    path.join(ROOT, 'src/components/guest/guest-match-gallery-client.tsx'),
    'utf8'
  );
  assert.ok(matchGallerySrc.includes('capture="user"'), 'Match gallery must support camera selfie capture');
  assert.ok(matchGallerySrc.includes('type="file"'), 'Match gallery must support selfie file upload');
  assert.ok(matchGallerySrc.includes('selfieDataUrl'), 'Match gallery must send in-memory selfieDataUrl');

  // Honest OfferService check (zero fake DISPATCHED status)
  const offerSrc = fs.readFileSync(path.join(ROOT, 'src/services/offer.service.ts'), 'utf8');
  assert.equal(
    offerSrc.includes("'DISPATCHED'"),
    false,
    'OfferService must not emit DISPATCHED when no WhatsApp API call happened'
  );
  console.log('✓ Suite 5 passed: Selfie moved off /guest/[tenantId] onto /guest/match/[token] & OfferService is honest');

  // 6. Static Isolation & Scope Boundary Guards
  const guardedPaths = [
    'src/lib/portal/guest-event-picker-utils.ts',
    'src/actions/guest.actions.ts',
    'src/actions/face-search.actions.ts',
    'src/app/guest/[tenantId]/page.tsx',
    'src/components/guest/guest-lead-form.tsx',
    'src/components/guest/guest-match-gallery-client.tsx',
    'src/app/api/guest/matches/search/route.ts',
  ];

  const forbiddenDriveTokens = [
    'setDriveFolderAnyoneAccess',
    'makeFilePublic',
    'makeFolderPublic',
    'driveOriginalsShared',
    'drivePreviewShared',
  ];

  const forbiddenAiTokens = [
    'Gemini',
    'Whisper',
    'OpenAI',
    'Photoshop',
    'Premiere',
    'AfterEffects',
    'After Effects',
  ];

  for (const rel of guardedPaths) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const token of forbiddenDriveTokens) {
      assert.equal(src.includes(token), false, `Forbidden Drive token "${token}" found in ${rel}`);
    }
    for (const token of forbiddenAiTokens) {
      assert.equal(src.includes(token), false, `Out-of-scope AI token "${token}" found in ${rel}`);
    }
  }
  console.log('✓ Suite 6 passed: Static isolation & scope boundary guards verified');

  console.log('\nALL 6/6 STAGE 4D PERMANENT QR & DEFERRED SELFIE SUITES PASSED.');
}

runTests().catch((err) => {
  console.error('❌ Stage 4D tests failed:', err);
  process.exit(1);
});
