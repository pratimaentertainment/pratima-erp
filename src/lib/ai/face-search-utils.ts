import crypto from 'crypto';

/**
 * Comfortably below AWS Rekognition's 5 MB raw-bytes per-request limit.
 */
export const MAX_REKOGNITION_IMAGE_BYTES = 4_500_000;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COLLECTION_SANITIZE_REGEX = /[^a-zA-Z0-9_.\-]/g;

export type SupportedFaceImageMime = 'image/jpeg' | 'image/png';

export interface FaceImageBufferInspection {
  supported: boolean;
  mimeType: SupportedFaceImageMime | null;
  isWebP: boolean;
  tooLarge: boolean;
  byteLength: number;
  reason?: string;
}

/**
 * Builds a sanitized, unique AWS Rekognition collection ID scoped to tenant + selection.
 * Output matches `[a-zA-Z0-9_.-]{1,255}`.
 */
export function buildFaceCollectionId(params: {
  envPrefix?: string;
  tenantId: string;
  selectionId: string;
}): string {
  const prefix = (params.envPrefix || 'framiq')
    .trim()
    .replace(COLLECTION_SANITIZE_REGEX, '_')
    .slice(0, 32);
  const tenantPart = String(params.tenantId || '')
    .trim()
    .replace(COLLECTION_SANITIZE_REGEX, '_');
  const selectionPart = String(params.selectionId || '')
    .trim()
    .replace(COLLECTION_SANITIZE_REGEX, '_');

  if (!tenantPart || !selectionPart) {
    throw new Error('tenantId and selectionId are required to build a collection ID.');
  }

  const combined = `${prefix || 'framiq'}_${tenantPart}_${selectionPart}`.replace(/_+/g, '_');
  return combined.slice(0, 255);
}

/**
 * Inspects image magic bytes ONLY (ignores filenames/extensions) to distinguish JPEG, PNG, WebP, etc.
 */
export function inspectFaceImageBuffer(buffer: Buffer | Uint8Array | null | undefined): FaceImageBufferInspection {
  if (!buffer || buffer.byteLength === 0) {
    return {
      supported: false,
      mimeType: null,
      isWebP: false,
      tooLarge: false,
      byteLength: 0,
      reason: 'Image buffer is empty.',
    };
  }

  if (buffer.byteLength > MAX_REKOGNITION_IMAGE_BYTES) {
    return {
      supported: false,
      mimeType: null,
      isWebP: false,
      tooLarge: true,
      byteLength: buffer.byteLength,
      reason: `Image exceeds ${MAX_REKOGNITION_IMAGE_BYTES} bytes limit.`,
    };
  }

  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  // JPEG magic: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return {
      supported: true,
      mimeType: 'image/jpeg',
      isWebP: false,
      tooLarge: false,
      byteLength: bytes.byteLength,
    };
  }

  // PNG magic: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return {
      supported: true,
      mimeType: 'image/png',
      isWebP: false,
      tooLarge: false,
      byteLength: bytes.byteLength,
    };
  }

  // WebP magic: RIFF....WEBP
  const isWebP =
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50; // P

  if (isWebP) {
    return {
      supported: false,
      mimeType: null,
      isWebP: true,
      tooLarge: false,
      byteLength: bytes.byteLength,
      reason: 'WebP format is not directly accepted by AWS Rekognition; JPEG or PNG required.',
    };
  }

  return {
    supported: false,
    mimeType: null,
    isWebP: false,
    tooLarge: false,
    byteLength: bytes.byteLength,
    reason: 'Unsupported image signature. Only JPEG and PNG images are accepted.',
  };
}

/**
 * Pure magic-byte validator returning `'image/jpeg' | 'image/png' | null`.
 */
export function detectSupportedFaceImageFormat(
  buffer: Buffer | Uint8Array | null | undefined
): SupportedFaceImageMime | null {
  const inspected = inspectFaceImageBuffer(buffer);
  return inspected.supported ? inspected.mimeType : null;
}

/**
 * Strictly decodes a `data:image/jpeg;base64,...` or `data:image/png;base64,...` URL
 * and validates decoded magic bytes + byte limit.
 */
