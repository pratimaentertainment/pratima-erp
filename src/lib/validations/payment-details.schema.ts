import { z } from 'zod';

export const UPI_REGEX = /^[a-z0-9.\-_]{2,256}@[a-z0-9]{2,64}$/i;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const ACCOUNT_NUMBER_REGEX = /^\d{9,18}$/;
export const UPI_HIGH_VALUE_INTENT_THRESHOLD_INR = 2000;
export const UPI_MAX_PREFILL_AMOUNT_INR = 100000;

const ZERO_WIDTH_CHARS_REGEX = /[\u200B-\u200D\uFEFF]/g;

export function normalizeUpiId(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(ZERO_WIDTH_CHARS_REGEX, '').trim().toLowerCase();
  if (!cleaned || !/^[a-z0-9.\-_]{2,256}@[a-z0-9]{2,64}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function sanitizeUpiText(
  raw: string | null | undefined,
  maxLen = 50,
  fallback = 'Studio Payment'
): string {
  const safeMax = Math.max(1, Math.min(80, Math.floor(maxLen)));
  const cleaned = String(raw || '')
    .replace(ZERO_WIDTH_CHARS_REGEX, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/[&#=?+%'"`\\/]/g, ' ')
    .replace(/[^a-zA-Z0-9 .\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, safeMax)
    .trim();

  if (cleaned) return cleaned;
  return String(fallback || '')
    .replace(/[^a-zA-Z0-9 .\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, safeMax);
}

export function isHighValueUpiAdvance(amount: number | null | undefined): boolean {
  const num = Number(amount);
  return Number.isFinite(num) && num > UPI_HIGH_VALUE_INTENT_THRESHOLD_INR;
}

function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

export const paymentDetailsSchema = z.object({
  accountHolderName: optionalTrimmed(120),
  bankName: optionalTrimmed(120),
  accountNumber: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v.replace(/\s+/g, '').trim() : ''))
    .refine((v) => v === '' || ACCOUNT_NUMBER_REGEX.test(v), {
      message: 'Account number must be 9 to 18 digits only',
    })
    .transform((v) => (v.length > 0 ? v : null)),
  ifscCode: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v.replace(/\s+/g, '').trim().toUpperCase() : ''))
    .refine((v) => v === '' || IFSC_REGEX.test(v), {
      message: 'Enter a valid 11-character IFSC code (e.g. HDFC0001234)',
    })
    .transform((v) => (v.length > 0 ? v : null)),
  branchName: optionalTrimmed(120),
  accountType: z.enum(['CURRENT', 'SAVINGS']).default('CURRENT'),
  upiId: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v.replace(ZERO_WIDTH_CHARS_REGEX, '').trim().toLowerCase() : ''))
    .refine((v) => v === '' || UPI_REGEX.test(v), {
      message: 'Enter a valid UPI ID (e.g. studio@okaxis or 9822012345@ybl)',
    })
    .transform((v) => (v.length > 0 ? v : null)),
  upiQrImageUrl: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v.trim() : ''))
    .refine((v) => v === '' || isSafeHttpsUrl(v), {
      message: 'Custom QR Image URL must start with https://',
    })
    .transform((v) => (v.length > 0 ? v : null)),
  paymentInstructions: optionalTrimmed(400),
  showOnQuotations: z.boolean().default(true),
  showOnInvoices: z.boolean().default(true),
  showOnClientPortal: z.boolean().default(true),
});

export const paymentDetailsFormSchema = paymentDetailsSchema
  .extend({
    confirmAccountNumber: z
      .string()
      .optional()
      .nullable()
      .transform((v) => (v ? v.replace(/\s+/g, '').trim() : '')),
  })
  .refine(
    (data) => {
      if (!data.accountNumber) return true;
      return data.accountNumber === (data.confirmAccountNumber || '');
    },
    {
      message: 'Account numbers do not match',
      path: ['confirmAccountNumber'],
    }
  );

export type StudioPaymentDetails = z.infer<typeof paymentDetailsSchema>;
export type StudioPaymentDetailsFormInput = z.input<typeof paymentDetailsFormSchema>;

export const freelancerBankDetailsSchema = z.object({
  accountHolderName: optionalTrimmed(120),
  bankName: optionalTrimmed(120),
  bankAccountNumber: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v.replace(/\s+/g, '').trim() : ''))
    .refine((v) => v === '' || ACCOUNT_NUMBER_REGEX.test(v), {
      message: 'Account number must be 9 to 18 digits only',
    })
    .transform((v) => (v.length > 0 ? v : null)),
  bankIfsc: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v.replace(/\s+/g, '').trim().toUpperCase() : ''))
    .refine((v) => v === '' || IFSC_REGEX.test(v), {
      message: 'Enter a valid 11-character IFSC code (e.g. HDFC0001234)',
    })
    .transform((v) => (v.length > 0 ? v : null)),
  upiId: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v.replace(ZERO_WIDTH_CHARS_REGEX, '').trim().toLowerCase() : ''))
    .refine((v) => v === '' || UPI_REGEX.test(v), {
      message: 'Enter a valid UPI ID (e.g. name@okaxis or 9822012345@ybl)',
    })
    .transform((v) => (v.length > 0 ? v : null)),
});

export type FreelancerBankDetails = z.infer<typeof freelancerBankDetailsSchema>;

