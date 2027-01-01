export const CLIENT_PAYMENT_DOMAIN = 'CLIENT_PAYMENT' as const;

export const CLIENT_ORDER_STATUSES = ['PENDING', 'PAID', 'FAILED', 'REFUNDED'] as const;
export type ClientOrderStatus = (typeof CLIENT_ORDER_STATUSES)[number];

export type ClientPaymentSourceType = 'QUOTATION' | 'PORTAL' | 'INVOICE';

const CLIENT_ORDER_TRANSITIONS: Record<string, Set<string>> = {
  PENDING: new Set(['PAID', 'FAILED']),
  FAILED: new Set(['PAID']),
  PAID: new Set(['REFUNDED']),
  REFUNDED: new Set<string>(),
};

/**
 * Generates an easily readable client Razorpay order code (CPO-YYYYMMDD-XXXXXX).
 */
export function generateClientOrderNumber(date: Date = new Date(), nonce?: string): string {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const ymd = safeDate.toISOString().slice(0, 10).replace(/-/g, '');
  const cleanNonce = (nonce || Math.random().toString(36).slice(2, 8))
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6)
    .padEnd(6, '0');
  return `CPO-${ymd}-${cleanNonce}`;
}

/**
 * Server-authoritative clamping and validation for client online Razorpay payments.
 * Rejects non-positive amounts, settled balances, and any amount exceeding document ceiling.
 */
export function computeServerAllowedClientPayPaise(params: {
  sourceType: ClientPaymentSourceType;
  requestedPaise?: number | null;
  balanceDuePaise?: number | null;
  advanceRequiredPaise?: number | null;
  totalAmountPaise?: number | null;
}): { ok: true; amountPaise: number } | { ok: false; error: string } {
  const {
    sourceType,
    requestedPaise,
    balanceDuePaise,
    advanceRequiredPaise,
    totalAmountPaise,
  } = params;

  let maxAllowedPaise = 0;

  if (balanceDuePaise !== undefined && balanceDuePaise !== null && Number.isFinite(balanceDuePaise)) {
    const due = Math.trunc(balanceDuePaise);
    if (due <= 0) {
      return { ok: false, error: 'Document balance is already fully paid.' };
    }
    maxAllowedPaise = due;
  } else if (totalAmountPaise !== undefined && totalAmountPaise !== null && Number.isFinite(totalAmountPaise)) {
    maxAllowedPaise = Math.trunc(totalAmountPaise);
  } else if (advanceRequiredPaise !== undefined && advanceRequiredPaise !== null && Number.isFinite(advanceRequiredPaise)) {
    maxAllowedPaise = Math.trunc(advanceRequiredPaise);
  }

  if (!Number.isSafeInteger(maxAllowedPaise) || maxAllowedPaise <= 0) {
    return { ok: false, error: 'Unable to determine payable amount for this document.' };
  }

  if (requestedPaise !== undefined && requestedPaise !== null) {
    if (!Number.isInteger(requestedPaise) || requestedPaise <= 0) {
      return { ok: false, error: 'Payment amount must be greater than zero.' };
    }
    if (requestedPaise > maxAllowedPaise) {
      return { ok: false, error: 'Requested amount exceeds remaining payable balance.' };
    }
    return { ok: true, amountPaise: requestedPaise };
  }

  if (
    sourceType === 'QUOTATION' &&
    advanceRequiredPaise !== undefined &&
    advanceRequiredPaise !== null &&
    Number.isFinite(advanceRequiredPaise) &&
    Math.trunc(advanceRequiredPaise) > 0
  ) {
    const adv = Math.min(Math.trunc(advanceRequiredPaise), maxAllowedPaise);
    return { ok: true, amountPaise: adv };
  }

  return { ok: true, amountPaise: maxAllowedPaise };
}

/**
 * Strict transition guard for ClientPaymentOrder:
 * allows PENDING -> PAID | FAILED, FAILED -> PAID, PAID -> REFUNDED;
 * blocks PAID -> PAID double-settlement and REFUNDED -> PAID resurrection.
 */
export function canTransitionClientOrderStatus(
  currentStatus: string,
  targetStatus: string
): boolean {
  const allowed = CLIENT_ORDER_TRANSITIONS[String(currentStatus || '').toUpperCase()];
  if (!allowed) return false;
  return allowed.has(String(targetStatus || '').toUpperCase());
}

/**
 * Resolves public non-secret capability flags for showing client online Razorpay checkout.
 * Requires BOTH tenant-level Razorpay BYOP AND client-payments toggle AND valid key+secret.
 */
export function resolveClientRazorpayModeFlags(
  gateway:
    | {
        razorpayEnabled?: boolean | null;
        clientPaymentsRazorpayEnabled?: boolean | null;
        razorpayKeyId?: string | null;
        hasKeySecret?: boolean | null;
        keySecret?: string | null;
        razorpayMode?: string | null;
        clientPaymentsFeeNote?: string | null;
      }
    | null
    | undefined
): {
  canShowOnlineCheckout: boolean;
  mode: 'TEST' | 'LIVE';
  feeNote: string | null;
} {
  const hasSecret = Boolean(
    gateway?.hasKeySecret ||
      (typeof gateway?.keySecret === 'string' && gateway.keySecret.trim().length > 0)
  );
  const mode: 'TEST' | 'LIVE' =
    String(gateway?.razorpayMode || 'TEST').toUpperCase() === 'LIVE' ? 'LIVE' : 'TEST';
  const canShowOnlineCheckout = Boolean(
    gateway?.razorpayEnabled &&
      gateway?.clientPaymentsRazorpayEnabled &&
      typeof gateway?.razorpayKeyId === 'string' &&
      gateway.razorpayKeyId.trim().length > 0 &&
      hasSecret
  );

  return {
    canShowOnlineCheckout,
    mode,
    feeNote:
      typeof gateway?.clientPaymentsFeeNote === 'string' && gateway.clientPaymentsFeeNote.trim()
        ? gateway.clientPaymentsFeeNote.trim()
        : null,
  };
}

/**
 * Identifies whether a Razorpay webhook payload's notes belong to ClientPaymentOrder.
 */
export function isClientPaymentWebhookEvent(
  payloadNotes: Record<string, unknown> | null | undefined
): boolean {
  if (!payloadNotes || typeof payloadNotes !== 'object') return false;
  return String(payloadNotes.paymentDomain || '') === CLIENT_PAYMENT_DOMAIN;
}
