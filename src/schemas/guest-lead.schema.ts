import { z } from 'zod';

/**
 * Maximum allowed string length for compressed base64 guest selfies (~160 KB).
 * Keeps Neon PostgreSQL row footprint lean without sacrificing staff preview clarity.
 */
export const MAX_GUEST_SELFIE_LENGTH = 160 * 1024;

const ALLOWED_SELFIE_DATA_URL_REGEX =
  /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]{32,}$/;

/**
 * Validates that a selfie payload is a genuine JPEG or WebP base64 Data URL
 * within the strict DB storage budget (<= 160 KB). Rejects SVG, HTML, and external URLs.
 */
export function isValidGuestSelfieDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_GUEST_SELFIE_LENGTH) {
    return false;
  }
  return ALLOWED_SELFIE_DATA_URL_REGEX.test(trimmed);
}

/**
 * Zod validation schema for Guest Lead capture form.
 * Enforces Indian mobile formatting, strict selfie payload limits, and DPDP consent.
 */
export const guestLeadSchema = z.object({
  bookingId: z
    .string()
    .optional()
    .or(z.literal('')),
  selectionId: z
    .string()
    .uuid('Invalid gallery identifier')
    .optional()
    .or(z.literal('')),
  guestName: z
    .string()
    .trim()
    .min(2, 'Please enter your full name (at least 2 characters)')
    .max(80, 'Name must not exceed 80 characters'),
  whatsappNumber: z
    .string()
    .trim()
    .min(10, 'WhatsApp number is required')
    .refine((val) => {
      const digits = val.replace(/\D/g, '');
      // Validates Indian numbers: 10 digits starting with 6-9, or prefixed with 0 or 91
      return (
        (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) ||
        (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) ||
        (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2)))
      );
    }, 'Please enter a valid 10-digit Indian WhatsApp mobile number (e.g. 9876543210)'),
  selfieImage: z
    .string()
    .optional()
    .or(z.literal(''))
    .refine(
      (val) => !val || val.trim().length === 0 || val.trim().length <= MAX_GUEST_SELFIE_LENGTH,
      'Photo exceeds 160 KB limit after compression. Please capture or choose a smaller JPEG/WebP photo.'
    )
    .refine(
      (val) => !val || val.trim().length === 0 || isValidGuestSelfieDataUrl(val),
      'Invalid photo format. Only compressed JPEG or WebP photos are accepted.'
    ),
  consentAccepted: z
    .boolean()
    .refine(
      (val) => val === true,
      'Please check the consent box to allow the studio to send your event photo link on WhatsApp.'
    ),
  marketingOptIn: z.boolean().optional().default(false),
});

export type GuestLeadFormValues = z.infer<typeof guestLeadSchema>;