export function normalizePaymentDetails(raw: unknown): StudioPaymentDetails {
  if (!raw || typeof raw !== 'object') {
    return {
      accountHolderName: null,
      bankName: null,
      accountNumber: null,
      ifscCode: null,
      branchName: null,
      accountType: 'CURRENT',
      upiId: null,
      upiQrImageUrl: null,
      paymentInstructions: null,
      showOnQuotations: true,
      showOnInvoices: true,
      showOnClientPortal: true,
    };
  }

  const obj = raw as Record<string, any>;
  const rawQr = typeof obj.upiQrImageUrl === 'string' && obj.upiQrImageUrl.trim()
    ? obj.upiQrImageUrl.trim()
    : typeof obj.qrCodeUrl === 'string' && obj.qrCodeUrl.trim()
    ? obj.qrCodeUrl.trim()
    : null;

  const safeQr = rawQr && isSafeHttpsUrl(rawQr) ? rawQr : null;
  const rawAccType = String(obj.accountType || '').toUpperCase();

  return {
    accountHolderName:
      typeof obj.accountHolderName === 'string' && obj.accountHolderName.trim()
        ? obj.accountHolderName.trim()
        : typeof obj.acName === 'string' && obj.acName.trim()
        ? obj.acName.trim()
        : null,
    bankName:
      typeof obj.bankName === 'string' && obj.bankName.trim()
        ? obj.bankName.trim()
        : null,
    accountNumber:
      typeof obj.accountNumber === 'string' && obj.accountNumber.trim()
        ? obj.accountNumber.replace(/\s+/g, '').trim()
        : typeof obj.bankAccountNumber === 'string' && obj.bankAccountNumber.trim()
        ? obj.bankAccountNumber.replace(/\s+/g, '').trim()
        : null,
    ifscCode:
      typeof obj.ifscCode === 'string' && obj.ifscCode.trim()
        ? obj.ifscCode.trim().toUpperCase()
        : typeof obj.ifsc === 'string' && obj.ifsc.trim()
        ? obj.ifsc.trim().toUpperCase()
        : null,
    branchName:
      typeof obj.branchName === 'string' && obj.branchName.trim()
        ? obj.branchName.trim()
        : null,
    accountType: rawAccType === 'SAVINGS' ? 'SAVINGS' : 'CURRENT',
    upiId: normalizeUpiId(obj.upiId),
    upiQrImageUrl: safeQr,
    paymentInstructions:
      typeof obj.paymentInstructions === 'string' && obj.paymentInstructions.trim()
        ? obj.paymentInstructions.trim()
        : null,
    showOnQuotations: obj.showOnQuotations !== false,
    showOnInvoices: obj.showOnInvoices !== false,
    showOnClientPortal: obj.showOnClientPortal !== false,
  };
}

export function hasPaymentDetails(raw: unknown): boolean {
  const d = normalizePaymentDetails(raw);
  return Boolean(d.accountNumber || d.bankName || d.ifscCode || d.upiId || d.upiQrImageUrl);
}

export function buildUpiPayUri(params: {
  upiId?: string | null;
  payeeName?: string | null;
  amount?: number | null;
  note?: string | null;
  includeAmount?: boolean;
}): string | null {
  const cleanUpi = normalizeUpiId(params.upiId);
  if (!cleanUpi) return null;

  const payeeName = sanitizeUpiText(params.payeeName, 50, 'Studio Payment');
  const note = sanitizeUpiText(params.note, 50, '');

  const parts: string[] = [
    `pa=${encodeURIComponent(cleanUpi)}`,
    `pn=${encodeURIComponent(payeeName)}`,
    'cu=INR',
  ];

  if (params.includeAmount !== false && params.amount !== undefined && params.amount !== null) {
    const amt = Number(params.amount);
    if (Number.isFinite(amt) && amt > 0 && amt <= UPI_MAX_PREFILL_AMOUNT_INR) {
      parts.push(`am=${encodeURIComponent(amt.toFixed(2))}`);
    }
  }

  if (note) {
    parts.push(`tn=${encodeURIComponent(note)}`);
  }

  return `upi://pay?${parts.join('&')}`;
}

export function buildPaymentShareWhatsAppText(params: {
  studioName: string;
  clientName: string;
  referenceLabel: string;
  amountDue?: number | null;
  bankDetails: unknown;
}): string {
  const d = normalizePaymentDetails(params.bankDetails);

  const lines: string[] = [
    `Hello ${params.clientName},`,
    ``,
    `Here are the payment details for *${params.referenceLabel}* with *${params.studioName}*:`,
  ];

  if (params.amountDue && params.amountDue > 0) {
    lines.push(`💰 *Amount Due:* ₹${Number(params.amountDue).toLocaleString('en-IN')}`);
  }

  if (d.upiId) {
    lines.push(``);
    lines.push(`📲 *UPI ID:* ${d.upiId}`);
    lines.push(`📌 *Reference Note:* ${params.referenceLabel}`);
  }

  if (d.bankName || d.accountNumber || d.ifscCode) {
    lines.push(``);
    lines.push(`🏦 *Bank Transfer (NEFT / IMPS / RTGS):*`);
    if (d.accountHolderName) lines.push(`• A/C Name: ${d.accountHolderName}`);
    if (d.bankName) lines.push(`• Bank: ${d.bankName}${d.branchName ? ` (${d.branchName})` : ''}`);
    if (d.accountNumber) lines.push(`• A/C No: ${d.accountNumber} (${d.accountType})`);
    if (d.ifscCode) lines.push(`• IFSC: ${d.ifscCode}`);
  }

  if (d.paymentInstructions) {
    lines.push(``);
    lines.push(`📝 ${d.paymentInstructions}`);
  } else {
    lines.push(``);
    lines.push(`Please share the UTR / payment screenshot on WhatsApp after transfer.`);
  }

  return lines.join('\n');
}
