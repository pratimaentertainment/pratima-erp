'use server';

import { prisma } from '@/lib/prisma';
import { InquiryService } from '@/services/inquiry.service';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

export const submitStorefrontInquirySchema = z
  .object({
    tenantId: z.string().uuid().optional().nullable(),
    tenantSlug: z.string().optional().nullable(),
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

export async function submitStorefrontInquiryAction(
  data: SubmitStorefrontInquiryInput
) {
  try {
    const validated = submitStorefrontInquirySchema.parse(data);

    // 1. Resolve Tenant by ID or Slug
    let tenant = null;
    if (validated.tenantId) {
      tenant = await prisma.tenant.findUnique({
        where: { id: validated.tenantId, isActive: true, deletedAt: null },
        select: { id: true, slug: true, name: true },
      });
    }

    if (!tenant && validated.tenantSlug) {
      tenant = await prisma.tenant.findFirst({
        where: {
          OR: [
            { slug: validated.tenantSlug },
            { subdomain: validated.tenantSlug },
          ],
          isActive: true,
          deletedAt: null,
        },
        select: { id: true, slug: true, name: true },
      });
    }

    if (!tenant) {
      return {
        success: false,
        error: 'Studio not found or inactive. Please contact the studio directly.',
      };
    }

    // 2. Ensure LeadSource 'STOREFRONT' exists for this Tenant
    let leadSource = await prisma.leadSource.findFirst({
      where: { tenantId: tenant.id, code: 'STOREFRONT' },
    });

    if (!leadSource) {
      leadSource = await prisma.leadSource.create({
        data: {
          tenantId: tenant.id,
          code: 'STOREFRONT',
          name: 'Storefront',
          description: 'Inquiries submitted directly through studio public storefront',
          isActive: true,
        },
      });
    }

    // 3. Resolve Tenant's Primary Admin / Studio Owner for automatic assignment
    const primaryAdmin = await prisma.user.findFirst({
      where: {
        tenantId: tenant.id,
        isActive: true,
        deletedAt: null,
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });

    // 4. Resolve Effective Event Type & Contact Details
    const effectiveEventType =
      validated.eventType === 'Other' && validated.otherEventType?.trim()
        ? validated.otherEventType.trim()
        : validated.eventType || 'Wedding';

    const cleanFirstName = validated.firstName.trim();
    const cleanLastName = validated.lastName.trim();
    const fullName = `${cleanFirstName} ${cleanLastName}`.trim();
    const cleanPhone = validated.phone.trim();
    const cleanWhatsapp = validated.whatsapp?.trim() || cleanPhone;

    // 5. Assemble structured notes with package & metadata context
    const noteSections = [
      validated.notes?.trim(),
      validated.selectedPackageName ? `[Selected Collection: ${validated.selectedPackageName}]` : null,
      cleanWhatsapp && cleanWhatsapp !== cleanPhone ? `[WhatsApp Number: ${cleanWhatsapp}]` : null,
      validated.preferredContactTime ? `[Preferred Contact Time: ${validated.preferredContactTime}]` : null,
      `[Source: Public Storefront /${tenant.slug || tenant.id}]`,
    ].filter(Boolean);

    // 6. Persist Inquiry via InquiryService with automatic internal ERP defaults
    const inquiry = await InquiryService.create(tenant.id, null, {
      firstName: cleanFirstName,
      lastName: cleanLastName,
      customerName: fullName,
      customerPhone: cleanPhone,
      customerWhatsapp: cleanWhatsapp,
      customerEmail: validated.email?.trim() || null,
      inquiryDate: new Date(),
      eventDate: validated.eventDate ? new Date(validated.eventDate) : null,
      eventType: effectiveEventType,
      budgetRange: validated.budgetRange || null,
      preferredContactTime: validated.preferredContactTime || null,
      leadSourceId: leadSource.id,
      source: 'STOREFRONT',
      notes: noteSections.join('\n\n'),
      priority: 'MEDIUM',
      assignedToId: primaryAdmin?.id || null,
      createdById: null,
    });

    // 7. Revalidate relevant CRM and public routes
    revalidatePath('/inquiries');
    revalidatePath('/(dashboard)/inquiries');
    revalidatePath('/leads');
    revalidatePath('/(dashboard)/leads');
    if (tenant.slug) {
      revalidatePath(`/${tenant.slug}`);
    }

    return {
      success: true,
      message: `Thank you, ${cleanFirstName}! Your booking inquiry has been received by ${tenant.name}. The studio team will contact you shortly.`,
      inquiryId: inquiry.id,
      inquiryCode: inquiry.inquiryCode,
    };
  } catch (error: any) {
    console.error('[STOREFRONT_INQUIRY_ERROR]', error);
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues[0]?.message || 'Validation failed. Please check your inputs.',
      };
    }
    return {
      success: false,
      error: error?.message || 'Failed to submit inquiry. Please try again or WhatsApp the studio directly.',
    };
  }
}
