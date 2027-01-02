import crypto from 'crypto';

export const MAX_PIN_FAILED_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 15 * 60 * 1000;
export const SELECTION_UNLOCK_COOKIE_PREFIX = 'framiq_sel_unlock_';
export const DEFAULT_SELECTION_COOKIE_TTL_MS = 12 * 60 * 60 * 1000;

export const DEFAULT_DEADLINE_POLICY_NOTE =
  'Please complete your selection before the deadline. If selection is not received in time, the studio will curate and proceed with editing/album work per studio policy.';

export type DeadlineUrgencyLevel =
  | 'NONE'
  | 'SUBMITTED'
  | 'EXPIRED'
  | 'URGENT_24H'
  | 'SOON_72H'
  | 'NORMAL';

export function resolveSelectionCookieSecret(
  env: Record<string, string | undefined> = process.env
): string | null {
  const candidates = [
    env.AUTH_SECRET,
    env.NEXTAUTH_SECRET,
    env.ENCRYPTION_SECRET_KEY,
    env.ENCRYPTION_KEY,
    env.STREAM_GATEWAY_SECRET,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length >= 16) {
      return candidate.trim();
    }
  }
  return null;
}

export function getSelectionUnlockCookieName(selectionId: string): string {
  const safeId = String(selectionId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `${SELECTION_UNLOCK_COOKIE_PREFIX}${safeId}`;
}

export function hashSelectionPinDigest(pinCode: string): string {
  return crypto.createHash('sha256').update(pinCode.trim(), 'utf8').digest('hex');
}

/**
 * Constant-time SHA-256 PIN comparison (safe on unequal lengths and avoids timing leaks).
 */
export function timingSafePinEquals(
  inputPin: string | null | undefined,
  storedPin: string | null | undefined
): boolean {
  const cleanInput = typeof inputPin === 'string' ? inputPin.trim() : '';
  const cleanStored = typeof storedPin === 'string' ? storedPin.trim() : '';
  if (!cleanInput || !cleanStored) {
    return false;
  }

  const inputDigest = crypto.createHash('sha256').update(cleanInput, 'utf8').digest();
  const storedDigest = crypto.createHash('sha256').update(cleanStored, 'utf8').digest();
  return crypto.timingSafeEqual(inputDigest, storedDigest);
}

/**
 * Evaluates DB-backed brute-force lockout state for selection PIN attempts.
 * When not currently locked, also computes the next failure state in case the attempt fails.
 */
export function evaluatePinAttemptLock(params: {
  failedAttempts: number;
  lockedUntil: Date | string | null | undefined;
  now?: number;
}): {
  isLocked: boolean;
  remainingMs: number;
  nextFailedAttempts: number;
  nextLockedUntil: Date | null;
} {
  const nowMs = typeof params.now === 'number' ? params.now : Date.now();
  const parsedLockedUntil =
    params.lockedUntil instanceof Date
      ? params.lockedUntil
      : typeof params.lockedUntil === 'string' && params.lockedUntil.trim()
      ? new Date(params.lockedUntil)
      : null;

  const lockedUntilMs =
    parsedLockedUntil && !Number.isNaN(parsedLockedUntil.getTime())
      ? parsedLockedUntil.getTime()
      : null;

  if (lockedUntilMs !== null && lockedUntilMs > nowMs) {
    return {
      isLocked: true,
      remainingMs: lockedUntilMs - nowMs,
      nextFailedAttempts: Math.max(0, Math.floor(params.failedAttempts || 0)),
      nextLockedUntil: new Date(lockedUntilMs),
    };
  }

  const baselineAttempts =
    lockedUntilMs !== null && lockedUntilMs <= nowMs
      ? 0
      : Math.max(0, Math.floor(params.failedAttempts || 0));
  const nextFailedAttempts = baselineAttempts + 1;
  const shouldLock = nextFailedAttempts >= MAX_PIN_FAILED_ATTEMPTS;

  return {
    isLocked: false,
    remainingMs: 0,
    nextFailedAttempts,
    nextLockedUntil: shouldLock ? new Date(nowMs + PIN_LOCKOUT_MS) : null,
  };
}

export interface SelectionUnlockCookiePayload {
  v: 1;
  selectionId: string;
  tenantId: string;
  pinDigest: string;
  expiresAt: number;
}

/**
 * Mints an HMAC-SHA256 signed token proving a client unlocked a specific PIN-protected gallery.
 * Changing `pinCode` invalidates `pinDigest`, automatically revoking old cookies.
 */
export function buildSignedSelectionUnlockCookieValue(params: {
  selectionId: string;
  tenantId: string;
  pinDigest: string;
  expiresAt: number;
  secret: string;
}): string {
  const payload: SelectionUnlockCookiePayload = {
    v: 1,
    selectionId: params.selectionId,
    tenantId: params.tenantId,
    pinDigest: params.pinDigest,
    expiresAt: params.expiresAt,
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', params.secret)
    .update(bodyB64, 'utf8')
    .digest('base64url');
  return `v1.${bodyB64}.${sigB64}`;
}

export function verifySignedSelectionUnlockCookieValue(
  cookieValue: string | null | undefined,
  params: {
    selectionId: string;
    tenantId: string;
    pinDigest: string;
    secret: string;
    now?: number;
  }
): { valid: boolean; reason?: string } {
  if (!cookieValue || typeof cookieValue !== 'string') {
    return { valid: false, reason: 'Missing unlock token.' };
  }
  if (!params.secret || params.secret.trim().length < 16) {
    return { valid: false, reason: 'Invalid signing secret.' };
  }

  const parts = cookieValue.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) {
    return { valid: false, reason: 'Malformed unlock token.' };
  }

  const [, bodyB64, sigB64] = parts;
  const expectedSigB64 = crypto
    .createHmac('sha256', params.secret)
    .update(bodyB64, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: 'Invalid unlock signature.' };
  }

  let parsed: Partial<SelectionUnlockCookiePayload>;
  try {
    parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, reason: 'Invalid unlock payload.' };
  }

  if (
    parsed.v !== 1 ||
    parsed.selectionId !== params.selectionId ||
    parsed.tenantId !== params.tenantId
  ) {
    return { valid: false, reason: 'Token scope mismatch.' };
  }

  const pinBufA = Buffer.from(String(parsed.pinDigest || ''), 'utf8');
  const pinBufB = Buffer.from(String(params.pinDigest || ''), 'utf8');
  if (pinBufA.length === 0 || pinBufA.length !== pinBufB.length || !crypto.timingSafeEqual(pinBufA, pinBufB)) {
    return { valid: false, reason: 'Gallery PIN has rotated.' };
  }

  const nowMs = typeof params.now === 'number' ? params.now : Date.now();
  if (typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= nowMs) {
    return { valid: false, reason: 'Unlock session expired.' };
  }

  return { valid: true };
}

