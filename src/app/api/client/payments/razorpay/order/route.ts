import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { getClientPortalSession } from '@/actions/portal-auth.actions';
import { isValidRazorpayKeyIdForMode } from '@/lib/payments/guest-payment-utils';
import { rupeesToPaiseSafe } from '@/lib/payments/manual-payment-claim-utils';
import {
  CLIENT_PAYMENT_DOMAIN,
  computeServerAllowedClientPayPaise,
  generateClientOrderNumber,
  resolveClientRazorpayModeFlags,
} from '@/lib/payments/client-online-payment-utils';
import {
  createTenantRazorpayOrder,
  getDecryptedTenantGateway,
} from '@/services/payments/tenant-razorpay.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const ELIGIBLE_QUOTATION_STATUSES = new Set([
  'ACCEPTED',
  'APPROVED',
  'CONVERTED',
  'WON',
  'SENT',
  'VIEWED',
]);

const createClientOrderSchema = z.object({
  sourceType: z.enum(['QUOTATION', 'PORTAL', 'INVOICE']),
  quotationId: z.string().uuid().optional().nullable(),
  invoiceId: z.string().uuid().optional().nullable(),
  bookingId: z.string().uuid().optional().nullable(),
  requestedAmountInr: z.coerce.number().positive().optional().nullable(),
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

    const parsed = createClientOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || 'Validation failed.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { sourceType, quotationId, invoiceId, bookingId, requestedAmountInr } = parsed.data;

    let tenantId: string | null = null;
    let resolvedQuotationId: string | null = quotationId || null;
    let resolvedInvoiceId: string | null = invoiceId || null;
    let resolvedBookingId: string | null = bookingId || null;
    let payerName = 'Client';
    let payerPhone: string | null = null;
    let payerEmail: string | null = null;
    let balanceDuePaise: number | null = null;
    let advanceRequiredPaise: number | null = null;
    let totalAmountPaise: number | null = null;

    if (sourceType === 'QUOTATION') {
      if (!quotationId) {
        return NextResponse.json(
          { success: false, error: 'Quotation ID is required.' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const quotation = await prisma.quotation.findUnique({
        where: { id: quotationId },
        include: {
          lead: {
            include: {
              tenant: { select: { id: true, isActive: true, deletedAt: true } },
              customer: {
                select: { firstName: true, lastName: true, phone: true, whatsapp: true, email: true },
              },
            },
          },
          quotationRevisions: {
            orderBy: { revisionNumber: 'desc' },
            take: 1,
            select: { tenantId: true, grandTotal: true, totalAmount: true },
          },
          invoice: {
            select: { id: true, status: true, grandTotal: true, balanceDue: true },
          },
          eventBooking: {
            select: { id: true, invoiceId: true },
          },
        },
      });

      if (!quotation) {
        return NextResponse.json(
          { success: false, error: 'Quotation not found.' },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      tenantId = quotation.lead?.tenantId || quotation.quotationRevisions?.[0]?.tenantId || null;
      const tenantActive = quotation.lead?.tenant
        ? quotation.lead.tenant.isActive && !quotation.lead.tenant.deletedAt
        : Boolean(tenantId);

      if (!tenantId || !tenantActive) {
        return NextResponse.json(
          { success: false, error: 'Studio account is unavailable.' },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      const quoteStatus = String(quotation.status || '').toUpperCase();
      if (!ELIGIBLE_QUOTATION_STATUSES.has(quoteStatus)) {
        return NextResponse.json(
          { success: false, error: 'This quotation is not eligible for advance payment.' },
          { status: 409, headers: NO_STORE_HEADERS }
        );
      }

      resolvedQuotationId = quotation.id;
      resolvedInvoiceId = quotation.invoice?.id || quotation.eventBooking?.invoiceId || null;
      resolvedBookingId = quotation.eventBooking?.id || null;

      const cust = quotation.lead?.customer;
      if (cust) {
        payerName = `${cust.firstName} ${cust.lastName || ''}`.trim() || 'Client';
        payerPhone = cust.whatsapp || cust.phone || null;
        payerEmail = cust.email || null;
      }

      const totalInr = Number(
        quotation.invoice?.grandTotal ??
          quotation.quotationRevisions?.[0]?.grandTotal ??
          quotation.totalAmount ??
          0
      );
      totalAmountPaise = rupeesToPaiseSafe(totalInr);

      const advInr =
        quotation.advanceRequired != null
          ? Number(quotation.advanceRequired)
          : Math.round(totalInr * 0.5);
      advanceRequiredPaise = rupeesToPaiseSafe(advInr);

      if (quotation.invoice) {
        const dueNum = Number(quotation.invoice.balanceDue);
        balanceDuePaise = dueNum <= 0 ? 0 : rupeesToPaiseSafe(dueNum);
      }
    } else {
      // PORTAL or INVOICE: verify authenticated client session or ERP staff tenant session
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
                ? { id: clientSession.customerId, deletedAt: null }
                : {
                    OR: [
                      ...(sessionUser?.id ? [{ userId: sessionUser.id }] : []),
                      ...(sessionUser?.email ? [{ email: sessionUser.email }] : []),
                    ],
                    deletedAt: null,
                  },
              select: {
                id: true,
                tenantId: true,
                firstName: true,
                lastName: true,
                phone: true,
                whatsapp: true,
                email: true,
              },
            })
          : null;

      if (sourceType === 'PORTAL' && !customer) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized: Client Portal session required.' },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      if (!customer && !sessionUser?.tenantId) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized: Active session required.' },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const activeTenantId = customer ? customer.tenantId : (sessionUser!.tenantId as string);
      tenantId = activeTenantId;

      if (invoiceId) {
        const targetInvoice = await prisma.invoice.findFirst({
          where: {
            id: invoiceId,
            tenantId: activeTenantId,
            ...(customer ? { customerId: customer.id } : {}),
            deletedAt: null,
          },
          include: {
            customer: {
              select: { firstName: true, lastName: true, phone: true, whatsapp: true, email: true },
            },
          },
        });

        if (!targetInvoice) {
          return NextResponse.json(
            { success: false, error: 'Target invoice not found.' },
            { status: 404, headers: NO_STORE_HEADERS }
          );
        }

        resolvedInvoiceId = targetInvoice.id;
        resolvedQuotationId = targetInvoice.quotationId;
        const dueNum = Number(targetInvoice.balanceDue);
        balanceDuePaise = dueNum <= 0 ? 0 : rupeesToPaiseSafe(dueNum);
        totalAmountPaise = rupeesToPaiseSafe(Number(targetInvoice.grandTotal));
        payerName =
          `${targetInvoice.customer.firstName} ${targetInvoice.customer.lastName || ''}`.trim() ||
          'Client';
        payerPhone = targetInvoice.customer.whatsapp || targetInvoice.customer.phone || null;
        payerEmail = targetInvoice.customer.email || null;
      }

      if (bookingId) {
        const targetBooking = await prisma.eventBooking.findFirst({
          where: {
            id: bookingId,
            tenantId: activeTenantId,
            ...(customer ? { customerId: customer.id } : {}),
            deletedAt: null,
          },
          include: {
            invoice: { select: { id: true, grandTotal: true, balanceDue: true } },
            quotation: { select: { id: true, totalAmount: true, advanceRequired: true } },
            customer: {
              select: { firstName: true, lastName: true, phone: true, whatsapp: true, email: true },
            },
          },
        });

        if (!targetBooking) {
          return NextResponse.json(
            { success: false, error: 'Target booking not found.' },
            { status: 404, headers: NO_STORE_HEADERS }
          );
        }

        resolvedBookingId = targetBooking.id;
        if (!resolvedInvoiceId && targetBooking.invoice) {
          resolvedInvoiceId = targetBooking.invoice.id;
          const dueNum = Number(targetBooking.invoice.balanceDue);
          balanceDuePaise = dueNum <= 0 ? 0 : rupeesToPaiseSafe(dueNum);
          totalAmountPaise = rupeesToPaiseSafe(Number(targetBooking.invoice.grandTotal));
        }
        if (!resolvedQuotationId && targetBooking.quotationId) {
          resolvedQuotationId = targetBooking.quotationId;
        }
        if (totalAmountPaise === null && targetBooking.quotation?.totalAmount) {
          totalAmountPaise = rupeesToPaiseSafe(Number(targetBooking.quotation.totalAmount));
        }
        if (advanceRequiredPaise === null && targetBooking.quotation?.advanceRequired) {
          advanceRequiredPaise = rupeesToPaiseSafe(Number(targetBooking.quotation.advanceRequired));
        }
        payerName =
          `${targetBooking.customer.firstName} ${targetBooking.customer.lastName || ''}`.trim() ||
          payerName;
        payerPhone =
          targetBooking.customer.whatsapp || targetBooking.customer.phone || payerPhone;
        payerEmail = targetBooking.customer.email || payerEmail;
      }

      if (!resolvedInvoiceId && !resolvedBookingId) {
        return NextResponse.json(
          { success: false, error: 'No target invoice or booking specified.' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
    }

    const gateway = await getDecryptedTenantGateway(tenantId);
    const modeFlags = resolveClientRazorpayModeFlags(gateway);
    if (
      !gateway ||
      !modeFlags.canShowOnlineCheckout ||
      !gateway.razorpayKeyId ||
      !gateway.keySecret ||
      !isValidRazorpayKeyIdForMode(gateway.razorpayKeyId, gateway.razorpayMode)
    ) {
      return NextResponse.json(
        {
          success: false,
          code: 'CLIENT_ONLINE_PAYMENTS_DISABLED',
          error:
            'Online Razorpay payments are not enabled for this studio. Please pay via Manual UPI or Bank Transfer.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const requestedPaise =
      requestedAmountInr !== undefined && requestedAmountInr !== null
        ? rupeesToPaiseSafe(requestedAmountInr)
        : null;

    if (requestedAmountInr !== undefined && requestedAmountInr !== null && !requestedPaise) {
      return NextResponse.json(
        { success: false, error: 'Enter a valid positive INR amount.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const amountResult = computeServerAllowedClientPayPaise({
      sourceType,
      requestedPaise,
      balanceDuePaise,
      advanceRequiredPaise,
      totalAmountPaise,
    });

    if (!amountResult.ok) {
      return NextResponse.json(
        { success: false, error: amountResult.error },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    const orderNumber = generateClientOrderNumber();
    const razorpayOrder = await createTenantRazorpayOrder({
      keyId: gateway.razorpayKeyId,
      keySecret: gateway.keySecret,
      amountPaise: amountResult.amountPaise,
      currency: 'INR',
      receipt: orderNumber,
      notes: {
        paymentDomain: CLIENT_PAYMENT_DOMAIN,
        tenantId,
        sourceType,
        orderNumber,
      },
    });

    const created = await prisma.clientPaymentOrder.create({
      data: {
        tenantId,
        orderNumber,
        sourceType,
        quotationId: resolvedQuotationId,
        invoiceId: resolvedInvoiceId,
        bookingId: resolvedBookingId,
        payerName,
        payerPhone,
        payerEmail,
        amountPaise: amountResult.amountPaise,
        currency: 'INR',
        status: 'PENDING',
        razorpayOrderId: razorpayOrder.id,
      },
      select: {
        id: true,
        orderNumber: true,
        amountPaise: true,
        currency: true,
        razorpayOrderId: true,
      },
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          orderId: created.id,
          orderNumber: created.orderNumber,
          razorpayOrderId: created.razorpayOrderId,
          razorpayKeyId: gateway.razorpayKeyId,
          amountPaise: created.amountPaise,
          currency: created.currency,
          mode: modeFlags.mode,
          feeNote: modeFlags.feeNote,
          prefill: {
            name: payerName,
            contact: payerPhone || '',
            email: payerEmail || '',
          },
        },
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[CLIENT_RAZORPAY_ORDER_ERROR]', (error as Error)?.message || 'Internal error');
    return NextResponse.json(
      { success: false, error: 'Failed to create studio online payment order.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
