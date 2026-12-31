import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  canTransitionGuestOrderStatus,
  verifyTenantRazorpayWebhookSignature,
} from '@/lib/payments/guest-payment-utils';
import { getDecryptedTenantGateway } from '@/services/payments/tenant-razorpay.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ tenantId: string }> }
) {
  try {
    const { tenantId } = await context.params;
    if (!tenantId || !UUID_REGEX.test(tenantId)) {
      return NextResponse.json(
        { error: 'Invalid tenant identifier.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rawBody = await req.text();
    const signatureHeader = req.headers.get('x-razorpay-signature');

    if (!rawBody || !signatureHeader) {
      return NextResponse.json(
        { error: 'Missing webhook payload or signature.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const gateway = await getDecryptedTenantGateway(tenantId);
    if (!gateway?.webhookSecret) {
      return NextResponse.json(
        { error: 'Tenant webhook secret not configured.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const validSignature = verifyTenantRazorpayWebhookSignature({
      rawBody,
      signatureHeader,
      webhookSecret: gateway.webhookSecret,
    });

    if (!validSignature) {
      return NextResponse.json(
        { error: 'Invalid webhook signature.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    let body: any;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON webhook body.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const event = String(body?.event || '');
    console.log(`[TENANT_RAZORPAY_WEBHOOK] event=${event}`);

    if (event === 'payment.captured' || event === 'order.paid') {
      const payment = body?.payload?.payment?.entity;
      const orderEntity = body?.payload?.order?.entity;
      const razorpayPaymentId = payment?.id ? String(payment.id) : null;
      const razorpayOrderId =
        payment?.order_id ? String(payment.order_id) : orderEntity?.id ? String(orderEntity.id) : null;
      const amount = Number(payment?.amount ?? orderEntity?.amount ?? 0);
      const currency = String(payment?.currency || orderEntity?.currency || 'INR').toUpperCase();

      if (!razorpayOrderId) {
        return NextResponse.json(
          { received: true, ignored: true },
          { status: 200, headers: NO_STORE_HEADERS }
        );
      }

      const order = await prisma.guestPhotoOrder.findFirst({
        where: { tenantId, razorpayOrderId },
        select: {
          id: true,
          status: true,
          amountPaise: true,
          currency: true,
        },
      });

      if (!order) {
        return NextResponse.json(
          { received: true, ignored: true },
          { status: 200, headers: NO_STORE_HEADERS }
        );
      }

      if (order.amountPaise !== amount || order.currency.toUpperCase() !== currency) {
        return NextResponse.json(
          { error: 'Amount or currency mismatch.' },
          { status: 422, headers: NO_STORE_HEADERS }
        );
      }

      if (order.status === 'PAID') {
        return NextResponse.json(
          { received: true, idempotent: true },
          { status: 200, headers: NO_STORE_HEADERS }
        );
      }

      if (canTransitionGuestOrderStatus(order.status, 'PAID')) {
        const accessExpiresAt = new Date(
          Date.now() + Math.max(1, Math.min(365, gateway.accessExpiryDays || 30)) * 86_400_000
        );
        await prisma.guestPhotoOrder.updateMany({
          where: {
            id: order.id,
            tenantId,
            status: { in: ['PENDING', 'FAILED'] },
          },
          data: {
            status: 'PAID',
            ...(razorpayPaymentId ? { razorpayPaymentId } : {}),
            verifiedAt: new Date(),
            accessExpiresAt,
          },
        });
      }

      return NextResponse.json({ received: true }, { status: 200, headers: NO_STORE_HEADERS });
    }

    if (event === 'payment.failed') {
      const payment = body?.payload?.payment?.entity;
      const razorpayOrderId = payment?.order_id ? String(payment.order_id) : null;
      if (razorpayOrderId) {
        await prisma.guestPhotoOrder.updateMany({
          where: {
            tenantId,
            razorpayOrderId,
            status: 'PENDING',
          },
          data: { status: 'FAILED' },
        });
      }
      return NextResponse.json({ received: true }, { status: 200, headers: NO_STORE_HEADERS });
    }

    if (event === 'refund.processed') {
      const refund = body?.payload?.refund?.entity;
      const razorpayPaymentId = refund?.payment_id ? String(refund.payment_id) : null;
      if (razorpayPaymentId) {
        await prisma.guestPhotoOrder.updateMany({
          where: {
            tenantId,
            razorpayPaymentId,
            status: 'PAID',
          },
          data: { status: 'REFUNDED' },
        });
      }
      return NextResponse.json({ received: true }, { status: 200, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json({ received: true, ignored: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error('[TENANT_RAZORPAY_WEBHOOK_ERROR]', (error as Error)?.message || 'Internal error');
    return NextResponse.json(
      { error: 'Webhook processing error.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
