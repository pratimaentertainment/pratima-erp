import { z } from 'zod';

export const submitStorefrontInquirySchema = z
  .object({
    tenantId: z.string().uuid().optional().nullable(),
    tenantSlug: z.string().optional().nullable(),
    source: z.string().optional().nullable(),
    firstName: z.string().min(1, 'Please enter your first name').trim(),
    lastName: z.string().min(1, 'Please enter your last name').trim(),
    name: z.string().optional().nullable(),
    phone: z.string().min(6, 'Please enter a valid mobile number (at least 6 digits)').trim(),
    whatsapp: z.string().min(6, 'Please enter a valid WhatsApp number (at least 6 digits)').trim(),
    email: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().email('Please enter a valid email address').optional().nullable()
    ),
    eventType: z.string().min(1, 'Please select an event type').trim(),
    otherEventType: z.string().optional().nullable(),
    eventDate: z.string().min(1, 'Please select your tentative event date').trim(),
    budgetRange: z.string().min(1, 'Please enter your estimated budget').trim(),
    preferredContactTime: z.string().min(1, 'Please select your preferred contact time').trim(),
    notes: z.string().optional().nullable(),
    selectedPackageName: z.string().optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.eventType === 'Other' && (!data.otherEventType || !data.otherEventType.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['otherEventType'],
        message: 'Please specify your custom event type',
      });
    }
  });

export type SubmitStorefrontInquiryInput = z.infer<typeof submitStorefrontInquirySchema>;
