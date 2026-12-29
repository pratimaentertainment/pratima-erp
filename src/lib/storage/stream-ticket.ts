import crypto from 'crypto';

export type StreamTicketMode = 'single' | 'zip';

export interface StreamTicketPayload {
  v: 1;
  selectionId: string;
  tenantId: string;
  mode: StreamTicketMode;
  itemId?: string;
  part?: number;
  batchSize?: number;
  iat: number;
  exp: number;
  jti: string;
}

export interface SignStreamTicketInput {
  selectionId: string;
  tenantId: string;
  mode: StreamTicketMode;
  itemId?: string;
  part?: number;
  batchSize?: number;
  ttlSeconds?: number;
  nowMs?: number;
}

const MIN_GATEWAY_SECRET_LENGTH = 32;
const DEFAULT_TICKET_TTL_SECONDS = 600;
const MAX_TICKET_TTL_SECONDS = 900;

export function isValidGatewaySecret(secret: string | null | undefined): secret is string {
  return typeof secret === 'string' && secret.trim().length >= MIN_GATEWAY_SECRET_LENGTH;
}

export function resolveStreamGatewaySecret(
  env: Record<string, string | undefined> = process.env
): string | null {
  const raw = env.STREAM_GATEWAY_SECRET;
  if (!isValidGatewaySecret(raw)) {
    return null;
  }
  return raw.trim();
}

export function normalizeStreamGatewayUrl(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]');

    if (!isHttps && !isLocalHttp) {
      return null;
    }

    // Preserve origin + optional base pathname without trailing slash
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : '';
    return `${parsed.origin}${path}`;
  } catch {
    return null;
  }
}

export function isDriveStreamGatewayConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(
    normalizeStreamGatewayUrl(env.STREAM_GATEWAY_URL) && resolveStreamGatewaySecret(env)
  );
}

export function signStreamTicket(input: SignStreamTicketInput, secret: string): string {
  if (!isValidGatewaySecret(secret)) {
    throw new Error('STREAM_GATEWAY_SECRET must be at least 32 characters.');
  }
  if (!input.selectionId || !input.tenantId) {
    throw new Error('selectionId and tenantId are required for stream ticket.');
  }
  if (input.mode === 'single' && (!input.itemId || !input.itemId.trim())) {
    throw new Error('itemId is required for single-file stream ticket.');
  }

  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  const requestedTtl = Number.isFinite(input.ttlSeconds)
    ? Math.floor(input.ttlSeconds as number)
    : DEFAULT_TICKET_TTL_SECONDS;
  const ttl = Math.max(1, Math.min(MAX_TICKET_TTL_SECONDS, requestedTtl));

  const payload: StreamTicketPayload = {
    v: 1,
    selectionId: input.selectionId.trim(),
    tenantId: input.tenantId.trim(),
    mode: input.mode,
    ...(input.itemId ? { itemId: input.itemId.trim() } : {}),
    ...(typeof input.part === 'number' && Number.isInteger(input.part) && input.part >= 1
      ? { part: input.part }
      : {}),
    ...(typeof input.batchSize === 'number' &&
    Number.isInteger(input.batchSize) &&
    input.batchSize >= 1
      ? { batchSize: input.batchSize }
      : {}),
    iat: nowSec,
    exp: nowSec + ttl,
    jti: crypto.randomBytes(12).toString('hex'),
  };

  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', secret.trim())
    .update(bodyB64, 'utf8')
    .digest('base64url');

  return `${bodyB64}.${sigB64}`;
}

export function verifyStreamTicket(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): { valid: true; payload: StreamTicketPayload } | { valid: false; error: string } {
  if (!isValidGatewaySecret(secret)) {
    return { valid: false, error: 'Invalid gateway secret configuration.' };
  }
  if (typeof token !== 'string' || !token.includes('.')) {
    return { valid: false, error: 'Malformed stream ticket.' };
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, error: 'Invalid stream ticket format.' };
  }

  const [bodyB64, sigB64] = parts;
  const expectedSigB64 = crypto
    .createHmac('sha256', secret.trim())
    .update(bodyB64, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, error: 'Invalid stream ticket signature.' };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, error: 'Corrupt stream ticket payload.' };
  }

  if (
    !parsed ||
    parsed.v !== 1 ||
    typeof parsed.selectionId !== 'string' ||
    !parsed.selectionId ||
    typeof parsed.tenantId !== 'string' ||
    !parsed.tenantId ||
    (parsed.mode !== 'single' && parsed.mode !== 'zip') ||
    typeof parsed.iat !== 'number' ||
    typeof parsed.exp !== 'number' ||
    typeof parsed.jti !== 'string'
  ) {
    return { valid: false, error: 'Incomplete stream ticket payload.' };
  }

  if (parsed.mode === 'single' && (typeof parsed.itemId !== 'string' || !parsed.itemId)) {
    return { valid: false, error: 'Single-file stream ticket missing itemId.' };
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (parsed.exp < nowSec) {
    return { valid: false, error: 'Stream ticket has expired.' };
  }

  return { valid: true, payload: parsed as StreamTicketPayload };
}

export function signGatewayManifestRequest(
  bodyString: string,
  timestampSec: number,
  secret: string
): string {
  if (!isValidGatewaySecret(secret)) {
    throw new Error('STREAM_GATEWAY_SECRET must be at least 32 characters.');
  }
  return crypto
    .createHmac('sha256', secret.trim())
    .update(`${timestampSec}.${bodyString}`, 'utf8')
    .digest('hex');
}

export function verifyGatewayManifestRequest(
  bodyString: string,
  timestampHeader: string | null | undefined,
  signatureHeader: string | null | undefined,
  secret: string,
  nowMs: number = Date.now(),
  maxSkewSeconds: number = 120
): boolean {
  if (!isValidGatewaySecret(secret)) return false;
  if (!timestampHeader || !signatureHeader) return false;

  const ts = Number(timestampHeader.trim());
  if (!Number.isInteger(ts) || ts <= 0) return false;

  const nowSec = Math.floor(nowMs / 1000);
  if (Math.abs(nowSec - ts) > maxSkewSeconds) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', secret.trim())
    .update(`${ts}.${bodyString}`, 'utf8')
    .digest('hex');

  const actualBuf = Buffer.from(signatureHeader.trim().toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8');

  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function buildStreamGatewayDownloadUrl(params: {
  gatewayBaseUrl: string;
  mode: StreamTicketMode;
  ticket: string;
}): string {
  const normalizedBase = normalizeStreamGatewayUrl(params.gatewayBaseUrl);
  if (!normalizedBase) {
    throw new Error('Invalid STREAM_GATEWAY_URL.');
  }
  if (!params.ticket || !params.ticket.trim()) {
    throw new Error('Stream ticket is required.');
  }

  const endpoint = params.mode === 'single' ? '/v1/file' : '/v1/zip';
  const url = new URL(`${normalizedBase}${endpoint}`);
  url.searchParams.set('ticket', params.ticket.trim());
  return url.toString();
}