export function parseDataUrlToBuffer(
  dataUrl: string | null | undefined
):
  | { ok: true; buffer: Buffer; mimeType: SupportedFaceImageMime }
  | { ok: false; reason: string } {
  if (typeof dataUrl !== 'string') {
    return { ok: false, reason: 'Image data URL must be a string.' };
  }

  const trimmed = dataUrl.trim();
  const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      reason: 'Only base64 JPEG or PNG image data URLs are accepted.',
    };
  }

  const declaredMime = match[1].toLowerCase() as SupportedFaceImageMime;
  const b64Clean = match[2].replace(/\s+/g, '');
  if (!b64Clean || b64Clean.length < 16) {
    return { ok: false, reason: 'Image payload is empty or invalid base64.' };
  }

  const estimatedBytes = Math.floor((b64Clean.length * 3) / 4);
  if (estimatedBytes > MAX_REKOGNITION_IMAGE_BYTES + 128) {
    return {
      ok: false,
      reason: `Decoded image exceeds ${MAX_REKOGNITION_IMAGE_BYTES} bytes limit.`,
    };
  }

  const buffer = Buffer.from(b64Clean, 'base64');
  const detected = detectSupportedFaceImageFormat(buffer);
  if (!detected) {
    return {
      ok: false,
      reason: 'Decoded bytes do not match a valid JPEG/PNG image within size limits.',
    };
  }

  if (detected !== declaredMime) {
    return {
      ok: false,
      reason: 'Declared MIME type does not match actual image magic bytes.',
    };
  }

  return { ok: true, buffer, mimeType: detected };
}

function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

