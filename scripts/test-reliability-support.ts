import assert from 'node:assert/strict';
import {
  checkDatabaseHealth,
  isTransientDbError,
  resolveHealthMode,
  runLightHealthCheck,
} from '../src/lib/monitoring/health-check';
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
import {
  getMaintenanceConfig,
  shouldShowFullMaintenanceScreen,
} from '../src/config/maintenance';

async function runTests() {
  let passed = 0;

  // 1. ?mode=light DB-free liveness check & zero probe calls
  {
    assert.equal(resolveHealthMode('light'), 'light');
    assert.equal(resolveHealthMode(' LIGHT '), 'light');
    assert.equal(resolveHealthMode(null), 'full');
    assert.equal(resolveHealthMode('db'), 'full');
    assert.equal(resolveHealthMode('full'), 'full');

    const light = runLightHealthCheck();
    assert.equal(light.httpStatus, 200);
    assert.equal(light.body.status, 'ok');
    assert.equal(light.body.mode, 'light');
    assert.equal(light.body.database, 'skipped');
    assert.ok(light.body.timestamp.length > 0);

    const lightGetRes = await GET(new Request('https://pratima-erp.vercel.app/api/health?mode=light'));
    assert.equal(lightGetRes.status, 200);
    assert.equal(lightGetRes.headers.get('cache-control'), 'no-store, max-age=0');
    const lightJson = (await lightGetRes.json()) as Record<string, unknown>;
    assert.equal(lightJson.status, 'ok');
    assert.equal(lightJson.mode, 'light');
    assert.equal(lightJson.database, 'skipped');

    const lightHeadRes = await HEAD(new Request('https://pratima-erp.vercel.app/api/health?mode=light'));
    assert.equal(lightHeadRes.status, 200);
    assert.equal(lightHeadRes.headers.get('cache-control'), 'no-store, max-age=0');
    passed += 1;
  }

  // 2. Full DB mode healthy probe returns latencyMs + attempts: 1
  {
    let calls = 0;
    const res = await checkDatabaseHealth(
      async () => {
        calls += 1;
        return [{ '?column?': 1 }];
      },
      { attemptTimeoutsMs: [1000, 1000], retryDelayMs: 10 }
    );
    assert.equal(calls, 1);
    assert.equal(res.httpStatus, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.mode, 'full');
    assert.equal(res.body.database, 'ok');
    assert.equal(res.body.attempts, 1);
    assert.ok(typeof res.body.latencyMs === 'number' && res.body.latencyMs >= 0);
    passed += 1;
  }

  // 3. Full mode retries once on transient Neon cold-start timeout/connection error and succeeds
  {
    let calls = 0;
    const res = await checkDatabaseHealth(
      async () => {
        calls += 1;
        if (calls === 1) {
          throw new Error('Connection terminated due to connection timeout');
        }
        return [{ '?column?': 1 }];
      },
      { attemptTimeoutsMs: [1000, 1000], retryDelayMs: 10 }
    );
    assert.equal(calls, 2);
    assert.equal(res.httpStatus, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database, 'ok');
    assert.equal(res.body.attempts, 2);
    passed += 1;
  }

  // 4. Bounded full-mode failure returns 503 safely; non-transient auth fails on 1st attempt without secret leaks
  {
    let transientCalls = 0;
    const timeoutRes = await checkDatabaseHealth(
      () => {
        transientCalls += 1;
        return new Promise(() => undefined);
      },
      { attemptTimeoutsMs: [40, 40], retryDelayMs: 10 }
    );
    assert.equal(transientCalls, 2);
    assert.equal(timeoutRes.httpStatus, 503);
    assert.equal(timeoutRes.body.status, 'error');
    assert.equal(timeoutRes.body.mode, 'full');
    assert.equal(timeoutRes.body.database, 'unavailable');
    assert.equal(timeoutRes.body.attempts, 2);

    assert.equal(isTransientDbError(new Error('FATAL: password authentication failed for user secret_db_user')), false);
    assert.equal(isTransientDbError(new Error('HEALTH_DB_TIMEOUT')), true);

    let authCalls = 0;
    const authRes = await checkDatabaseHealth(
      async () => {
        authCalls += 1;
        throw new Error('FATAL: password authentication failed for user secret_db_user');
      },
      { attemptTimeoutsMs: [1000, 1000], retryDelayMs: 10 }
    );
    assert.equal(authCalls, 1);
    assert.equal(authRes.httpStatus, 503);
    assert.equal(authRes.body.attempts, 1);
    assert.ok(!JSON.stringify(authRes.body).includes('secret_db_user'));
    passed += 1;
  }

  // 5. Live full-mode route GET & HEAD headers
  {
    const getRes = await GET(new Request('https://pratima-erp.vercel.app/api/health'));
    assert.ok(getRes.status === 200 || getRes.status === 503);
    assert.equal(getRes.headers.get('cache-control'), 'no-store, max-age=0');
    const json = (await getRes.json()) as Record<string, unknown>;
    assert.equal(json.mode, 'full');
    assert.ok(json.status === 'ok' || json.status === 'error');

    const headRes = await HEAD(new Request('https://pratima-erp.vercel.app/api/health?mode=full'));
    assert.ok(headRes.status === 200 || headRes.status === 503);
    assert.equal(headRes.headers.get('cache-control'), 'no-store, max-age=0');
    passed += 1;
  }

  // 6. Maintenance env parsing (off, banner, full mode + SUPER_ADMIN + /support exemption)
  {
    const offCfg = getMaintenanceConfig({});
    assert.equal(offCfg.isFullMode, false);
    assert.equal(offCfg.notice, null);
    assert.equal(offCfg.eta, null);
    assert.equal(
      shouldShowFullMaintenanceScreen(offCfg, { isSuperAdmin: false, pathname: '/dashboard' }),
      false
    );

    const bannerCfg = getMaintenanceConfig({
      MAINTENANCE_MODE: 'false',
      MAINTENANCE_NOTICE: '  Scheduled upgrade at 2 AM IST  ',
      MAINTENANCE_ETA: ' 15 mins ',
    });
    assert.equal(bannerCfg.isFullMode, false);
    assert.equal(bannerCfg.notice, 'Scheduled upgrade at 2 AM IST');
    assert.equal(bannerCfg.eta, '15 mins');
    assert.equal(
      shouldShowFullMaintenanceScreen(bannerCfg, { isSuperAdmin: false, pathname: '/bookings' }),
      false
    );

    const fullCfg = getMaintenanceConfig({
      MAINTENANCE_MODE: 'true',
      MAINTENANCE_NOTICE: 'Upgrading database.',
    });
    assert.equal(fullCfg.isFullMode, true);
    assert.equal(
      shouldShowFullMaintenanceScreen(fullCfg, { isSuperAdmin: false, pathname: '/dashboard' }),
      true
    );
    assert.equal(
      shouldShowFullMaintenanceScreen(fullCfg, { isSuperAdmin: true, pathname: '/dashboard' }),
      false
    );
    assert.equal(
      shouldShowFullMaintenanceScreen(fullCfg, { isSuperAdmin: false, pathname: '/support' }),
      false
    );
    passed += 1;
  }

  // 7. Error reporter helpers (ref format, DSN parser, URL sanitization)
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

  // 8. Support validation rejects unsafe screenshot URLs & short inputs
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

    const reportUrl = getSupportReportUrl({ url: '/operations/bookings', ref: 'ERR-ABCDEF' });
    assert.equal(
      reportUrl,
      '/support?tab=report&url=%2Foperations%2Fbookings&ref=ERR-ABCDEF'
    );
    const waResult = buildSupportWhatsAppHref('Need help');
    assert.ok(waResult === null || waResult.startsWith('https://wa.me/'));
    passed += 1;
  }

  console.log(`PASS: ${passed}/8 reliability & support test suites passed.`);
}

runTests().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
