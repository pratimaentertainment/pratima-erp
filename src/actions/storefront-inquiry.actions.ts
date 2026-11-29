'use server';

import { prisma } from '@/lib/prisma';
import { InquiryService } from '@/services/inquiry.service';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const submitStorefrontInquirySchema = z.object({
  tenantId: z.string().uuid().optional().nullable(),
  tenantSlug: z.string().optional().nullable(),
  name: z.string().min(2, 'Please enter your full name (at least 2 characters)'),
  phone: z.string().min(6, 'Please enter a valid phone or WhatsApp number'),
  email: z.string().email('Please enter a valid email address').optional().nullable().or(z.literal('')),
  eventDate: z.string().optional().nullable().or(z.literal('')),
  eventType: z.string().optional().nullable(),
  budgetRange: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  selectedPackageName: z.string().optional().nullable(),
});

export async function submitStorefrontInquiryAction(
  data: z.infer<typeof submitStorefrontInquirySchema>
) {
  try {
    const validated = submitStorefrontInquirySchema.parse(data);

    // 1. Resolve Tenant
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

    // 3. Assemble detailed context in notes
    const noteSections = [
      validated.notes?.trim(),
      validated.selectedPackageName ? `[Selected Package: ${validated.selectedPackageName}]` : null,
      `[Source: Public Storefront /${tenant.slug || tenant.id}]`,
    ].filter(Boolean);

    // 4. Persist Inquiry via InquiryService
    const inquiry = await InquiryService.create(tenant.id, null, {
      customerName: validated.name.trim(),
      customerPhone: validated.phone.trim(),
      customerWhatsapp: validated.phone.trim(),
      customerEmail: validated.email?.trim() || null,
      inquiryDate: new Date(),
      eventDate: validated.eventDate ? new Date(validated.eventDate) : null,
      eventType: validated.eventType || 'Wedding & Photography',
      budgetRange: validated.budgetRange || null,
      leadSourceId: leadSource.id,
      notes: noteSections.join('\n\n'),
      priority: 'HIGH',
      createdById: null,
    });

    // 5. Revalidate relevant paths
    revalidatePath('/inquiries');
    revalidatePath('/(dashboard)/inquiries');
    revalidatePath('/leads');
    if (tenant.slug) {
      revalidatePath(`/${tenant.slug}`);
    }

    return {
      success: true,
      message: `Thank you, ${validated.name.trim()}! Your booking inquiry has been sent to ${tenant.name}. The studio team will contact you shortly.`,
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