export function formatAwsAmzDate(date: Date = new Date()): string {
  const yyyy = String(date.getUTCFullYear());
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}T${hh}${min}${ss}Z`;
}

export interface BuildAwsSigV4HeadersInput {
  service?: string;
  region: string;
  host: string;
  target: string;
  payload: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string | null;
  amzDate?: string;
  contentType?: string;
  canonicalUri?: string;
}

/**
 * Generates AWS Signature Version 4 signed headers for JSON RPC AWS services
 * (default `rekognition`, `application/x-amz-json-1.1`) using native Node `crypto`.
 */
export function buildAwsSigV4Headers(
  input: BuildAwsSigV4HeadersInput
): Record<string, string> {
  const service = (input.service || 'rekognition').trim();
  const region = input.region.trim();
  const host = input.host.trim();
  const target = input.target.trim();
  const accessKeyId = input.accessKeyId.trim();
  const secretAccessKey = input.secretAccessKey.trim();
  const sessionToken = input.sessionToken ? input.sessionToken.trim() : undefined;
  const contentType = input.contentType || 'application/x-amz-json-1.1';
  const canonicalUri = input.canonicalUri || '/';
  const amzDate = (input.amzDate || formatAwsAmzDate()).trim();
  const dateStamp = amzDate.slice(0, 8);

  if (!region || !host || !target || !accessKeyId || !secretAccessKey || amzDate.length !== 16) {
    throw new Error('Missing required AWS SigV4 signing parameters.');
  }

  const payloadHash = sha256Hex(Buffer.from(input.payload || '', 'utf8'));

  const canonicalHeadersList: Array<[string, string]> = [
    ['content-type', contentType],
    ['host', host],
    ['x-amz-content-sha256', payloadHash],
    ['x-amz-date', amzDate],
    ...(sessionToken ? ([['x-amz-security-token', sessionToken]] as Array<[string, string]>) : []),
    ['x-amz-target', target],
  ];
  canonicalHeadersList.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = canonicalHeadersList.map(([k, v]) => `${k}:${v}\n`).join('');
  const signedHeaders = canonicalHeadersList.map(([k]) => k).join(';');

  const canonicalRequest = [
    'POST',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    Host: host,
    'Content-Type': contentType,
    'X-Amz-Target': target,
    'X-Amz-Date': amzDate,
    'X-Amz-Content-Sha256': payloadHash,
    ...(sessionToken ? { 'X-Amz-Security-Token': sessionToken } : {}),
    Authorization: authorization,
  };
}

export interface GuestFaceSearchRateLimitInput {
  lastAttemptAt: Date | string | null | undefined;
  windowStart: Date | string | null | undefined;
  attemptCount: number;
  maxAttemptsPerWindow?: number;
  windowMs?: number;
  now?: Date | number;
}

export interface GuestFaceSearchRateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  nextAttemptCount: number;
  nextWindowStart: Date;
}

/**
 * Serverless-safe DB-backed rate limiter for guest selfie searches (default: 5 / hour).
 */
export function canAttemptGuestFaceSearch(
  input: GuestFaceSearchRateLimitInput
): GuestFaceSearchRateLimitResult {
  const maxAttempts = input.maxAttemptsPerWindow ?? 5;
  const windowMs = input.windowMs ?? 3_600_000;
  const nowMs =
    input.now instanceof Date
      ? input.now.getTime()
      : typeof input.now === 'number'
      ? input.now
      : Date.now();
  const nowDate = new Date(nowMs);

  const windowStartMs = input.windowStart
    ? input.windowStart instanceof Date
      ? input.windowStart.getTime()
      : new Date(input.windowStart).getTime()
    : NaN;

  const currentCount = Number.isInteger(input.attemptCount) && input.attemptCount >= 0
    ? input.attemptCount
    : 0;

  if (!Number.isFinite(windowStartMs) || nowMs - windowStartMs >= windowMs) {
    return {
      allowed: true,
      retryAfterSeconds: 0,
      nextAttemptCount: 1,
      nextWindowStart: nowDate,
    };
  }

  if (currentCount >= maxAttempts) {
    const remainingMs = Math.max(1000, windowStartMs + windowMs - nowMs);
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(remainingMs / 1000),
      nextAttemptCount: currentCount,
      nextWindowStart: new Date(windowStartMs),
    };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    nextAttemptCount: currentCount + 1,
    nextWindowStart: new Date(windowStartMs),
  };
}

export interface RawFaceMatchCandidate {
  photoId: string;
  photoSource: string;
  similarity: number;
  providerFaceId?: string | null;
}

export interface DeduplicatedFaceMatch {
  photoId: string;
  photoSource: string;
  similarity: number;
  providerFaceId: string | null;
}

/**
 * Deduplicates matched face candidates by `photoId`, keeps the highest similarity score,
 * filters out candidates strictly below `minSimilarity`, and sorts highest similarity first.
 */
export function dedupeBestFaceMatches(
  rawMatches: readonly RawFaceMatchCandidate[],
  minSimilarity = 85
): DeduplicatedFaceMatch[] {
  const bestByPhoto = new Map<string, DeduplicatedFaceMatch>();

  for (const item of rawMatches || []) {
    const photoId = String(item?.photoId || '').trim();
    const photoSource = String(item?.photoSource || '').trim();
    const similarity = Number(item?.similarity);

    if (!photoId || !photoSource || !Number.isFinite(similarity) || similarity < minSimilarity) {
      continue;
    }

    const existing = bestByPhoto.get(photoId);
    if (!existing || similarity > existing.similarity) {
      bestByPhoto.set(photoId, {
        photoId,
        photoSource,
        similarity: Number(similarity.toFixed(2)),
        providerFaceId: item.providerFaceId ? String(item.providerFaceId) : null,
      });
    }
  }

  return Array.from(bestByPhoto.values()).sort((a, b) => b.similarity - a.similarity);
}

export function generateGuestMatchToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashMatchToken(rawToken: string): string {
  return crypto.createHash('sha256').update(String(rawToken || ''), 'utf8').digest('hex');
}

export function timingSafeMatchTokenEquals(
  rawToken: string | null | undefined,
  storedHash: string | null | undefined
): boolean {
  const token = String(rawToken || '').trim();
  const expected = String(storedHash || '').trim().toLowerCase();
  if (!token || !expected) {
    return false;
  }

  const candidateHash = hashMatchToken(token).toLowerCase();
  const actualBuf = Buffer.from(candidateHash, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function extractSafeEventQuerySelectionId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!UUID_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Fail-closed filter guaranteeing only photo IDs present in THIS guest's
 * verified `GuestPhotoMatch` set survive.
 */
export function intersectMatchedPhotoIdsForGuest(
  requestedIds: readonly string[],
  matchedPhotoIdsSet: ReadonlySet<string>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawId of requestedIds || []) {
    const clean = String(rawId || '').trim();
    if (!clean || seen.has(clean)) continue;
    if (matchedPhotoIdsSet.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }

  return result;
}