/**
 * Escapes an RFC-4180 CSV cell and neutralizes Excel/Sheets formula injection
 * when leading characters start with `=`, `+`, `-`, `@`, `\t`, or `\r`.
 */
export function neutralizeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const trimmedLeading = str.replace(/^ +/, '');
  const startsDangerous =
    str.startsWith('\t') ||
    str.startsWith('\r') ||
    /^[=+\-@\t\r]/.test(trimmedLeading);

  const safeValue = startsDangerous ? `'${str}` : str;
  const escapedQuotes = safeValue.replace(/"/g, '""');
  return `"${escapedQuotes}"`;
}

/**
 * Enforces optional maxSelections ceiling while always permitting deselection.
 */
export function canSelectMorePhotos(params: {
  currentSelectedCount: number;
  maxSelections: number | null | undefined;
  targetIsSelected: boolean;
}): { allowed: boolean; reason?: string } {
  if (!params.targetIsSelected) {
    return { allowed: true };
  }
  if (params.maxSelections === null || params.maxSelections === undefined || params.maxSelections <= 0) {
    return { allowed: true };
  }
  if (params.currentSelectedCount >= params.maxSelections) {
    return {
      allowed: false,
      reason: `Maximum selection limit reached (${params.maxSelections} photos). Deselect a photo first to pick another.`,
    };
  }
  return { allowed: true };
}

export function getDeadlineUrgencyLevel(params: {
  deadline: Date | string | null | undefined;
  now?: number;
  isSubmitted?: boolean;
}): DeadlineUrgencyLevel {
  if (params.isSubmitted) {
    return 'SUBMITTED';
  }
  if (!params.deadline) {
    return 'NONE';
  }

  const targetMs =
    params.deadline instanceof Date ? params.deadline.getTime() : new Date(params.deadline).getTime();
  if (Number.isNaN(targetMs)) {
    return 'NONE';
  }

  const nowMs = typeof params.now === 'number' ? params.now : Date.now();
  const diff = targetMs - nowMs;

  if (diff <= 0) {
    return 'EXPIRED';
  }
  if (diff <= 24 * 60 * 60 * 1000) {
    return 'URGENT_24H';
  }
  if (diff <= 72 * 60 * 60 * 1000) {
    return 'SOON_72H';
  }
  return 'NORMAL';
}

export function chunkArray<T>(items: T[], chunkSize = 1000): T[][] {
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

export function generateRandomSelectionPin(length = 4): string {
  const safeLen = Math.max(4, Math.min(10, Math.floor(length)));
  let pin = '';
  for (let i = 0; i < safeLen; i++) {
    pin += String(crypto.randomInt(0, 10));
  }
  return pin;
}
