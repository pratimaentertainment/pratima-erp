export const CLAIM_PAYMENT_METHODS = [
  'UPI',
  'IMPS',
  'NEFT',
  'RTGS',
  'BANK_TRANSFER',
] as const;

export type ClaimPaymentMethod = (typeof CLAIM_PAYMENT_METHODS)[number];

export const CLAIM_STATUSES = [
  'AWAITING_VERIFICATION',
  'APPROVED',
  'REJECTED',
] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

const ZERO_WIDTH_REGEX = /[\u200B-\u200D\uFEFF]/g;
const BANK_REF_REGEX = /^[A-Z0-9\-/]{8,32}$/;
const MAX_STANDALONE_CLAIM_PAISE = 1_000_000_000; // ₹1,00,00,000 (₹1 Cr)

/**
 * Normalizes a UPI UTR or NEFT/IMPS/RTGS bank reference number.
 * Strips whitespace & zero-width chars, uppercases, and requires 8-32 chars of [A-Z0-9-/].
 */
export function normalizeBankReference(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(ZERO_WIDTH_REGEX, '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();
  if (!BANK_REF_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Converts INR rupees to integer paise safely, returning null on non-finite or <= 0 values.
 */
export function rupeesToPaiseSafe(amountInr: number | string | null | undefined): number | null {
  if (amountInr === null || amountInr === undefined || amountInr === '') return null;
  const num = typeof amountInr === 'string' ? Number(amountInr.replace(/,/g, '').trim()) : Number(amountInr);
  if (!Number.isFinite(num) || num <= 0) return null;
  const paise = Math.round(num * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0) return null;
  return paise;
}

/**
 * Formats an INR amount cleanly without currency symbol or grouping commas for clipboard copying
 * directly into UPI/banking apps (e.g. "25000.00").
 */
export function formatCopyableAmount(amountInr: number | null | undefined): string {
  const num = Number(amountInr);
  if (!Number.isFinite(num) || num <= 0) return '0.00';
  return num.toFixed(2);
}

/**
 * Strict state-machine transition check preventing double-approvals or reversals.
 */
export function canTransitionClaimStatus(current: string, target: string): boolean {
  return current === 'AWAITING_VERIFICATION' && (target === 'APPROVED' || target === 'REJECTED');
}

/**
 * Generates an easily readable manual payment claim reference (MPC-YYYYMMDD-XXXXXX).
 */
export function generateManualClaimNumber(date: Date = new Date(), nonce?: string): string {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const ymd = safeDate.toISOString().slice(0, 10).replace(/-/g, '');
  const cleanNonce = (nonce || Math.random().toString(36).slice(2, 8))
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6)
    .padEnd(6, '0');
  return `MPC-${ymd}-${cleanNonce}`;
}

/**
 * Validates claimed amount in integer paise, rejecting non-positive numbers and absurd outliers.
 */
export function validateClaimAmount(params: {
  claimedPaise: number;
  maxExpectedPaise?: number | null;
}): { valid: boolean; error?: string } {
  const { claimedPaise, maxExpectedPaise } = params;
  if (!Number.isSafeInteger(claimedPaise) || claimedPaise <= 0) {
    return { valid: false, error: 'Payment amount must be greater than zero.' };
  }

  const expected =
    maxExpectedPaise !== undefined && maxExpectedPaise !== null && Number.isFinite(maxExpectedPaise) && maxExpectedPaise > 0
      ? Math.round(maxExpectedPaise * 1.1)
      : 0;
  const upperBound = Math.max(expected, MAX_STANDALONE_CLAIM_PAISE);

  if (claimedPaise > upperBound) {
    return { valid: false, error: 'Entered payment amount exceeds allowable limit.' };
  }

  return { valid: true };
}
