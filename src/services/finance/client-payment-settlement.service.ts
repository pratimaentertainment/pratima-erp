import { prisma } from '@/lib/prisma';
import { InvoiceStatus, PaymentMethod, Prisma } from '@prisma/client';
import { InvoiceService } from '@/services/finance/invoice.service';
import { PaymentService } from '@/services/finance/payment.service';
import { NumberSeriesService } from '@/services/number-series.service';
import { AccountingSyncService } from '@/services/accounting-sync.service';

export interface PreResolveInvoiceParams {
  tenantId: string;
  invoiceId?: string | null;
  bookingId?: string | null;
  quotationId?: string | null;
  userId?: string | null;
}

/**
 * Resolves (or idempotently generates from Quotation) the target Invoice ID
 * before entering the settlement Prisma transaction.
 */
export async function ensurePreSettlementInvoiceId(
  params: PreResolveInvoiceParams
): Promise<string | null> {
  if (params.invoiceId) {
    return params.invoiceId;
  }

  if (params.bookingId) {
    const existingBooking = await prisma.eventBooking.findFirst({
      where: { id: params.bookingId, tenantId: params.tenantId, deletedAt: null },
      select: { invoiceId: true, quotationId: true },
    });
    if (existingBooking?.invoiceId) {
      return existingBooking.invoiceId;
    }
    if (existingBooking?.quotationId) {
      const gen = await InvoiceService.generateInvoiceFromQuotation(
        existingBooking.quotationId,
        params.tenantId,
        undefined,
        params.userId || undefined
      );
      if (gen?.id) {
        return gen.id;
      }
    }
  }

  if (params.quotationId) {
    const quote = await prisma.quotation.findFirst({
      where: { id: params.quotationId, lead: { tenantId: params.tenantId } },
      select: { id: true, invoice: { select: { id: true } } },
    });
    if (quote?.invoice?.id) {
      return quote.invoice.id;
    }
    if (quote) {
      const gen = await InvoiceService.generateInvoiceFromQuotation(
        quote.id,
        params.tenantId,
        undefined,
        params.userId || undefined
      );
      if (gen?.id) {
        return gen.id;
      }
    }
  }

  return null;
}

export interface SettleDocumentPaymentParams {
  tx: Prisma.TransactionClient;
  tenantId: string;
  sourceType: string;
  quotationId?: string | null;
  invoiceId?: string | null;
  bookingId?: string | null;
  preResolvedInvoiceId?: string | null;
  amountInr: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string;
  payerName: string;
  note?: string | null;
  paymentDate?: Date;
  recordedByUserId?: string | null;
}

export interface SettleDocumentPaymentResult {
  paymentResult: any;
  recordedPaymentId: string | null;
  invoiceId: string;
  bookingId: string | null;
}

/**
 * Single source of truth for atomic client payment settlement inside an active Prisma $transaction:
 * ensures an invoice exists (or auto-creates primary booking invoice + REVENUE accrual),
 * then delegates to PaymentService.recordPayment for receipt creation, invoice balances,
 * booking confirmation, and double-entry General Ledger sync.
 */
export async function settleDocumentPaymentInTx(
  params: SettleDocumentPaymentParams
): Promise<SettleDocumentPaymentResult> {
  const { tx, tenantId } = params;
  const effectiveUserId = params.recordedByUserId || undefined;

  let resolvedInvoiceId = params.preResolvedInvoiceId || params.invoiceId || null;
  let resolvedBranchId: string | undefined;

  if (resolvedInvoiceId) {
    const inv = await tx.invoice.findFirst({
      where: { id: resolvedInvoiceId, tenantId, deletedAt: null },
      select: { id: true, branchId: true },
    });
    if (!inv) {
      throw new Error('Linked invoice could not be found in this studio.');
    }
    resolvedBranchId = inv.branchId;
  } else if (params.bookingId) {
    const booking = await tx.eventBooking.findFirst({
      where: { id: params.bookingId, tenantId, deletedAt: null },
      include: { quotation: true },
    });
    if (!booking) {
      throw new Error('Linked booking was not found.');
    }

    if (booking.invoiceId) {
      resolvedInvoiceId = booking.invoiceId;
      resolvedBranchId = booking.branchId;
    } else {
      const totalAgreed =
        booking.quotation?.totalAmount && Number(booking.quotation.totalAmount) > 0
          ? Number(booking.quotation.totalAmount)
          : params.amountInr;
      const grandTotal = new Prisma.Decimal(totalAgreed);
      const invoiceNumber = await NumberSeriesService.getNextNumber(
        tx,
        tenantId,
        'INVOICE'
      );

      const createdInv = await tx.invoice.create({
        data: {
          tenantId,
          branchId: booking.branchId,
          customerId: booking.customerId,
          leadId: booking.leadId,
          quotationId: booking.quotationId,
          invoiceNumber,
          status: InvoiceStatus.UNPAID,
          subtotal: grandTotal,
          taxAmount: new Prisma.Decimal(0),
          discountAmount: new Prisma.Decimal(0),
          grandTotal,
          paidAmount: new Prisma.Decimal(0),
          balanceDue: grandTotal,
          issueDate: new Date(),
          dueDate: new Date(booking.startDate),
          notes: `Auto-generated primary invoice for Booking ${booking.bookingNumber}`,
          createdById: effectiveUserId,
          items: {
            create: [
              {
                tenantId,
                itemType: 'SERVICE',
                name: `${booking.title} - Photography & Coverage`,
                quantity: 1,
                unitPrice: grandTotal,
                taxAmount: new Prisma.Decimal(0),
                discountAmount: new Prisma.Decimal(0),
                totalPrice: grandTotal,
              },
            ],
          },
        },
      });

      await tx.eventBooking.update({
        where: { id: booking.id },
        data: { invoiceId: createdInv.id },
      });

      await AccountingSyncService.syncInvoiceRevenueToAccounts({
        invoiceId: createdInv.id,
        tenantId,
        userId: effectiveUserId,
        tx,
      });

      resolvedInvoiceId = createdInv.id;
      resolvedBranchId = booking.branchId;
    }
  }

  if (!resolvedInvoiceId) {
    throw new Error(
      'No linked invoice or booking found for payment settlement. Please generate an invoice first.'
    );
  }

  const paymentResult = await PaymentService.recordPayment({
    invoiceId: resolvedInvoiceId,
    amount: params.amountInr,
    paymentMethod: params.paymentMethod,
    transactionRef: params.referenceNumber,
    notes: params.note?.trim() || `${params.sourceType} payment by ${params.payerName}`,
    paymentDate: params.paymentDate || new Date(),
    tenantId,
    userId: effectiveUserId,
    branchId: resolvedBranchId,
    tx,
  });

  const recordedPaymentId: string | null = paymentResult?.payment?.id || null;
  const confirmedBookingId: string | null =
    params.bookingId || paymentResult?.booking?.id || null;

  return {
    paymentResult,
    recordedPaymentId,
    invoiceId: resolvedInvoiceId,
    bookingId: confirmedBookingId,
  };
}
