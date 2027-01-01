import crypto from 'crypto';

export const GUEST_DELIVERY_MODES = [
  'PAID_UNLOCK',
  'FREE_WATERMARKED',
  'FREE_ALL',
] as const;

export type GuestDeliveryMode = (typeof GUEST_DELIVERY_MODES)[number];

export const GUEST_ORDER_SCOPE = 'GUEST_MATCHED_ITEMS' as const;

export const GUEST_ORDER_STATUSES = [
  'PENDING',
  'AWAITING_VERIFICATION',
  'PAID',
  'FAILED',
  'REJECTED',
  'REFUNDED',
  'EXPIRED',
] as const;

export type GuestOrderStatus = (typeof GUEST_ORDER_STATUSES)[number];

export type GuestAssetVariant = 'watermarked' | 'preview' | 'original';

const UTR_REGEX = /^[A-Z0-9]{8,22}$/;
const RAZORPAY_TEST_KEY_REGEX = /^rzp_test_[A-Za-z0-9]{6,}$/;
const RAZORPAY_LIVE_KEY_REGEX = /^rzp_live_[A-Za-z0-9]{6,}$/;
const ITEM_ID_INVALID_REGEX = /[\s/\\]|(\.\.)/;

/**
 * Computes exact integer-paise total for guest photo purchases on the server.
 * Enforces positive integer item counts (1..500) and unit price >= 100 paise (₹1).
 */
export function computeGuestOrderTotalPaise(
  itemCount: number,
  unitPricePaise: number
): number {
  if (!Number.isInteger(itemCount) || itemCount < 1 || itemCount > 500) {
    throw new Error('itemCount must be an integer between 1 and 500.');
  }
  if (
    !Number.isInteger(unitPricePaise) ||
    unitPricePaise < 100 ||
    unitPricePaise > 10_000_000
  ) {
    throw new Error('unitPricePaise must be an integer between 100 and 10000000.');
  }

  const total = itemCount * unitPricePaise;
  if (!Number.isSafeInteger(total) || total <= 0) {
    throw new Error('Computed guest order total exceeds safe integer limits.');
  }
  return total;
}

/**
 * Timing-safe verification of tenant Razorpay checkout signature:
 * HMAC-SHA256("${orderId}|${paymentId}", keySecret)
 */
