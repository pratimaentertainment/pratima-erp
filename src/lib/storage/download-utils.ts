/**
 * Pure storage download & URL normalization helpers shared between
 * BYOS server actions, Client Portal download flows, and unit tests.
 */

export interface R2UrlCredentials {
  accountId?: string | null;
  bucket?: string | null;
  publicUrl?: string | null;
  cdnUrl?: string | null;
}

export interface S3UrlCredentials {
  bucket?: string | null;
  region?: string | null;
  endpoint?: string | null;
  publicUrl?: string | null;
  cdnUrl?: string | null;
}

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,128}$/;

const FORBIDDEN_DOWNLOAD_MIME_PREFIXES = [
  'text/html',
  'application/xhtml+xml',
  'application/json',
  'application/xml',
  'text/xml',
  'text/plain',
];

const BROKEN_OR_MOCK_URL_PATTERNS = [
  's3.auto.amazonaws.com',
  'byos-simulated-cloud.pratimaerp.com',
  'storage.googleapis.com/pratima-erp-vaults',
];

/**
 * Validates that a candidate string is a real Google Drive file/folder ID
 * and not a synthetic placeholder (e.g. "gdrive-...") or URL path.
 */
export function isValidDriveFileId(value: string | null | undefined): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || /^gdrive-/i.test(trimmed)) return false;
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('?') || trimmed.includes(' ')) {
    return false;
  }
  return DRIVE_ID_REGEX.test(trimmed);
}

/**
 * Pure Google Drive ID extractor usable in both browser and server bundles
 * without importing googleapis.
 */
export function extractDriveFileIdPure(urlOrId: string | null | undefined): string | null {
  if (!urlOrId || typeof urlOrId !== 'string') return null;
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;

  if (isValidDriveFileId(trimmed)) {
    return trimmed;
  }

  const dMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]{10,128})/);
  if (dMatch?.[1] && isValidDriveFileId(dMatch[1])) {
    return dMatch[1];
  }

  const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,128})/);
  if (idMatch?.[1] && isValidDriveFileId(idMatch[1])) {
    return idMatch[1];
  }

  return null;
}

/**
 * Builds the direct-download URL for a Google Drive file.
 * Designed for direct browser navigation / anchor downloads (`target="_blank"`),
 * avoiding server byte-proxying while delivering the original file instead of a thumbnail.
 */
export function buildDriveDirectDownloadUrl(fileId: string): string {
  const cleanId = (fileId || '').trim();
  if (!isValidDriveFileId(cleanId)) {
    throw new Error('Invalid Google Drive file ID.');
  }
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(cleanId)}`;
}

/**
 * Builds canonical storage reference URL for Cloudflare R2 without ever
 * generating invalid `*.s3.auto.amazonaws.com` or guessed `*.r2.dev` hostnames.
 */
export function buildR2StorageUrl(credentials: R2UrlCredentials, objectKey: string): string {
  const cleanKey = (objectKey || '').replace(/^\/+/, '');
  const customBase = (credentials.publicUrl || credentials.cdnUrl || '').trim();

  if (customBase && /^https?:\/\//i.test(customBase)) {
    return `${customBase.replace(/\/+$/, '')}/${cleanKey}`;
  }

  const accountId = (credentials.accountId || '').trim();
  const bucket = (credentials.bucket || '').trim();
  if (!accountId || !bucket) {
    throw new Error('Cloudflare R2 accountId and bucket are required to build object URL.');
  }

  return `https://${accountId}.r2.cloudflarestorage.com/${bucket}/${cleanKey}`;
}

/**
 * Builds canonical storage reference URL for AWS S3 or S3-compatible providers.
 */
export function buildS3StorageUrl(credentials: S3UrlCredentials, objectKey: string): string {
  const cleanKey = (objectKey || '').replace(/^\/+/, '');
  const customBase = (credentials.publicUrl || credentials.cdnUrl || '').trim();

  if (customBase && /^https?:\/\//i.test(customBase)) {
    return `${customBase.replace(/\/+$/, '')}/${cleanKey}`;
  }

  const bucket = (credentials.bucket || '').trim();
  if (!bucket) {
    throw new Error('S3 bucket name is required to build object URL.');
  }

  const endpoint = (credentials.endpoint || '').trim();
  if (endpoint && /^https?:\/\//i.test(endpoint)) {
    return `${endpoint.replace(/\/+$/, '')}/${bucket}/${cleanKey}`;
  }

  const region = (credentials.region || 'ap-south-1').trim() || 'ap-south-1';
  return `https://${bucket}.s3.${region}.amazonaws.com/${cleanKey}`;
}

