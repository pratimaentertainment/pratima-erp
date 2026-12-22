import assert from 'node:assert/strict';
import { checkDatabaseHealth } from '../src/lib/monitoring/health-check';
import { GET, HEAD } from '../src/app/api/health/route';
import {
  buildErrorRef,
  parseSentryDsn,
  sanitizePageUrl,
} from '../src/lib/monitoring/error-reporter';
import {
  createSupportTicketSchema,
  isValidSafeHttpsUrl,
} from '../src/lib/validations/support.schema';
import { buildSupportWhatsAppHref, getSupportReportUrl } from '../src/config/support';

async function runTests() {
  let passed = 0;

  // 1. Healthy DB probe
  {
    const res = await checkDatabaseHealth(async () => [{ '?column?': 1 }], 1000);
    assert.equal(res.httpStatus, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database, 'ok');
    assert.ok(res.body.timestamp.length > 0);
    passed += 1;
  }

  // 2. Degraded DB probe (throws secret-containing internal error -> must NOT leak)
  {
    const res = await checkDatabaseHealth(async () => {
      throw new Error('FATAL: password authentication failed for user secret_db_user');
    }, 1000);
    assert.equal(res.httpStatus, 503);
    assert.equal(res.body.status, 'error');
    assert.equal(res.body.database, 'unavailable');
    assert.ok(!JSON.stringify(res.body).includes('secret_db_user'));
    passed += 1;
  }

  // 3. Timeout guard returns 503 quickly without hanging
  {
    const start = Date.now();
    const res = await checkDatabaseHealth(
      () => new Promise(() => undefined),
      60
    );
    const elapsed = Date.now() - start;
    assert.equal(res.httpStatus, 503);
    assert.equal(res.body.database, 'unavailable');
    assert.ok(elapsed < 1000, `Expected quick timeout, took ${elapsed}ms`);
    passed += 1;
  }

  // 4. Live route GET & HEAD headers
  {
    const getRes = await GET();
    assert.ok(getRes.status === 200 || getRes.status === 503);
    assert.equal(getRes.headers.get('cache-control'), 'no-store, max-age=0');
    const json = (await getRes.json()) as Record<string, unknown>;
    assert.ok(json.status === 'ok' || json.status === 'error');
    assert.ok(json.database === 'ok' || json.database === 'unavailable');

    const headRes = await HEAD();
    assert.ok(headRes.status === 200 || headRes.status === 503);
    assert.equal(headRes.headers.get('cache-control'), 'no-store, max-age=0');
    passed += 1;
  }

  // 5. Error reporter helpers (ref format, DSN parser, URL sanitization)
  {
    const ref = buildErrorRef({ message: 'Sample error', digest: 'abc123' }, 'dashboard-error');
    assert.match(ref, /^ERR-[0-9A-F]{6}$/);

    assert.equal(parseSentryDsn(undefined), null);
    assert.equal(parseSentryDsn('not-a-dsn'), null);
    const parsed = parseSentryDsn('https://publicKey123@o123.ingest.sentry.io/456789');
    assert.deepEqual(parsed, {
      ingestUrl: 'https://o123.ingest.sentry.io/api/456789/store/',
      publicKey: 'publicKey123',
    });

    assert.equal(
      sanitizePageUrl('https://pratima-erp.vercel.app/operations/bookings/123?token=secret'),
      'https://pratima-erp.vercel.app/operations/bookings/123'
    );
    assert.equal(sanitizePageUrl('/support?tab=report&ref=ERR-123456'), '/support');
    passed += 1;
  }

  // 6. Support validation rejects unsafe screenshot URLs & short inputs
  {
    assert.equal(isValidSafeHttpsUrl('javascript:alert(1)'), false);
    assert.equal(isValidSafeHttpsUrl('http://example.com/shot.png'), false);
    assert.equal(isValidSafeHttpsUrl('https://drive.google.com/file/d/abc/view'), true);

    const badScriptUrl = createSupportTicketSchema.safeParse({
      category: 'BUG',
      severity: 'HIGH',
      subject: 'Invoice total issue',
      description: 'Clicking Save shows an unexpected screen error.',
      screenshotUrl: 'javascript:alert(document.cookie)',
    });
    assert.equal(badScriptUrl.success, false);

    const badShort = createSupportTicketSchema.safeParse({
      category: 'BUG',
      severity: 'LOW',
      subject: 'Hi',
      description: 'Short',
    });
    assert.equal(badShort.success, false);

    const valid = createSupportTicketSchema.safeParse({
      category: 'STORAGE',
      severity: 'HIGH',
      subject: 'Google Drive reconnect loop',
      description: 'After approving permissions, Drive connection remains pending.',
      pageUrl: '/settings/storage',
      screenshotUrl: 'https://drive.google.com/file/d/123/view',
      errorRef: 'ERR-A1B2C3',
    });
    assert.equal(valid.success, true);
    if (valid.success) {
      assert.equal(valid.data.pageUrl, '/settings/storage');
      assert.equal(valid.data.screenshotUrl, 'https://drive.google.com/file/d/123/view');
      assert.equal(valid.data.errorRef, 'ERR-A1B2C3');
    }
    passed += 1;
  }

  // 7. Support helper URL builders
  {
    const reportUrl = getSupportReportUrl({ url: '/operations/bookings', ref: 'ERR-ABCDEF' });
    assert.equal(
      reportUrl,
      '/support?tab=report&url=%2Foperations%2Fbookings&ref=ERR-ABCDEF'
    );
    const waResult = buildSupportWhatsAppHref('Need help');
    assert.ok(waResult === null || waResult.startsWith('https://wa.me/'));
    passed += 1;
  }

  console.log(`PASS: ${passed}/7 reliability & support test suites passed.`);
}

runTests().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
