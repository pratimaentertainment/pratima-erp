import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  canTransitionGuestOrderStatus,
  generateGuestDownloadToken,
  hashDownloadToken,
  verifyTenantRazorpayPaymentSignature,
} from '@/lib/payments/guest-payment-utils';
import { getDecryptedTenantGateway } from '@/services/payments/tenant-razorpay.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const verifyGuestOrderSchema = z.object({
  tenantId: z.string().uuid('Invalid studio identifier'),
  guestLeadId: z.string().uuid('Invalid guest registration ID'),
  orderId: z.string().min(1, 'Order ID is required'),
  razorpayOrderId: z.string().min(1, 'Razorpay Order ID is required'),
  razorpayPaymentId: z.string().min(1, 'Razorpay Payment ID is required'),
  razorpaySignature: z.string().min(1, 'Razorpay signature is required'),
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

    const parsed = verifyGuestOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Validation failed.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const {
      tenantId,
      guestLeadId,
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    } = parsed.data;

    const order = await prisma.guestPhotoOrder.findFirst({
      where: {
        id: orderId,
        tenantId,
        guestLeadId,
        razorpayOrderId,
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        maxDownloads: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: 'Guest order not found for this studio and guest.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (order.status === 'PAID') {
      return NextResponse.json(
        {
          success: true,
          idempotent: true,
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: 'PAID',
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (!canTransitionGuestOrderStatus(order.status, 'PAID')) {
      return NextResponse.json(
        { success: false, error: `Order in status "${order.status}" cannot be verified.` },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    const gateway = await getDecryptedTenantGateway(tenantId);
    if (!gateway?.keySecret) {
      return NextResponse.json(
        { success: false, error: 'Studio Razorpay configuration unavailable.' },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    const validSig = verifyTenantRazorpayPaymentSignature({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      signature: razorpaySignature,
      keySecret: gateway.keySecret,
    });

    if (!validSig) {
      return NextResponse.json(
        { success: false, error: 'Invalid payment signature.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const rawToken = generateGuestDownloadToken();
    const accessTokenHash = hashDownloadToken(rawToken);
    const accessExpiresAt = new Date(
      Date.now() + Math.max(1, Math.min(365, gateway.accessExpiryDays || 30)) * 86_400_000
    );

    const updated = await prisma.guestPhotoOrder.updateMany({
      where: {
        id: order.id,
        tenantId,
        guestLeadId,
        status: { in: ['PENDING', 'FAILED'] },
      },
      data: {
        status: 'PAID',
        razorpayPaymentId,
        razorpaySignature,
        verifiedAt: new Date(),
        accessExpiresAt,
        accessTokenHash,
      },
    });

    if (updated.count === 0) {
      return NextResponse.json(
        {
          success: true,
          idempotent: true,
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: 'PAID',
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: 'PAID',
        downloadToken: rawToken,
        accessExpiresAt: accessExpiresAt.toISOString(),
        maxDownloads: order.maxDownloads,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[GUEST_RAZORPAY_VERIFY_ERROR]', (error as Error)?.message || 'Internal error');
    return NextResponse.json(
      { success: false, error: 'Failed to verify guest Razorpay payment.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
