import { z } from 'zod';

export const SUPPORT_CATEGORY_VALUES = ['BUG', 'BILLING', 'FEATURE', 'STORAGE', 'OTHER'] as const;
export const SUPPORT_SEVERITY_VALUES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export function isValidSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeInternalOrHttpsUrl(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/')) {
    return trimmed.slice(0, 500);
  }
  if (isValidSafeHttpsUrl(trimmed)) {
    return trimmed.slice(0, 500);
  }
  return undefined;
}

export const createSupportTicketSchema = z.object({
  category: z.enum(SUPPORT_CATEGORY_VALUES, {
    message: 'Please select a valid ticket category.',
  }),
  severity: z.enum(SUPPORT_SEVERITY_VALUES, {
    message: 'Please select a valid severity level.',
  }),
  subject: z
    .string()
    .trim()
    .min(4, 'Subject must be at least 4 characters.')
    .max(160, 'Subject must be 160 characters or fewer.'),
  description: z
    .string()
    .trim()
    .min(10, 'Please describe the problem in at least 10 characters.')
    .max(4000, 'Description must be 4000 characters or fewer.'),
  pageUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .or(z.literal(''))
    .transform((v) => sanitizeInternalOrHttpsUrl(v)),
  screenshotUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .or(z.literal(''))
    .refine(
      (v) => !v || isValidSafeHttpsUrl(v),
      'Screenshot link must start with https:// (for example, a Google Drive or cloud image share link).'
    )
    .transform((v) => (v ? v : undefined)),
  errorRef: z
    .string()
    .trim()
    .max(40)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) : undefined)),
});

export type CreateSupportTicketInput = z.input<typeof createSupportTicketSchema>;
