'use server';

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { auth } from '@/auth';
import { getActiveContext } from '@/lib/context';
import { NumberSeriesService } from '@/services/number-series.service';
import { FranchiseRoyaltyService } from '@/services/franchise-royalty.service';
import { buildDefaultWorkflowTasks } from '@/lib/constants/workflow-tasks';
import { AccountingSyncService } from '@/services/accounting-sync.service';
import { revalidatePath } from 'next/cache';
import { serializePrisma } from '@/lib/serialize';
import {
  EventBookingStatus,
  JourneyStatus,
  PaymentMethod,
  PaymentStatus,
  PostProductionStatus,
  SelectionStatus,
  Prisma,
} from '@prisma/client';
import { z } from 'zod';

const directBookingSchema = z.object({
  // Client Details
  clientName: z.string().min(2, 'Client name must be at least 2 characters').trim(),
  clientPhone: z.string().min(5, 'Phone number must be at least 5 digits').trim(),
  clientEmail: z.string().email('Invalid email address').optional().nullable().or(z.literal('').transform(() => null)),
  clientCity: z.string().optional().nullable().or(z.literal('').transform(() => null)),
  clientAddress: z.string().optional().nullable().or(z.literal('').transform(() => null)),

  // Booking Details
  title: z.string().min(2, 'Booking title is required').trim(),
  category: z.string().default('Wedding'),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().optional().nullable().or(z.literal('').transform(() => null)),
  location: z.string().optional().nullable().or(z.literal('').transform(() => null)),
  notes: z.string().optional().nullable().or(z.literal('').transform(() => null)),

  // Package & Financials
  packageId: z.string().uuid().optional().nullable().or(z.literal('').transform(() => null)),
  packageName: z.string().optional().nullable(),
  agreedTotalAmount: z.coerce.number().min(0, 'Agreed amount must be non-negative'),
  advancePaymentAmount: z.coerce.number().min(0, 'Advance payment must be non-negative').default(0),
  paymentMode: z.nativeEnum(PaymentMethod).default(PaymentMethod.UPI),
  paymentReference: z.string().optional().nullable().or(z.literal('').transform(() => null)),

  // Sub-Events
  subEvents: z.array(
    z.object({
      name: z.string().min(1, 'Sub-event name is required').trim(),
      eventDate: z.string().min(1, 'Event date is required'),
      startTime: z.string().default('09:00'),
      endTime: z.string().default('18:00'),
      locationVenue: z.string().optional().nullable().or(z.literal('').transform(() => null)),
      notes: z.string().optional().nullable().or(z.literal('').transform(() => null)),
    })
  ).default([]),
});

export type DirectBookingFormValues = z.infer<typeof directBookingSchema>;