/**
 * Detects known broken or simulated placeholder URLs from legacy code paths.
 */
export function isLegacyPlaceholderOrBrokenUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const lower = url.toLowerCase();
  return BROKEN_OR_MOCK_URL_PATTERNS.some((pattern) => lower.includes(pattern));
}

/**
 * Sanitizes filenames for ZIP archiving and Content-Disposition headers.
 * Strips directory traversal segments, control characters, and reserved characters.
 */
export function sanitizeDownloadFilename(
  filename: string | null | undefined,
  fallbackIndex = 1,
  defaultExt = 'jpg'
): string {
  const raw = (filename || '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .split(/[/\\]/)
    .pop() || '';

  const cleaned = raw
    .replace(/\.\./g, '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 180);

  if (!cleaned) {
    return `photo-${fallbackIndex}.${defaultExt}`;
  }

  // Ensure an extension exists if the sanitized name has none
  if (!/\.[a-zA-Z0-9]{1,10}$/.test(cleaned)) {
    return `${cleaned}.${defaultExt}`;
  }

  return cleaned;
}

/**
 * Ensures unique ZIP entry names across case-insensitive filesystems.
 * Mutates `usedLowercaseNames` in place for O(1) collision checking.
 */
export function deduplicateFilename(filename: string, usedLowercaseNames: Set<string>): string {
  const normalized = sanitizeDownloadFilename(filename);
  const dotIdx = normalized.lastIndexOf('.');
  const base = dotIdx > 0 ? normalized.slice(0, dotIdx) : normalized;
  const ext = dotIdx > 0 ? normalized.slice(dotIdx) : '';

  let candidate = normalized;
  let counter = 1;
  while (usedLowercaseNames.has(candidate.toLowerCase())) {
    candidate = `${base} (${counter})${ext}`;
    counter++;
  }

  usedLowercaseNames.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Rejects error-page or API-error MIME types so HTML/XML error responses
 * are never silently bundled into a client ZIP file.
 */
export function isForbiddenDownloadContentType(contentType: string | null | undefined): boolean {
  if (!contentType) return false;
  const normalized = contentType.split(';')[0]?.trim().toLowerCase() || '';
  if (!normalized) return false;
  return FORBIDDEN_DOWNLOAD_MIME_PREFIXES.some((prefix) => normalized === prefix || normalized.startsWith(prefix));
}

export interface ZipBatchEvaluationInput {
  totalAttempted: number;
  addedCount: number;
  failedCount: number;
  skippedDriveCount: number;
}

export interface ZipBatchEvaluationResult {
  canSaveZip: boolean;
  status: 'SUCCESS' | 'PARTIAL' | 'EMPTY_FAILED' | 'DRIVE_ONLY';
  message: string;
}

/**
 * Evaluates a bulk ZIP download batch BEFORE calling JSZip.generateAsync,
 * preventing empty (~1 KB) ZIP files from ever being saved by the client.
 */
export function evaluateZipBatchResult(input: ZipBatchEvaluationInput): ZipBatchEvaluationResult {
  const { totalAttempted, addedCount, failedCount, skippedDriveCount } = input;

  if (addedCount === 0) {
    if (skippedDriveCount > 0 && totalAttempted === 0) {
      return {
        canSaveZip: false,
        status: 'DRIVE_ONLY',
        message:
          'Google Drive photos cannot be bundled into a single ZIP in-browser due to Drive CORS restrictions. Please download photos individually or configure Cloudflare R2 / AWS S3 for 1-click ZIP downloads.',
      };
    }

    return {
      canSaveZip: false,
      status: 'EMPTY_FAILED',
      message:
        'No photos could be downloaded from cloud storage (all requests failed or returned empty/invalid files). Please check storage permissions or try single-photo downloads.',
    };
  }

  if (failedCount > 0 || skippedDriveCount > 0) {
    const parts: string[] = [`Downloaded ${addedCount} photos into ZIP`];
    if (skippedDriveCount > 0) {
      parts.push(`${skippedDriveCount} Google Drive photos skipped (download individually)`);
    }
    if (failedCount > 0) {
      parts.push(`${failedCount} failed`);
    }
    return {
      canSaveZip: true,
      status: 'PARTIAL',
      message: `${parts.join('; ')}.`,
    };
  }

  return {
    canSaveZip: true,
    status: 'SUCCESS',
    message: `ZIP downloaded with ${addedCount} original high-res photos!`,
  };
}
