import assert from 'assert';
import crypto from 'crypto';
import archiver from 'archiver';
import { PassThrough } from 'stream';
import {
  isValidGatewaySecret,
  signGatewayManifestRequest,
  verifyStreamTicket,
} from './server';

async function runSmokeTests() {
  console.log('Running framiq-stream-gateway smoke tests...');

  const secret = 'smoke-test-gateway-secret-key-at-least-32-chars';
  assert.strictEqual(isValidGatewaySecret('short'), false, 'Short secrets must fail validation');
  assert.strictEqual(isValidGatewaySecret(secret), true, '32+ char secrets must pass validation');

  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    v: 1,
    selectionId: '11111111-1111-4111-8111-111111111111',
    tenantId: '22222222-2222-4222-8222-222222222222',
    mode: 'zip' as const,
    part: 1,
    batchSize: 50,
    iat: nowSec,
    exp: nowSec + 600,
    jti: crypto.randomBytes(8).toString('hex'),
  };

  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', secret)
    .update(bodyB64, 'utf8')
    .digest('base64url');
  const validTicket = `${bodyB64}.${sigB64}`;

  const okCheck = verifyStreamTicket(validTicket, secret, nowSec * 1000);
  assert.strictEqual(okCheck.valid, true, 'Valid ticket must pass verification');

  const badSigCheck = verifyStreamTicket(`${bodyB64}.tampered`, secret, nowSec * 1000);
  assert.strictEqual(badSigCheck.valid, false, 'Tampered ticket must fail verification');

  const expiredCheck = verifyStreamTicket(validTicket, secret, (nowSec + 601) * 1000);
  assert.strictEqual(expiredCheck.valid, false, 'Expired ticket must fail verification');

  const reqBody = JSON.stringify({ ticket: validTicket });
  const manifestSig = signGatewayManifestRequest(reqBody, nowSec, secret);
  assert.strictEqual(manifestSig.length, 64, 'Manifest HMAC signature must be 64-char hex');

  // Verify archiver Store-mode ZIP assembly emits real PK\x03\x04 ZIP header & content
  const chunks: Buffer[] = [];
  const sink = new PassThrough();
  sink.on('data', (chunk) => chunks.push(Buffer.from(chunk)));

  const archive = archiver('zip', { zlib: { level: 0 } });
  const done = new Promise<void>((resolve, reject) => {
    sink.on('end', resolve);
    archive.on('error', reject);
  });

  archive.pipe(sink);
  archive.append(Buffer.from('mock-jpeg-bytes-12345', 'utf8'), { name: 'Haldi/IMG_0001.jpg' });
  archive.append(Buffer.from('mock-jpeg-bytes-67890', 'utf8'), { name: 'Haldi/IMG_0002.jpg' });
  await archive.finalize();
  await done;

  const zipBuf = Buffer.concat(chunks);
  assert(zipBuf.length > 100, 'Generated Store-mode ZIP buffer should be non-empty');
  assert.strictEqual(zipBuf[0], 0x50, 'ZIP magic byte 0 should be P');
  assert.strictEqual(zipBuf[1], 0x4b, 'ZIP magic byte 1 should be K');
  assert.strictEqual(zipBuf[2], 0x03, 'ZIP magic byte 2 should be 0x03');
  assert.strictEqual(zipBuf[3], 0x04, 'ZIP magic byte 3 should be 0x04');

  console.log('ALL GATEWAY SMOKE TESTS PASSED!');
}

runSmokeTests().catch((err) => {
  console.error('GATEWAY SMOKE TEST FAILED:', err);
  process.exit(1);
});
