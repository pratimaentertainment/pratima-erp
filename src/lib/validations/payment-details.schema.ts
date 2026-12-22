import { z } from 'zod';

export const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const ACCOUNT_NUMBER_REGEX = /^\d{9,18}$/;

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
    .transform((v) => (v ? v.trim() : ''))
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
    .transform((v) => (v ? v.trim() : ''))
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
    upiId:
      typeof obj.upiId === 'string' && obj.upiId.trim() ? obj.upiId.trim() : null,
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
}): string | null {
  const cleanUpi = (params.upiId || '').trim();
  if (!cleanUpi || !UPI_REGEX.test(cleanUpi)) return null;

  const query = new URLSearchParams();
  query.set('pa', cleanUpi);
  query.set('pn', (params.payeeName || 'Studio').trim().slice(0, 60));
  query.set('cu', 'INR');

  if (params.amount !== undefined && params.amount !== null && Number(params.amount) > 0) {
    query.set('am', Number(params.amount).toFixed(2));
  }

  if (params.note && params.note.trim()) {
    query.set('tn', params.note.trim().slice(0, 80));
  }

  return `upi://pay?${query.toString()}`;
}

export function buildPaymentShareWhatsAppText(params: {
  studioName: string;
  clientName: string;
  referenceLabel: string;
  amountDue?: number | null;
  bankDetails: unknown;
}): string {
  const d = normalizePaymentDetails(params.bankDetails);
  const upiUri = buildUpiPayUri({
    upiId: d.upiId,
    payeeName: d.accountHolderName || params.studioName,
    amount: params.amountDue,
    note: params.referenceLabel,
  });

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
    if (upiUri) {
      lines.push(`⚡ *Instant UPI Link:* ${upiUri}`);
    }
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