export async function createDirectBookingAction(data: DirectBookingFormValues) {
  try {
    const session = await auth();
    const user = session?.user as { id?: string; tenantId?: string; branchId?: string } | undefined;
    if (!user?.tenantId || !user?.id) {
      return { success: false, error: 'Unauthorized: Active user session required' };
    }

    const context = await getActiveContext().catch(() => null);
    const tenantId = user.tenantId;
    const branchId = context?.activeBranch?.id || user.branchId;

    if (!branchId) {
      return { success: false, error: 'No active studio branch found. Please select a branch.' };
    }

    const validated = directBookingSchema.parse(data);

    const sDate = new Date(validated.startDate);
    const eDate = validated.endDate ? new Date(validated.endDate) : new Date(sDate);

    const result = await prisma.$transaction(
      async (tx) => {
        // 1. Resolve or Create Confirmed Customer
        const rawPhone = validated.clientPhone.trim();
        const rawEmail = validated.clientEmail?.trim().toLowerCase() || null;

        let customer = await tx.customer.findFirst({
          where: {
            tenantId,
            deletedAt: null,
            OR: [
              { phone: rawPhone },
              ...(rawEmail ? [{ email: rawEmail }] : []),
            ],
          },
        });

        const nameParts = validated.clientName.trim().split(/\s+/);
        const firstName = nameParts[0] || 'Client';
        const lastName = nameParts.slice(1).join(' ') || '';

        let generatedPlainPin: string | null = null;
        let resolvedPortalAccessCode = customer?.portalAccessCode || null;

        if (customer) {
          const portalAccessCode =
            customer.portalAccessCode ||
            `PRT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
          resolvedPortalAccessCode = portalAccessCode;

          let hashedPinUpdate: string | undefined = undefined;
          if (!customer.portalPin || customer.portalPin.trim() === '') {
            generatedPlainPin = crypto.randomInt(100000, 1000000).toString();
            hashedPinUpdate = await bcrypt.hash(generatedPlainPin, 10);
          }

          customer = await tx.customer.update({
            where: { id: customer.id },
            data: {
              firstName: customer.firstName && customer.firstName !== 'Client' ? customer.firstName : firstName,
              lastName: customer.lastName || lastName,
              phone: customer.phone || rawPhone,
              whatsapp: customer.whatsapp || rawPhone,
              email: customer.email || rawEmail,
              isConfirmed: true,
              portalAccessGranted: true,
              portalAccessCode,
              ...(hashedPinUpdate ? { portalPin: hashedPinUpdate } : {}),
              confirmedAt: customer.confirmedAt || new Date(),
              updatedById: user.id,
            },
          });
        } else {
          const customerCode = await NumberSeriesService.getNextNumber(tx, tenantId, 'CUSTOMER');
          const portalAccessCode = `PRT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
          resolvedPortalAccessCode = portalAccessCode;
          generatedPlainPin = crypto.randomInt(100000, 1000000).toString();
          const hashedPin = await bcrypt.hash(generatedPlainPin, 10);

          customer = await tx.customer.create({
            data: {
              tenantId,
              branchId,
              customerCode,
              firstName,
              lastName,
              phone: rawPhone,
              whatsapp: rawPhone,
              email: rawEmail,
              isConfirmed: true,
              portalAccessGranted: true,
              portalAccessCode,
              portalPin: hashedPin,
              confirmedAt: new Date(),
              createdById: user.id,
            },
          });
        }

        // 2. Generate Primary Invoice & Record Initial Advance Payment
        const invoiceNumber = await NumberSeriesService.getNextNumber(tx, tenantId, 'INVOICE');
        const grandTotal = new Prisma.Decimal(validated.agreedTotalAmount);
        const advanceAmount = new Prisma.Decimal(validated.advancePaymentAmount || 0);
        const balanceDue = Prisma.Decimal.max(new Prisma.Decimal(0), grandTotal.minus(advanceAmount));

        const invoiceStatus =
          balanceDue.isZero() && grandTotal.greaterThan(0)
            ? 'PAID'
            : advanceAmount.greaterThan(0)
            ? 'PARTIALLY_PAID'
            : 'UNPAID';

        const issueDate = new Date();
        const dueDate = new Date(sDate);

        const invoice = await tx.invoice.create({
          data: {
            tenantId,
            branchId,
            customerId: customer.id,
            invoiceNumber,
            status: invoiceStatus,
            subtotal: grandTotal,
            taxAmount: new Prisma.Decimal(0),
            discountAmount: new Prisma.Decimal(0),
            grandTotal,
            paidAmount: advanceAmount,
            balanceDue,
            issueDate,
            dueDate,
            notes: `Direct Walk-In Booking: ${validated.title}. Package: ${validated.packageName || 'Custom Package'}.`,
            createdById: user.id,
            items: {
              create: [
                {
                  tenantId,
                  itemType: 'SERVICE',
                  name: validated.packageName || `${validated.category} Photography & Video Coverage`,
                  description: validated.notes || `Full event coverage for ${validated.title}`,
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

        // Post Idempotent Double-Entry REVENUE Voucher (DR AR / CR Revenue)
        await AccountingSyncService.syncInvoiceRevenueToAccounts({
          invoiceId: invoice.id,
          tenantId,
          userId: user.id,
          tx,
        });

        // Record Payment if advance amount was collected
        if (advanceAmount.greaterThan(0)) {
          const receiptNumber = await NumberSeriesService.getNextNumber(tx, tenantId, 'PAYMENT');
          const createdPayment = await tx.payment.create({
            data: {
              tenantId,
              branchId,
              invoiceId: invoice.id,
              customerId: customer.id,
              receiptNumber,
              amount: advanceAmount,
              paymentMethod: validated.paymentMode,
              transactionRef: validated.paymentReference || null,
              paymentDate: new Date(),
              status: PaymentStatus.SUCCESS,
              notes: `Advance booking token payment received via ${validated.paymentMode}.`,
              createdById: user.id,
            },
          });

          await AccountingSyncService.syncPaymentReceiptToAccounts({
            paymentId: createdPayment.id,
            invoiceId: invoice.id,
            tenantId,
            amount: advanceAmount.toNumber(),
            settleAmount: advanceAmount.toNumber(),
            surplusAmount: 0,
            paymentMethod: validated.paymentMode,
            receiptNumber,
            paymentDate: createdPayment.paymentDate,
            isFirstPayment: true,
            clientName: [customer.firstName, customer.lastName].filter(Boolean).join(' ').trim(),
            invoiceNumber: invoice.invoiceNumber,
            bookingTitle: validated.title,
            userId: user.id,
            tx,
          });
        }

        // 3. Create EventBooking Project
        const bookingNumber = await NumberSeriesService.getNextNumber(tx, tenantId, 'BOOKING');
        const booking = await tx.eventBooking.create({
          data: {
            tenantId,
            branchId,
            customerId: customer.id,
            invoiceId: invoice.id,
            bookingNumber,
            title: validated.title,
            startDate: sDate,
            endDate: eDate,
            status: EventBookingStatus.CONFIRMED,
            journeyStatus: JourneyStatus.BOOKED,
            location: validated.location || null,
            notes: validated.notes || null,
            createdById: user.id,
          },
        });

        // 4. Create Sub-Events (Functions)
        const subEventsToCreate =
          validated.subEvents.length > 0
            ? validated.subEvents
            : [
                {
                  name: `${validated.category} Main Function`,
                  eventDate: validated.startDate,
                  startTime: '09:00',
                  endTime: '18:00',
                  locationVenue: validated.location || null,
                  notes: null,
                },
              ];

        for (const sub of subEventsToCreate) {
          const subDate = new Date(sub.eventDate);
          await tx.subEvent.create({
            data: {
              tenantId,
              eventBookingId: booking.id,
              name: sub.name,
              eventDate: subDate,
              startTime: sub.startTime || '09:00',
              endTime: sub.endTime || '18:00',
              locationVenue: sub.locationVenue || validated.location || null,
              notes: sub.notes || null,
              shootStatus: 'SCHEDULED',
            },
          });
        }

        // 5. Initialize PostProductionJob, ClientSelection & WorkflowTasks
        const postProductionJob = await tx.postProductionJob.create({
          data: {
            tenantId,
            bookingId: booking.id,
            status: PostProductionStatus.PENDING,
            notes: `Post-production initialized for direct booking ${booking.bookingNumber} (${booking.title}).`,
          },
        });

        await tx.clientSelection.create({
          data: {
            tenantId,
            customerId: customer.id,
            eventBookingId: booking.id,
            jobId: postProductionJob.id,
            title: `${booking.title} - Photo Selection`,
            status: SelectionStatus.DRAFT,
            instructions: 'Please select your shortlisted photo file names for master retouching and album composition.',
          },
        });

        await tx.workflowTask.createMany({
          data: buildDefaultWorkflowTasks({
            tenantId,
            jobId: postProductionJob.id,
            eventBookingId: booking.id,
          }),
        });

        // 6. Record Audit Timeline
        await tx.activityTimeline.create({
          data: {
            tenantId,
            entityType: 'CUSTOMER',
            entityId: customer.id,
            action: 'DIRECT_BOOKING_CREATED',
            notes: `Direct Walk-In booking ${booking.bookingNumber} ("${booking.title}") confirmed. Total: ₹${grandTotal.toString()}, Advance Paid: ₹${advanceAmount.toString()}.`,
            createdById: user.id,
            metadata: {
              bookingId: booking.id,
              bookingNumber: booking.bookingNumber,
              invoiceId: invoice.id,
            },
          },
        });

        return {
          bookingId: booking.id,
          bookingNumber: booking.bookingNumber,
          customerId: customer.id,
          customerName: `${customer.firstName} ${customer.lastName}`.trim(),
          portalAccessCode: resolvedPortalAccessCode,
          initialPortalPin: generatedPlainPin,
        };
      },
      { timeout: 25000 }
    );

    // 7. Auto-Royalty Hook for franchisee studios
    if (result.bookingId) {
      try {
        await FranchiseRoyaltyService.recordBookingRoyaltyIfFranchisee(result.bookingId);
      } catch (royaltyErr) {
        console.error('[DIRECT_BOOKING_ROYALTY_HOOK_ERROR]', royaltyErr);
      }
    }

    revalidatePath('/operations/bookings');
    revalidatePath('/operations');
    revalidatePath('/customers');
    revalidatePath('/finance/invoices');
    revalidatePath('/dashboard');

    return {
      success: true,
      data: serializePrisma(result),
    };
  } catch (error: any) {
    console.error('[CREATE_DIRECT_BOOKING_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to create direct booking.',
    };
  }
}