export function verifyTenantRazorpayPaymentSignature(params: {
  orderId: string | null | undefined;
  paymentId: string | null | undefined;
  signature: string | null | undefined;
  keySecret: string | null | undefined;
}): boolean {
  const orderId = String(params.orderId || '').trim();
  const paymentId = String(params.paymentId || '').trim();
  const signature = String(params.signature || '').trim().toLowerCase();
  const keySecret = String(params.keySecret || '').trim();

  if (!orderId || !paymentId || !signature || !keySecret) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`, 'utf8')
    .digest('hex')
    .toLowerCase();

  const actualBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Timing-safe verification of Razorpay webhook payload using exact raw body text.
 */
export function verifyTenantRazorpayWebhookSignature(params: {
  rawBody: string | null | undefined;
  signatureHeader: string | null | undefined;
  webhookSecret: string | null | undefined;
}): boolean {
  const rawBody = typeof params.rawBody === 'string' ? params.rawBody : '';
  const sig = String(params.signatureHeader || '').trim().toLowerCase();
  const secret = String(params.webhookSecret || '').trim();

  if (!rawBody || !sig || !secret) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('hex')
    .toLowerCase();

  const actualBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Normalizes and validates an Indian UPI UTR / transaction reference number (8..22 alphanumeric chars).
 */
export function normalizeUtrNumber(input: string | null | undefined): string | null {
  const cleaned = String(input || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!UTR_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Validates that a tenant's Razorpay Key ID matches TEST vs LIVE mode.
 */
export function isValidRazorpayKeyIdForMode(
  keyId: string | null | undefined,
  mode: 'TEST' | 'LIVE' | string
): boolean {
  const trimmed = String(keyId || '').trim();
  if (!trimmed) return false;
  if (mode === 'LIVE') {
    return RAZORPAY_LIVE_KEY_REGEX.test(trimmed);
  }
  if (mode === 'TEST') {
    return RAZORPAY_TEST_KEY_REGEX.test(trimmed);
  }
  return false;
}

export function generateGuestDownloadToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashDownloadToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function timingSafeTokenHashEquals(
  rawToken: string | null | undefined,
  storedHash: string | null | undefined
): boolean {
  const token = String(rawToken || '').trim();
  const expected = String(storedHash || '').trim().toLowerCase();
  if (!token || !expected) {
    return false;
  }

  const candidateHash = hashDownloadToken(token).toLowerCase();
  const actualBuf = Buffer.from(candidateHash, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

const ALLOWED_ORDER_TRANSITIONS: Record<string, Set<string>> = {
  PENDING: new Set(['PAID', 'FAILED', 'EXPIRED']),
  AWAITING_VERIFICATION: new Set(['PAID', 'REJECTED', 'FAILED', 'EXPIRED']),
  FAILED: new Set(['PENDING', 'PAID', 'AWAITING_VERIFICATION']),
  PAID: new Set(['REFUNDED']),
  REJECTED: new Set(),
  REFUNDED: new Set(),
  EXPIRED: new Set(),
};

export function canTransitionGuestOrderStatus(
  currentStatus: string | null | undefined,
  targetStatus: string | null | undefined
): boolean {
  const cur = String(currentStatus || '').trim().toUpperCase();
  const nxt = String(targetStatus || '').trim().toUpperCase();
  const allowed = ALLOWED_ORDER_TRANSITIONS[cur];
  return Boolean(allowed && allowed.has(nxt));
}

export interface ResolveAuthorizedGuestPhotoIdsInput {
  orderTenantId: string | null | undefined;
  requestTenantId: string | null | undefined;
  orderGuestLeadId: string | null | undefined;
  requestGuestLeadId: string | null | undefined;
  orderStatus: string | null | undefined;
  scopeType: string | null | undefined;
  accessExpiresAt: Date | string | null | undefined;
  downloadCount: number;
  maxDownloads: number;
  orderItemRefs: readonly string[];
  requestedPhotoIds: readonly string[];
  verifiedMatchedPhotoIds?: readonly string[] | null;
  now?: Date | number;
}

export interface ResolveAuthorizedGuestPhotoIdsResult {
  allowed: boolean;
  reason?: string;
  photoIds: string[];
  deniedPhotoIds: string[];
}

/**
 * Strict fail-closed per-guest, per-photo entitlement gatekeeper.
 * Enforces tenant isolation, GuestLead isolation, PAID state, GUEST_MATCHED_ITEMS scope,
 * non-expired access window, remaining download quota, and exact photo ID intersection.
 */
export function resolveAuthorizedGuestPhotoIds(
  input: ResolveAuthorizedGuestPhotoIdsInput
): ResolveAuthorizedGuestPhotoIdsResult {
  const orderTenantId = String(input.orderTenantId || '').trim();
  const requestTenantId = String(input.requestTenantId || '').trim();
  if (!orderTenantId || !requestTenantId || orderTenantId !== requestTenantId) {
    return {
      allowed: false,
      reason: 'Tenant mismatch on guest photo entitlement.',
      photoIds: [],
      deniedPhotoIds: [...(input.requestedPhotoIds || [])],
    };
  }

  const orderGuestLeadId = String(input.orderGuestLeadId || '').trim();
  const requestGuestLeadId = String(input.requestGuestLeadId || '').trim();
  if (!orderGuestLeadId || !requestGuestLeadId || orderGuestLeadId !== requestGuestLeadId) {
    return {
      allowed: false,
      reason: 'Guest mismatch: order entitlement belongs to another guest.',
      photoIds: [],
      deniedPhotoIds: [...(input.requestedPhotoIds || [])],
    };
  }

  if (String(input.orderStatus || '').trim().toUpperCase() !== 'PAID') {
    return {
      allowed: false,
      reason: 'Order has not been paid or verified.',
      photoIds: [],
      deniedPhotoIds: [...(input.requestedPhotoIds || [])],
    };
  }

  if (String(input.scopeType || '').trim() !== GUEST_ORDER_SCOPE) {
    return {
      allowed: false,
      reason: 'Invalid order scope: only GUEST_MATCHED_ITEMS entitlements are permitted.',
      photoIds: [],
      deniedPhotoIds: [...(input.requestedPhotoIds || [])],
    };
  }

  if (!input.accessExpiresAt) {
    return {
      allowed: false,
      reason: 'Order access expiration timestamp is missing.',
      photoIds: [],
      deniedPhotoIds: [...(input.requestedPhotoIds || [])],
    };
  }

  const expiresMs =
    input.accessExpiresAt instanceof Date
      ? input.accessExpiresAt.getTime()
      : new Date(input.accessExpiresAt).getTime();
  const nowMs =
    input.now instanceof Date
      ? input.now.getTime()
      : typeof input.now === 'number'
      ? input.now
      : Date.now();

  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return {
      allowed: false,
      reason: 'Guest download access window has expired.',
      photoIds: [],
      deniedPhotoIds: [...(input.requestedPhotoIds || [])],
    };
  }

  if (
    !Number.isInteger(input.downloadCount) ||
    !Number.isInteger(input.maxDownloads) ||
    input.downloadCount < 0 ||
    input.maxDownloads <= 0 ||
    input.downloadCount >= input.maxDownloads
  ) {
    return {
      allowed: false,
      reason: 'Maximum download limit reached for this guest order.',
      photoIds: [],
      deniedPhotoIds: [...(input.requestedPhotoIds || [])],
    };
  }

  const requestedClean = Array.from(
    new Set(
      (input.requestedPhotoIds || [])
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    )
  );
  if (requestedClean.length === 0) {
    return {
      allowed: false,
      reason: 'At least one photo ID must be requested.',
      photoIds: [],
      deniedPhotoIds: [],
    };
  }

  const orderRefSet = new Set(
    (input.orderItemRefs || []).map((id) => String(id || '').trim()).filter(Boolean)
  );
  const matchedSet = Array.isArray(input.verifiedMatchedPhotoIds)
    ? new Set(
        input.verifiedMatchedPhotoIds
          .map((id) => String(id || '').trim())
          .filter(Boolean)
      )
    : null;

  const photoIds: string[] = [];
  const deniedPhotoIds: string[] = [];

  for (const id of requestedClean) {
    const inOrder = orderRefSet.has(id);
    const inMatched = matchedSet === null ? true : matchedSet.has(id);
    if (inOrder && inMatched) {
      photoIds.push(id);
    } else {
      deniedPhotoIds.push(id);
    }
  }

  if (photoIds.length === 0) {
    return {
      allowed: false,
      reason: 'Requested photo(s) are not included in this guest paid entitlement.',
      photoIds: [],
      deniedPhotoIds,
    };
  }

  return {
    allowed: true,
    photoIds,
    deniedPhotoIds,
  };
}

/**
 * Pure delivery-mode & per-photo entitlement check for guest asset rendering/downloading.
 */
export function canDeliverGuestAssetVariant(params: {
  guestDeliveryMode: GuestDeliveryMode | string;
  isPaidAndEntitledForThisPhoto: boolean;
  variant: GuestAssetVariant;
}): boolean {
  const mode = String(params.guestDeliveryMode || '').trim().toUpperCase();
  if (
    mode !== 'PAID_UNLOCK' &&
    mode !== 'FREE_WATERMARKED' &&
    mode !== 'FREE_ALL'
  ) {
    return false;
  }

  if (params.variant === 'watermarked') {
    return true;
  }

  if (mode === 'FREE_WATERMARKED') {
    return false;
  }

  if (mode === 'FREE_ALL') {
    return true;
  }

  // PAID_UNLOCK: clean preview & original allowed strictly if PAID & entitled for THIS photo
  return params.isPaidAndEntitledForThisPhoto === true;
}

export function generateGuestOrderNumber(
  date: Date = new Date(),
  nonce?: string
): string {
  const yyyy = String(date.getUTCFullYear());
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const suffix = (
    nonce && nonce.trim()
      ? nonce.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
      : crypto.randomBytes(4).toString('hex').toUpperCase()
  ).slice(0, 6);
  return `GPO-${yyyy}${mm}${dd}-${suffix.padEnd(6, '0')}`;
}

export function buildTenantRazorpayWebhookUrl(
  baseOrigin: string,
  tenantId: string
): string {
  const cleanOrigin = String(baseOrigin || '').trim().replace(/\/+$/, '');
  const cleanTenant = String(tenantId || '').trim();
  if (!cleanOrigin || !cleanTenant) {
    throw new Error('baseOrigin and tenantId are required for webhook URL.');
  }
  return `${cleanOrigin}/api/webhooks/razorpay-tenant/${encodeURIComponent(cleanTenant)}`;
}

/**
 * Validates, trims, and deduplicates guest-selected photo/storage item IDs.
 * Rejects empty, whitespace, traversal segments, and batches exceeding 500 items.
 */
export function sanitizeUniqueItemRefs(rawRefs: readonly unknown[]): string[] {
  if (!Array.isArray(rawRefs) || rawRefs.length === 0) {
    throw new Error('At least one photo reference is required.');
  }
  if (rawRefs.length > 500) {
    throw new Error('A single guest order cannot exceed 500 photos.');
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawRefs) {
    if (typeof raw !== 'string') {
      throw new Error('Invalid photo reference type.');
    }
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 128 || ITEM_ID_INVALID_REGEX.test(trimmed)) {
      throw new Error('Invalid photo reference format.');
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }

  if (result.length === 0) {
    throw new Error('At least one valid photo reference is required.');
  }

  return result;
}

export interface EffectiveGuestDeliveryResult {
  studioMode: GuestDeliveryMode;
  overrideMode: GuestDeliveryMode | null;
  effectiveDeliveryMode: GuestDeliveryMode;
  studioPricePaise: number;
  overridePricePaise: number | null;
  effectivePhotoPricePaise: number;
  isModeOverridden: boolean;
  isPriceOverridden: boolean;
  canStartPaidCheckout: boolean;
}

/**
 * Resolves effective guest delivery mode & per-photo price for a single ClientSelection event,
 * falling back fail-closed to studio defaults when overrides are null/invalid.
 */
export function resolveEffectiveGuestDeliverySettings(params: {
  studioGateway?: {
    guestDeliveryMode?: string | null;
    defaultPhotoPricePaise?: number | null;
  } | null;
  selectionOverride?: {
    guestDeliveryModeOverride?: string | null;
    guestPhotoPricePaiseOverride?: number | null;
  } | null;
}): EffectiveGuestDeliveryResult {
  const rawStudioMode = String(params.studioGateway?.guestDeliveryMode || '')
    .trim()
    .toUpperCase();
  const studioMode: GuestDeliveryMode = GUEST_DELIVERY_MODES.includes(
    rawStudioMode as GuestDeliveryMode
  )
    ? (rawStudioMode as GuestDeliveryMode)
    : 'PAID_UNLOCK';

  const rawOverrideMode = params.selectionOverride?.guestDeliveryModeOverride
    ? String(params.selectionOverride.guestDeliveryModeOverride).trim().toUpperCase()
    : '';
  const overrideMode: GuestDeliveryMode | null = GUEST_DELIVERY_MODES.includes(
    rawOverrideMode as GuestDeliveryMode
  )
    ? (rawOverrideMode as GuestDeliveryMode)
    : null;

  const effectiveDeliveryMode: GuestDeliveryMode = overrideMode ?? studioMode;

  const rawStudioPrice = Number(params.studioGateway?.defaultPhotoPricePaise ?? 0);
  const studioPricePaise =
    Number.isInteger(rawStudioPrice) && rawStudioPrice >= 0 && rawStudioPrice <= 10_000_000
      ? rawStudioPrice
      : 0;

  const rawOverridePrice = params.selectionOverride?.guestPhotoPricePaiseOverride;
  const overridePricePaise =
    rawOverridePrice !== null &&
    rawOverridePrice !== undefined &&
    Number.isInteger(Number(rawOverridePrice)) &&
    Number(rawOverridePrice) >= 100 &&
    Number(rawOverridePrice) <= 10_000_000
      ? Number(rawOverridePrice)
      : null;

  const effectivePhotoPricePaise = overridePricePaise ?? studioPricePaise;
  const isModeOverridden = overrideMode !== null;
  const isPriceOverridden = overridePricePaise !== null;
  const canStartPaidCheckout =
    effectiveDeliveryMode === 'PAID_UNLOCK' && effectivePhotoPricePaise >= 100;

  return {
    studioMode,
    overrideMode,
    effectiveDeliveryMode,
    studioPricePaise,
    overridePricePaise,
    effectivePhotoPricePaise,
    isModeOverridden,
    isPriceOverridden,
    canStartPaidCheckout,
  };
}

/**
 * Validates per-event ClientSelection guest delivery mode and per-photo price overrides.
 */
export function validateGuestDeliveryOverrideInput(input: {
  guestDeliveryModeOverride?: string | null;
  guestPhotoPricePaiseOverride?: number | null;
}):
  | {
      ok: true;
      guestDeliveryModeOverride: GuestDeliveryMode | null;
      guestPhotoPricePaiseOverride: number | null;
    }
  | { ok: false; error: string } {
  let mode: GuestDeliveryMode | null = null;
  if (
    input.guestDeliveryModeOverride !== null &&
    input.guestDeliveryModeOverride !== undefined &&
    String(input.guestDeliveryModeOverride).trim() !== ''
  ) {
    const upper = String(input.guestDeliveryModeOverride).trim().toUpperCase();
    if (!GUEST_DELIVERY_MODES.includes(upper as GuestDeliveryMode)) {
      return { ok: false, error: 'Invalid guest delivery mode override selected.' };
    }
    mode = upper as GuestDeliveryMode;
  }

  let pricePaise: number | null = null;
  if (
    input.guestPhotoPricePaiseOverride !== null &&
    input.guestPhotoPricePaiseOverride !== undefined
  ) {
    const n = Number(input.guestPhotoPricePaiseOverride);
    if (!Number.isInteger(n) || n < 100 || n > 10_000_000) {
      return {
        ok: false,
        error: 'Custom price per photo must be a whole amount between ₹1 and ₹1,00,000.',
      };
    }
    pricePaise = n;
  }

  return {
    ok: true,
    guestDeliveryModeOverride: mode,
    guestPhotoPricePaiseOverride: pricePaise,
  };
}
