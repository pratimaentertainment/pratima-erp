export const DERIVATIVE_SUBFOLDERS = {
  originals: 'originals',
  preview: 'preview',
  watermarked: 'watermarked',
} as const;

export type DerivativeFolderKind = keyof typeof DERIVATIVE_SUBFOLDERS;

const NON_DECODABLE_EXTENSIONS = new Set([
  'mp4',
  'mov',
  'avi',
  'mkv',
  'webm',
  'm4v',
  'mts',
  'm2ts',
  'pdf',
  'zip',
  'rar',
  'xmp',
  'cr2',
  'cr3',
  'nef',
  'arw',
  'dng',
  'raf',
  'orf',
  'rw2',
  'pef',
  'srw',
  'svg',
]);

const DECODABLE_IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'bmp',
  'gif',
  'avif',
  'jfif',
]);

export function getLowercaseExtension(filename: string | null | undefined): string {
  const clean = String(filename || '').trim().split(/[?#]/)[0];
  const lastDot = clean.lastIndexOf('.');
  if (lastDot < 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot + 1).toLowerCase();
}

/**
 * Checks whether a file is a browser-decodable raster image suitable for client Canvas derivatives.
 * Cleanly rejects videos, PDFs, SVG vectors, and camera RAW files (CR2/CR3/NEF/ARW/DNG).
 */
export function isImageMimeOrName(
  mimeType?: string | null,
  filename?: string | null
): boolean {
  const ext = getLowercaseExtension(filename);
  if (ext && NON_DECODABLE_EXTENSIONS.has(ext)) {
    return false;
  }

  const mime = String(mimeType || '').trim().toLowerCase();
  if (mime) {
    if (
      mime.startsWith('video/') ||
      mime.startsWith('audio/') ||
      mime === 'application/pdf' ||
      mime === 'image/svg+xml' ||
      mime.includes('raw') ||
      mime.includes('adobe-dng')
    ) {
      return false;
    }
    if (
      mime === 'image/jpeg' ||
      mime === 'image/jpg' ||
      mime === 'image/png' ||
      mime === 'image/webp' ||
      mime === 'image/avif' ||
      mime === 'image/bmp' ||
      mime === 'image/gif'
    ) {
      return true;
    }
  }

  return Boolean(ext && DECODABLE_IMAGE_EXTENSIONS.has(ext));
}

/**
 * Scales dimensions so the longest edge is capped at `maxDimension`, preserving aspect ratio
 * and never upscaling smaller images.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension = 1600
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Width and height must be positive finite numbers.');
  }
  if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
    throw new Error('maxDimension must be a positive finite number.');
  }

  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  }

  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function sanitizePathSegment(segment: string): string {
  return segment
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .trim();
}

/**
 * Builds a sanitized derivative filename (e.g. `IMG_0001_preview.webp`).
 */
export function buildDerivativeFilename(
  originalName: string,
  kind: 'preview' | 'watermarked',
  ext: 'webp' | 'jpg' = 'webp'
): string {
  const leaf = String(originalName || '').split(/[/\\]/).pop() || 'photo';
  const dotIdx = leaf.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? leaf.slice(0, dotIdx) : leaf;
  const safeBase = sanitizePathSegment(rawBase).replace(/_+$/, '') || 'photo';
  const suffix = kind === 'preview' ? 'preview' : 'watermarked';
  return `${safeBase}_${suffix}.${ext}`;
}

/**
 * Builds a normalized S3/R2 object key inside `originals/`, `preview/`, or `watermarked/`
 * while blocking directory traversal segments (`..`) and duplicate slashes.
 */
export function buildDerivativeObjectKey(
  basePrefix: string,
  kind: DerivativeFolderKind,
  filename: string
): string {
  const rawSegments = String(basePrefix || '').split(/[/\\]/);
  const cleanPrefixSegments: string[] = [];

  for (const seg of rawSegments) {
    const trimmed = seg.trim();
    if (!trimmed || trimmed === '.') continue;
    if (trimmed === '..') {
      throw new Error('Invalid object prefix: path traversal segments are forbidden.');
    }
    const safeSeg = sanitizePathSegment(trimmed);
    if (!safeSeg) continue;
    cleanPrefixSegments.push(safeSeg);
  }

  const rawLeaf = String(filename || '').trim();
  if (rawLeaf.includes('..') || rawLeaf.includes('/') || rawLeaf.includes('\\')) {
    throw new Error('Invalid filename: path separators and traversal segments are forbidden.');
  }
  const safeLeaf = sanitizePathSegment(rawLeaf);
  if (!safeLeaf) {
    throw new Error('Filename cannot be empty.');
  }

  const subfolder = DERIVATIVE_SUBFOLDERS[kind];
  return [...cleanPrefixSegments, subfolder, safeLeaf].join('/');
}

/**
 * Determines whether clean unwatermarked `preview/` derivative URLs can be exposed
 * in the client selection/delivery gallery response.
 */
export function canExposeCleanPreview(params: {
  applyWatermark: boolean;
  balanceDue: number;
  hasPreviewDerivative: boolean;
}): boolean {
  if (!params.hasPreviewDerivative) {
    return false;
  }
  return !params.applyWatermark || Number(params.balanceDue || 0) <= 0;
}

/**
 * Determines whether the direct Google Drive `originals/` folder link can be exposed
 * to the client portal. All four gates must pass strictly.
 */
export function canExposeOriginalDriveFolder(params: {
  balanceDue: number;
  allowDownloads: boolean;
  driveOriginalsShared: boolean;
  hasOriginalsFolderId: boolean;
}): boolean {
  return Boolean(
    params.hasOriginalsFolderId &&
      params.driveOriginalsShared &&
      params.allowDownloads &&
      Number(params.balanceDue || 0) <= 0
  );
}
