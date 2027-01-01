import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  GUEST_ORDER_SCOPE,
  computeGuestOrderTotalPaise,
  generateGuestDownloadToken,
  generateGuestOrderNumber,
  hashDownloadToken,
  isValidRazorpayKeyIdForMode,
  resolveEffectiveGuestDeliverySettings,
} from '@/lib/payments/guest-payment-utils';
import {
  createTenantRazorpayOrder,
  getDecryptedTenantGateway,
  validateGuestOrderItemRefs,
} from '@/services/payments/tenant-razorpay.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const createGuestOrderSchema = z.object({
  tenantId: z.string().uuid('Invalid studio identifier'),
  guestLeadId: z.string().uuid('Invalid guest registration ID'),
  buyerName: z.string().trim().min(2, 'Buyer name is required').max(120),
  buyerPhone: z.string().trim().min(8, 'Valid mobile number is required').max(20),
  buyerEmail: z.string().trim().email('Invalid email').optional().nullable().or(z.literal('')),
  itemRefs: z.array(z.string()).min(1, 'At least one photo must be selected').max(500),
  eventBookingId: z.string().uuid().optional().nullable(),
  selectionId: z.string().uuid().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody) {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request payload.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const parsed = createGuestOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || 'Validation failed.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const {
      tenantId,
      guestLeadId,
      buyerName,
      buyerPhone,
      buyerEmail,
      itemRefs,
      eventBookingId,
      selectionId,
    } = parsed.data;

    const refValidation = await validateGuestOrderItemRefs({
      tenantId,
      guestLeadId,
      eventBookingId: eventBookingId || null,
      rawItemRefs: itemRefs,
    });

    if (!refValidation.ok) {
      return NextResponse.json(
        {
          success: false,
          ...(refValidation.code ? { code: refValidation.code } : {}),
          error: refValidation.error,
        },
        { status: refValidation.status, headers: NO_STORE_HEADERS }
      );
    }

    const authoritativeSelectionId = refValidation.authoritativeSelectionId;

    const [gateway, selectionOverride] = await Promise.all([
      getDecryptedTenantGateway(tenantId),
      authoritativeSelectionId
        ? prisma.clientSelection.findFirst({
            where: { id: authoritativeSelectionId, tenantId, deletedAt: null },
            select: {
              id: true,
              guestDeliveryModeOverride: true,
              guestPhotoPricePaiseOverride: true,
            },
          })
        : Promise.resolve(null),
    ]);

    const effective = resolveEffectiveGuestDeliverySettings({
      studioGateway: gateway,
      selectionOverride,
    });

    if (effective.effectiveDeliveryMode !== 'PAID_UNLOCK') {
      return NextResponse.json(
        {
          success: false,
          code: 'EVENT_NOT_PAID_UNLOCK',
          error: 'Paid photo checkout is not required for this event.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (
      !gateway ||
      !gateway.razorpayEnabled ||
      !gateway.razorpayKeyId ||
      !gateway.keySecret ||
      !isValidRazorpayKeyIdForMode(gateway.razorpayKeyId, gateway.razorpayMode)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'Studio online Razorpay checkout is not configured.',
        },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    if (effective.effectivePhotoPricePaise < 100) {
      return NextResponse.json(
        {
          success: false,
          code: 'PRICE_NOT_CONFIGURED',
          error: 'Event photo unit price is not configured.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const unitPricePaise = effective.effectivePhotoPricePaise;
    const amountPaise = computeGuestOrderTotalPaise(
      refValidation.verifiedRefs.length,
      unitPricePaise
    );
    const orderNumber = generateGuestOrderNumber();
    const initialRawToken = generateGuestDownloadToken();
    const accessTokenHash = hashDownloadToken(initialRawToken);

    const razorpayOrder = await createTenantRazorpayOrder({
      keyId: gateway.razorpayKeyId,
      keySecret: gateway.keySecret,
      amountPaise,
      currency: 'INR',
      receipt: orderNumber,
      notes: {
        tenantId,
        guestLeadId: refValidation.guestLeadId,
        scopeType: GUEST_ORDER_SCOPE,
        orderNumber,
        itemCount: String(refValidation.verifiedRefs.length),
      },
    });

    const createdOrder = await prisma.guestPhotoOrder.create({
      data: {
        tenantId,
        orderNumber,
        guestLeadId: refValidation.guestLeadId,
        eventBookingId: eventBookingId || null,
        selectionId: authoritativeSelectionId || selectionId || null,
        scopeType: GUEST_ORDER_SCOPE,
        buyerName,
        buyerPhone,
        buyerEmail: buyerEmail ? buyerEmail : null,
        amountPaise,
        unitPricePaise,
        currency: 'INR',
        itemCount: refValidation.verifiedRefs.length,
        itemRefs: refValidation.verifiedRefs,
        paymentMethod: 'RAZORPAY_BYOP',
        status: 'PENDING',
        razorpayOrderId: razorpayOrder.id,
        accessTokenHash,
        maxDownloads: gateway.maxDownloadsPerOrder,
      },
      select: {
        id: true,
        orderNumber: true,
        razorpayOrderId: true,
        amountPaise: true,
        currency: true,
        itemCount: true,
      },
    });

    return NextResponse.json(
      {
        success: true,
        orderId: createdOrder.id,
        orderNumber: createdOrder.orderNumber,
        razorpayOrderId: createdOrder.razorpayOrderId,
        razorpayKeyId: gateway.razorpayKeyId,
        amountPaise: createdOrder.amountPaise,
        currency: createdOrder.currency,
        itemCount: createdOrder.itemCount,
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GUEST_RAZORPAY_ORDER_ERROR]', (error as Error)?.message || 'Internal error');
    return NextResponse.json(
      { success: false, error: (error as Error)?.message || 'Failed to create guest photo order.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
