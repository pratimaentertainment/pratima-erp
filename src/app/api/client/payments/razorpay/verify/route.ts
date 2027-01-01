import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { PaymentMethod } from '@prisma/client';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { getClientPortalSession } from '@/actions/portal-auth.actions';
import { verifyTenantRazorpayPaymentSignature } from '@/lib/payments/guest-payment-utils';
import { canTransitionClientOrderStatus } from '@/lib/payments/client-online-payment-utils';
import { getDecryptedTenantGateway } from '@/services/payments/tenant-razorpay.service';
import {
  ensurePreSettlementInvoiceId,
  settleDocumentPaymentInTx,
} from '@/services/finance/client-payment-settlement.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const verifyClientOrderSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  razorpayOrderId: z.string().min(1, 'Razorpay Order ID is required'),
  razorpayPaymentId: z.string().min(1, 'Razorpay Payment ID is required'),
  razorpaySignature: z.string().min(1, 'Razorpay Signature is required'),
  quotationId: z.string().uuid().optional().nullable(),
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

    const parsed = verifyClientOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Validation failed.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature, quotationId } =
      parsed.data;

    const order = await prisma.clientPaymentOrder.findFirst({
      where: { id: orderId, razorpayOrderId },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: 'Payment order not found.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    // Verify caller holds the exact document authorization boundary
    if (order.sourceType === 'QUOTATION') {
      if (!order.quotationId || quotationId !== order.quotationId) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized quotation payment verification.' },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    } else {
      const [session, clientSession] = await Promise.all([
        auth().catch(() => null),
        getClientPortalSession().catch(() => null),
      ]);
      const sessionUser = session?.user as
        | { id?: string; email?: string; tenantId?: string }
        | undefined;

      const customer =
        clientSession?.customerId || sessionUser?.id
          ? await prisma.customer.findFirst({
              where: clientSession?.customerId
                ? { id: clientSession.customerId, tenantId: order.tenantId, deletedAt: null }
                : {
                    tenantId: order.tenantId,
                    OR: [
                      ...(sessionUser?.id ? [{ userId: sessionUser.id }] : []),
                      ...(sessionUser?.email ? [{ email: sessionUser.email }] : []),
                    ],
                    deletedAt: null,
                  },
              select: { id: true },
            })
          : null;

      const isStaffForTenant = Boolean(
        order.sourceType === 'INVOICE' && sessionUser?.tenantId === order.tenantId
      );

      if (!customer && !isStaffForTenant) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized payment verification session.' },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }
    }

    if (order.status === 'PAID' && order.recordedPaymentId) {
      return NextResponse.json(
        {
          success: true,
          alreadyPaid: true,
          orderId: order.id,
          orderNumber: order.orderNumber,
          recordedPaymentId: order.recordedPaymentId,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (!canTransitionClientOrderStatus(order.status, 'PAID') && order.status !== 'PAID') {
      return NextResponse.json(
        { success: false, error: `Order in status "${order.status}" cannot be verified.` },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    const gateway = await getDecryptedTenantGateway(order.tenantId);
    if (!gateway?.keySecret) {
      return NextResponse.json(
        { success: false, error: 'Studio Razorpay gateway configuration unavailable.' },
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

    const preResolvedInvoiceId = await ensurePreSettlementInvoiceId({
      tenantId: order.tenantId,
      invoiceId: order.invoiceId,
      bookingId: order.bookingId,
      quotationId: order.quotationId,
    });

    const txOutcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.clientPaymentOrder.updateMany({
        where: {
          id: order.id,
          tenantId: order.tenantId,
          razorpayOrderId,
          status: { in: ['PENDING', 'FAILED'] },
          recordedPaymentId: null,
        },
        data: {
          status: 'PAID',
          razorpayPaymentId,
          razorpaySignature,
          verifiedAt: new Date(),
        },
      });

      if (locked.count !== 1) {
        const latest = await tx.clientPaymentOrder.findUnique({
          where: { id: order.id },
          select: { status: true, recordedPaymentId: true, orderNumber: true },
        });
        if (latest?.status === 'PAID') {
          return {
            alreadyPaid: true,
            recordedPaymentId: latest.recordedPaymentId,
          };
        }
        throw new Error('Payment order state changed concurrently.');
      }

      const settled = await settleDocumentPaymentInTx({
        tx,
        tenantId: order.tenantId,
        sourceType: order.sourceType,
        quotationId: order.quotationId,
        invoiceId: order.invoiceId,
        bookingId: order.bookingId,
        preResolvedInvoiceId,
        amountInr: order.amountPaise / 100,
        paymentMethod: PaymentMethod.BANK_TRANSFER,
        referenceNumber: razorpayPaymentId,
        payerName: order.payerName,
        note: `Razorpay BYOP online payment (${order.orderNumber})`,
        paymentDate: new Date(),
      });

      await tx.clientPaymentOrder.update({
        where: { id: order.id },
        data: {
          recordedPaymentId: settled.recordedPaymentId,
          invoiceId: settled.invoiceId,
          bookingId: settled.bookingId,
        },
      });

      return {
        alreadyPaid: false,
        recordedPaymentId: settled.recordedPaymentId,
      };
    });

    revalidatePath('/finance/invoices');
    revalidatePath('/finance/vouchers');
    revalidatePath('/finance/reports');
    revalidatePath('/finance/ledgers');
    revalidatePath('/operations/bookings');
    revalidatePath('/sales/quotations');
    revalidatePath('/customers');
    revalidatePath('/dashboard');
    revalidatePath('/portal/dashboard');
    if (order.quotationId) {
      revalidatePath(`/quote/${order.quotationId}`);
    }

    return NextResponse.json(
      {
        success: true,
        alreadyPaid: txOutcome.alreadyPaid,
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: 'PAID',
        recordedPaymentId: txOutcome.recordedPaymentId,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[CLIENT_RAZORPAY_VERIFY_ERROR]', (error as Error)?.message || 'Internal error');
    return NextResponse.json(
      { success: false, error: 'Failed to verify client online payment.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
