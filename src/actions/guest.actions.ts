'use server';

import { prisma } from '@/lib/prisma';
import { guestLeadSchema, type GuestLeadFormValues } from '@/schemas/guest-lead.schema';
import { formatWhatsAppPhone } from '@/utils/whatsapp.utils';
import { EventBookingStatus } from '@prisma/client';
import { generateGuestMatchToken, hashMatchToken } from '@/lib/ai/face-search-utils';
import { encryptData } from '@/lib/security/encryption';
import { buildSafeClientEventLabel } from '@/lib/portal/guest-event-picker-utils';

export interface SubmitGuestLeadResult {
  success: boolean;
  error?: string;
  data?: {
    id: string;
    guestName: string;
    whatsappNumber: string;
    eventTitle?: string;
    matchToken?: string;
    matchReady: boolean;
  };
}

/**
 * Server action to securely register a guest lead with selfie reference for AI face matching.
 * Validates tenant existence, event correlation, and Indian mobile numbering rules.
 */
export async function submitGuestLeadAction(
  data: GuestLeadFormValues,
  tenantId: string
): Promise<SubmitGuestLeadResult> {
  try {
    if (!tenantId) {
      return { success: false, error: 'Studio identifier is missing' };
    }

    // 1. Validate Tenant existence
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        name: true,
        tradeName: true,
        isAIGuestPortalEnabled: true,
      },
    });

    if (!tenant) {
      return { success: false, error: 'Photography studio not found or invalid' };
    }

    if (!tenant.isAIGuestPortalEnabled) {
      return {
        success: false,
        error: 'The Guest Photo Portal is currently paused or disabled by this studio.',
      };
    }

    // 2. Validate input schema with Zod
    const validationResult = guestLeadSchema.safeParse(data);
    if (!validationResult.success) {
      const firstError = validationResult.error.issues[0]?.message || 'Invalid form submission';
      return { success: false, error: firstError };
    }

    const { bookingId, selectionId, guestName, whatsappNumber, consentAccepted, marketingOptIn } =
      validationResult.data;
    if (consentAccepted !== true) {
      return {
        success: false,
        error: 'Consent is required before storing your contact details.',
      };
    }

    // 3. Normalize WhatsApp Number (+91 format)
    const cleanPhone = formatWhatsAppPhone(whatsappNumber);
    if (!cleanPhone) {
      return { success: false, error: 'Invalid WhatsApp phone number' };
    }

    // 4. Validate optional ClientSelection & EventBooking correlation (privacy-safe label snapshot)
    let validatedSelectionId: string | null = null;
    let selectionEventBookingId: string | null = null;
    let matchReady = false;

    if (selectionId && selectionId.trim().length > 0) {
      const selection = await prisma.clientSelection.findFirst({
        where: {
          id: selectionId.trim(),
          tenantId,
          deletedAt: null,
        },
        select: {
          id: true,
          eventBookingId: true,
          faceSearchCollection: {
            select: { status: true },
          },
        },
      });
      if (selection) {
        validatedSelectionId = selection.id;
        selectionEventBookingId = selection.eventBookingId;
        matchReady = selection.faceSearchCollection?.status === 'READY';
      }
    }

    let validatedBookingId: string | null = null;
    let eventTagLabel: string | undefined = undefined;
    let eventDateSnapshot: Date | null = null;
    const candidateBookingId =
      bookingId && bookingId.trim().length > 0 ? bookingId.trim() : selectionEventBookingId;

    if (candidateBookingId) {
      const booking = await prisma.eventBooking.findFirst({
        where: {
          id: candidateBookingId,
          tenantId,
          deletedAt: null,
          status: { not: EventBookingStatus.CANCELLED },
        },
        select: {
          id: true,
          title: true,
          startDate: true,
          customer: {
            select: {
              firstName: true,
              lastName: true,
              companyName: true,
            },
          },
          clientSelections: {
            where: { tenantId, deletedAt: null },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              faceSearchCollection: { select: { status: true } },
            },
          },
        },
      });

      if (booking) {
        validatedBookingId = booking.id;
        eventDateSnapshot = booking.startDate;
        eventTagLabel = buildSafeClientEventLabel({
          title: booking.title,
          customerFirstName: booking.customer?.firstName,
          customerLastName: booking.customer?.lastName,
          companyName: booking.customer?.companyName,
          startDate: booking.startDate,
          includeDate: true,
        });
        if (!validatedSelectionId) {
          const readySelection = booking.clientSelections.find(
            (s) => s.faceSearchCollection?.status === 'READY'
          );
          const fallbackSelection = readySelection || booking.clientSelections[0] || null;
          if (fallbackSelection) {
            validatedSelectionId = fallbackSelection.id;
            matchReady = Boolean(readySelection);
          }
        }
      }
    }

    // 5. Issue CSPRNG match token (SHA-256 hash + AES-256-GCM encrypted token for non-breaking resends)
    // Persist ZERO upfront selfie; selfie upload happens later on /guest/match/[token] in memory
    const rawMatchToken = generateGuestMatchToken();
    const matchTokenHash = hashMatchToken(rawMatchToken);
    const encryptedMatchToken = encryptData(rawMatchToken);
    const matchTokenExpiresAt = new Date(Date.now() + 180 * 86_400_000);
    const now = new Date();
    const optedIntoOffers = Boolean(marketingOptIn);

    const guestLead = await prisma.guestLead.create({
      data: {
        tenantId,
        bookingId: validatedBookingId,
        selectionId: validatedSelectionId,
        guestName: guestName.trim(),
        whatsappNumber: cleanPhone,
        selfieImageUrl: null,
        consentAcceptedAt: now,
        marketingOptIn: optedIntoOffers,
        marketingOptInAt: optedIntoOffers ? now : null,
        eventTagLabel: eventTagLabel || null,
        eventDateSnapshot,
        isMatched: false,
        matchedPhotosCount: 0,
        matchTokenHash,
        encryptedMatchToken,
        matchTokenExpiresAt,
      },
    });

    return {
      success: true,
      data: {
        id: guestLead.id,
        guestName: guestLead.guestName,
        whatsappNumber: guestLead.whatsappNumber,
        eventTitle: eventTagLabel,
        matchToken: matchReady ? rawMatchToken : undefined,
        matchReady,
      },
    };
  } catch (error: any) {
    console.error('[GuestAction] submitGuestLeadAction error:', error);
    return {
      success: false,
      error: error.message || 'Failed to submit guest details. Please try again.',
    };
  }
}

/**
 * Server action to fetch active and recent events for a tenant.
 */
export async function getTenantActiveEventsAction(tenantId: string) {
  try {
    if (!tenantId) {
      return { success: false, error: 'Tenant ID required', data: [] };
    }

    const events = await prisma.eventBooking.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: { not: EventBookingStatus.CANCELLED },
      },
      select: {
        id: true,
        title: true,
        bookingNumber: true,
        startDate: true,
        location: true,
      },
      orderBy: {
        startDate: 'desc',
      },
      take: 25,
    });

    return { success: true, data: events };
  } catch (error: any) {
    console.error('[GuestAction] getTenantActiveEventsAction error:', error);
    return { success: false, error: error.message, data: [] };
  }
}
