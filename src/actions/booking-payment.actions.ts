'use server';

import { prisma } from '@/lib/prisma';
import { auth } from '@/auth';
import { getActiveContext } from '@/lib/context';
import { revalidatePath } from 'next/cache';
import { Prisma, PaymentMethod, InvoiceStatus } from '@prisma/client';
import { NumberSeriesService } from '@/services/number-series.service';
import { PaymentService } from '@/services/finance/payment.service';
import { AccountingSyncService } from '@/services/accounting-sync.service';
import { serializePrisma } from '@/lib/serialize';

export interface RecordBookingPaymentInput {
  bookingId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  paymentDate?: string | Date;
  transactionRef?: string;
  notes?: string;
  totalAgreedAmountIfNoInvoice?: number;
}

export async function getBookingPaymentContextAction(bookingId: string) {
  try {
    const session = await auth();
    const user = session?.user as any;
    if (!user?.tenantId) {
      return { success: false, error: 'Unauthorized session' };
    }

    const tenantId = user.tenantId as string;

    const booking = await prisma.eventBooking.findFirst({
      where: {
        id: bookingId,
        tenantId,
        deletedAt: null,
      },
      include: {
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            customerCode: true,
          },
        },
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            grandTotal: true,
            paidAmount: true,
            balanceDue: true,
            status: true,
          },
        },
        quotation: {
          select: {
            id: true,
            totalAmount: true,
          },
        },
      },
    });

    if (!booking) {
      return { success: false, error: 'Booking not found' };
    }

    const hasInvoice = Boolean(booking.invoice);
    const totalAmount = hasInvoice
      ? Number(booking.invoice?.grandTotal || 0)
      : booking.quotation
      ? Number(booking.quotation.totalAmount || 0)
      : 0;

    const paidAmount = hasInvoice ? Number(booking.invoice?.paidAmount || 0) : 0;
    const balanceDue = hasInvoice ? Number(booking.invoice?.balanceDue || 0) : totalAmount;

    return {
      success: true,
      data: serializePrisma({
        bookingId: booking.id,
        bookingNumber: booking.bookingNumber,
        title: booking.title,
        customerId: booking.customer.id,
        clientName: `${booking.customer.firstName} ${booking.customer.lastName || ''}`.trim(),
        clientPhone: booking.customer.phone,
        hasInvoice,
        invoiceId: booking.invoice?.id || null,
        invoiceNumber: booking.invoice?.invoiceNumber || null,
        invoiceStatus: booking.invoice?.status || null,
        totalAmount,
        paidAmount,
        balanceDue,
      }),
    };
  } catch (error: any) {
    console.error('[GET_BOOKING_PAYMENT_CONTEXT_ERROR]', error);
    return { success: false, error: error.message || 'Failed to load booking payment context' };
  }
}

export async function recordBookingPaymentAction(input: RecordBookingPaymentInput) {
  try {
    const session = await auth();
    const user = session?.user as any;
    if (!user?.tenantId) {
      return { success: false, error: 'Unauthorized: Missing tenant session' };
    }

    const tenantId = user.tenantId as string;
    const context = await getActiveContext();
    const branchId = (context?.activeBranch?.id as string) || user.branchId;

    if (!input.bookingId) {
      return { success: false, error: 'Booking ID is required' };
    }

    const paymentAmount = Number(input.amount);
    if (isNaN(paymentAmount) || paymentAmount <= 0) {
      return { success: false, error: 'Payment amount must be greater than zero' };
    }

    // 1. Fetch booking with invoice and relations
    const booking = await prisma.eventBooking.findFirst({
      where: {
        id: input.bookingId,
        tenantId,
        deletedAt: null,
      },
      include: {
        invoice: {
          include: {
            payments: true,
          },
        },
        quotation: true,
        customer: true,
      },
    });

    if (!booking) {
      return { success: false, error: 'Event booking not found in active tenant' };
    }

    const pDate = input.paymentDate ? new Date(input.paymentDate) : new Date();

    // 2. Execute within an atomic Prisma transaction
    const result = await prisma.$transaction(async (tx) => {
      let targetInvoiceId = booking.invoiceId;
      let createdInvoice = null;

      // Auto-Invoice Fallback: If no invoice exists, generate primary invoice first
      if (!targetInvoiceId || !booking.invoice) {
        let totalAgreed = 0;
        if (input.totalAgreedAmountIfNoInvoice && Number(input.totalAgreedAmountIfNoInvoice) > 0) {
          totalAgreed = Number(input.totalAgreedAmountIfNoInvoice);
        } else if (booking.quotation?.totalAmount && Number(booking.quotation.totalAmount) > 0) {
          totalAgreed = Number(booking.quotation.totalAmount);
        } else {
          totalAgreed = paymentAmount; // Fallback to current payment as initial agreed amount
        }

        const grandTotal = new Prisma.Decimal(totalAgreed);
        const invoiceNumber = await NumberSeriesService.getNextNumber(tx, tenantId, 'INVOICE');

        createdInvoice = await tx.invoice.create({
          data: {
            tenantId,
            branchId: booking.branchId || branchId,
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
            notes: `Auto-generated primary invoice for Booking ${booking.bookingNumber}: ${booking.title}`,
            createdById: user.id,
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

        // Link newly created invoice to the booking
        await tx.eventBooking.update({
          where: { id: booking.id },
          data: { invoiceId: createdInvoice.id },
        });

        // Post REVENUE Accrual Voucher before settling AR via PaymentService
        await AccountingSyncService.syncInvoiceRevenueToAccounts({
          invoiceId: createdInvoice.id,
          tenantId,
          userId: user.id,
          tx,
        });

        targetInvoiceId = createdInvoice.id;
      }

      // 3. Delegate to PaymentService with the active transaction
      const paymentResult = await PaymentService.recordPayment({
        invoiceId: targetInvoiceId,
        amount: paymentAmount,
        paymentMethod: input.paymentMethod,
        transactionRef: input.transactionRef?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        paymentDate: pDate,
        tenantId,
        userId: user.id,
        branchId: booking.branchId || branchId,
        tx,
      });

      return {
        paymentResult,
        createdInvoice,
      };
    });

    // 4. Revalidate all impacted routes
    revalidatePath('/operations/bookings');
    revalidatePath(`/operations/bookings/${booking.id}`);
    revalidatePath('/finance/invoices');
    revalidatePath(`/customers/${booking.customerId}`);
    revalidatePath('/dashboard');

    return {
      success: true,
      message: `Payment of ₹${paymentAmount.toLocaleString('en-IN')} recorded successfully!`,
      data: serializePrisma(result),
    };
  } catch (error: any) {
    console.error('[RECORD_BOOKING_PAYMENT_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to record payment',
    };
  }
}
