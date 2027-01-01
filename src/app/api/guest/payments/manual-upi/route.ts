import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { normalizePaymentDetails } from '@/lib/validations/payment-details.schema';
import {
  GUEST_ORDER_SCOPE,
  computeGuestOrderTotalPaise,
  generateGuestDownloadToken,
  generateGuestOrderNumber,
  hashDownloadToken,
  normalizeUtrNumber,
  resolveEffectiveGuestDeliverySettings,
} from '@/lib/payments/guest-payment-utils';
import {
  getDecryptedTenantGateway,
  validateGuestOrderItemRefs,
} from '@/services/payments/tenant-razorpay.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const manualUpiOrderSchema = z.object({
  tenantId: z.string().uuid('Invalid studio identifier'),
  guestLeadId: z.string().uuid('Invalid guest registration ID'),
  buyerName: z.string().trim().min(2, 'Buyer name is required').max(120),
  buyerPhone: z.string().trim().min(8, 'Valid mobile number is required').max(20),
  buyerEmail: z.string().trim().email('Invalid email').optional().nullable().or(z.literal('')),
  itemRefs: z.array(z.string()).min(1, 'At least one photo must be selected').max(500),
  upiUtrNumber: z.string().trim().min(8, 'Valid UPI UTR reference is required').max(30),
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

    const parsed = manualUpiOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Validation failed.' },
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
      upiUtrNumber,
      eventBookingId,
      selectionId,
    } = parsed.data;

    const cleanUtr = normalizeUtrNumber(upiUtrNumber);
    if (!cleanUtr) {
      return NextResponse.json(
        {
          success: false,
          error: 'Enter a valid 8 to 22 character alphanumeric UPI UTR / transaction reference.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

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

    const [gateway, tenant, selectionOverride] = await Promise.all([
      getDecryptedTenantGateway(tenantId),
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { id: true, bankDetails: true },
      }),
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

    if (!gateway?.manualUpiEnabled) {
      return NextResponse.json(
        { success: false, error: 'Manual UPI payment submission is not enabled for this studio.' },
        { status: 403, headers: NO_STORE_HEADERS }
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

    const normalizedBank = normalizePaymentDetails(tenant?.bankDetails);
    if (!normalizedBank.upiId && !normalizedBank.upiQrImageUrl) {
      return NextResponse.json(
        { success: false, error: 'Studio UPI receiving details are not configured.' },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    const duplicateUtr = await prisma.guestPhotoOrder.findFirst({
      where: {
        tenantId,
        upiUtrNumber: cleanUtr,
        status: { notIn: ['REJECTED', 'FAILED', 'EXPIRED'] },
      },
      select: { id: true },
    });

    if (duplicateUtr) {
      return NextResponse.json(
        {
          success: false,
          error: 'This UPI UTR reference number has already been submitted.',
        },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    const unitPricePaise = effective.effectivePhotoPricePaise;
    const amountPaise = computeGuestOrderTotalPaise(
      refValidation.verifiedRefs.length,
      unitPricePaise
    );
    const orderNumber = generateGuestOrderNumber();
    const initialRawToken = generateGuestDownloadToken();

    // Never return an unlocked download token until the studio approves this UTR order.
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
        paymentMethod: 'MANUAL_UPI',
        status: 'AWAITING_VERIFICATION',
        upiUtrNumber: cleanUtr,
        upiSubmittedAt: new Date(),
        accessTokenHash: hashDownloadToken(initialRawToken),
        maxDownloads: gateway.maxDownloadsPerOrder,
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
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
        status: createdOrder.status,
        amountPaise: createdOrder.amountPaise,
        currency: createdOrder.currency,
        itemCount: createdOrder.itemCount,
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GUEST_MANUAL_UPI_ORDER_ERROR]', (error as Error)?.message || 'Internal error');
    return NextResponse.json(
      { success: false, error: (error as Error)?.message || 'Failed to submit UPI payment reference.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
