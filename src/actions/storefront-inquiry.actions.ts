'use server';

import { prisma } from '@/lib/prisma';
import { InquiryService } from '@/services/inquiry.service';
import {
  submitStorefrontInquirySchema,
  type SubmitStorefrontInquiryInput,
} from '@/schemas/storefront-inquiry.schema';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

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
    const cleanEmail = validated.email?.trim() || null;

    const parsedEventDate = validated.eventDate ? new Date(validated.eventDate) : null;
    const safeEventDate =
      parsedEventDate && !isNaN(parsedEventDate.getTime()) ? parsedEventDate : null;

    // 5. Assemble structured notes with package & metadata context
    const noteSections = [
      validated.notes?.trim() || null,
      validated.selectedPackageName ? `[Selected Collection: ${validated.selectedPackageName}]` : null,
    ].filter(Boolean);

    // 6. Persist Inquiry & Hidden Customer (isConfirmed: false) via InquiryService
    const inquiry = await InquiryService.create(tenant.id, null, {
      firstName: cleanFirstName,
      lastName: cleanLastName,
      name: fullName,
      customerName: fullName,
      phone: cleanPhone,
      customerPhone: cleanPhone,
      whatsapp: cleanWhatsapp,
      customerWhatsapp: cleanWhatsapp,
      email: cleanEmail,
      customerEmail: cleanEmail,
      inquiryDate: new Date(),
      eventDate: safeEventDate,
      eventType: effectiveEventType,
      budgetRange: validated.budgetRange.trim(),
      preferredContactTime: validated.preferredContactTime.trim(),
      leadSourceId: leadSource.id,
      source: 'STOREFRONT',
      notes: noteSections.length > 0 ? noteSections.join('\n\n') : null,
      priority: 'MEDIUM',
      assignedToId: primaryAdmin?.id || null,
      createdById: null,
    });

    // 7. Revalidate valid CRM URL paths safely
    try {
      revalidatePath('/inquiries');
      revalidatePath('/leads');
      revalidatePath('/customers');
    } catch (revalErr) {
      console.warn('[STOREFRONT_INQUIRY_REVALIDATE_WARN]', revalErr);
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
