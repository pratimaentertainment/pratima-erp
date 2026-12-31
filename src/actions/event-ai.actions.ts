'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';

/**
 * Returns AI Face Recognition unlock status for an event booking, along with the tenant's current AI event credit balance.
 */
export async function getEventAiStatusAction(eventId: string) {
  try {
    const session = await auth();
    const tenantId = (session?.user as any)?.tenantId;

    if (!session?.user || !tenantId) {
      return { success: false, error: 'Unauthorized: Authentication required.' };
    }

    const [booking, tenant] = await Promise.all([
      prisma.eventBooking.findFirst({
        where: { id: eventId, tenantId, deletedAt: null },
        select: {
          id: true,
          title: true,
          bookingNumber: true,
          aiFaceRecognitionUnlocked: true,
          aiUnlockedAt: true,
        },
      }),
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          id: true,
          aiEventCredits: true,
          subscription: {
            include: { plan: true },
          },
        },
      }),
    ]);

    if (!booking) {
      return { success: false, error: 'Event booking not found.' };
    }

    const isPlanInbuilt = Boolean(
      tenant?.subscription?.plan?.includedAddons?.includes('AI_FACE_RECOGNITION') ||
      tenant?.subscription?.plan?.includedAddons?.includes('AI_FACE_RECOGNITION_SINGLE')
    );

    return {
      success: true,
      data: {
        booking: {
          id: booking.id,
          title: booking.title,
          bookingNumber: booking.bookingNumber,
          aiFaceRecognitionUnlocked: isPlanInbuilt || booking.aiFaceRecognitionUnlocked,
          aiUnlockedAt: booking.aiUnlockedAt ? booking.aiUnlockedAt.toISOString() : null,
        },
        aiEventCredits: tenant?.aiEventCredits ?? 0,
        isPlanInbuilt,
      },
    };
  } catch (error: any) {
    console.error('[getEventAiStatusAction] Error:', error);
    return {
      success: false,
      error: error.message || 'Failed to fetch AI face recognition status.',
    };
  }
}

/**
 * Redeems 1 prepaid AI event credit to unlock AI Face Recognition for the specified event booking.
 */
export async function redeemAiEventCreditAction(eventId: string) {
  try {
    const session = await auth();
    const tenantId = (session?.user as any)?.tenantId;

    if (!session?.user || !tenantId) {
      return { success: false, error: 'Unauthorized: Authentication required.' };
    }

    if (!eventId) {
      return { success: false, error: 'Event booking ID is required.' };
    }

    return {
      success: false,
      error: 'AI Face Search checkout is temporarily paused until the matching engine launches.',
    };
  } catch (error: any) {
    console.error('[redeemAiEventCreditAction] Error:', error);
    return {
      success: false,
      error: error.message || 'Failed to redeem AI event credit.',
    };
  }
}
