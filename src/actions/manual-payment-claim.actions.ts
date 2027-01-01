'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { InvoiceStatus, PaymentMethod, Prisma } from '@prisma/client';
import { serializePrisma } from '@/lib/serialize';
import { RoleService } from '@/services/role.service';
import { canManagePaymentSettings } from '@/lib/payments/payment-rbac';
import { getClientPortalSession } from '@/actions/portal-auth.actions';
import { PaymentService } from '@/services/finance/payment.service';
import { InvoiceService } from '@/services/finance/invoice.service';
import { NumberSeriesService } from '@/services/number-series.service';
import { AccountingSyncService } from '@/services/accounting-sync.service';
import {
  CLAIM_PAYMENT_METHODS,
  canTransitionClaimStatus,
  generateManualClaimNumber,
  normalizeBankReference,
  rupeesToPaiseSafe,
  validateClaimAmount,
  type ClaimPaymentMethod,
} from '@/lib/payments/manual-payment-claim-utils';

export interface ManualClaimActionResult<T = undefined> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface ManualPaymentClaimRowDTO {
  id: string;
  claimNumber: string;
  sourceType: string;
  quotationId: string | null;
  invoiceId: string | null;
  bookingId: string | null;
  quotationCode: string | null;
  invoiceNumber: string | null;
  bookingNumber: string | null;
  clientDisplayName: string | null;
  payerName: string;
  payerPhone: string | null;
  amountPaise: number;
  currency: string;
  paymentMethod: string;
  utrReference: string;
  payerNote: string | null;
  status: string;
  submittedAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
  recordedPaymentId: string | null;
}

export interface PublicClaimStatusSummary {
  claimNumber: string;
  amountPaise: number;
  paymentMethod: string;
  status: string;
  submittedAt: string;
  rejectionReason: string | null;
}

const ELIGIBLE_QUOTATION_STATUSES = new Set([
  'ACCEPTED',
  'APPROVED',
  'CONVERTED',
  'WON',
  'SENT',
  'VIEWED',
]);

function mapClaimMethodToPrisma(method: string): PaymentMethod {
  return method === 'UPI' ? PaymentMethod.UPI : PaymentMethod.BANK_TRANSFER;
}

async function authorizeClaimReviewer(): Promise<
  | { ok: true; tenantId: string; userId: string }
  | { ok: false; error: string }
> {
  const session = await auth();
  const sessionUser = session?.user as
    | { id?: string; tenantId?: string; role?: string }
    | undefined;

  if (!sessionUser?.id || !sessionUser?.tenantId) {
    return { ok: false, error: 'Unauthorized: Active studio session required.' };
  }

  const tenantId = sessionUser.tenantId;
  const isSuperAdmin = sessionUser.role === 'SUPER_ADMIN';

  const [dbUser, dbRoles, effectivePermissions] = await Promise.all([
    prisma.user.findFirst({
      where: isSuperAdmin
        ? { id: sessionUser.id, deletedAt: null, isActive: true }
        : { id: sessionUser.id, tenantId, deletedAt: null, isActive: true },
      select: {
        id: true,
        tenantId: true,
        role: true,
        isActive: true,
      },
    }),
    prisma.userRole.findMany({
      where: {
        userId: sessionUser.id,
        user: isSuperAdmin ? { deletedAt: null } : { tenantId, deletedAt: null },
      },
      include: {
        role: {
          select: { name: true, isSystem: true },
        },
      },
    }),
    RoleService.getEffectivePermissions(sessionUser.id),
  ]);

  if (!dbUser) {
    return { ok: false, error: 'Unauthorized: Active studio account required.' };
  }

  const allowed = canManagePaymentSettings({
    sessionRole: sessionUser.role,
    dbUserRole: dbUser.role,
    tenantRoleNames: dbRoles.map((ur) => ur.role.name),
    isSystemRole: dbRoles.some((ur) => ur.role.isSystem),
    permissionModules: effectivePermissions.map((p) => p.module),
    isActiveUser: dbUser.isActive,
    sessionTenantId: tenantId,
    userTenantId: dbUser.tenantId,
  });

  if (!allowed) {
    return {
      ok: false,
      error:
        'Forbidden: Only Studio Owners, Admins, or authorized Finance Managers can verify payment claims.',
    };
  }

  return { ok: true, tenantId, userId: dbUser.id };
}

const publicQuotationClaimSchema = z.object({
  quotationId: z.string().uuid('Invalid quotation reference'),
  payerName: z.string().trim().min(2, 'Please enter the payer name').max(120),
  payerPhone: z.string().trim().max(30).optional().nullable(),
  amountInr: z.coerce.number().positive('Payment amount must be greater than zero'),
  paymentMethod: z.enum(CLAIM_PAYMENT_METHODS),
  utrReference: z.string().trim().min(6, 'Please enter a valid UTR / bank reference').max(48),
  payerNote: z.string().trim().max(400).optional().nullable(),
});

export async function submitPublicQuotationPaymentClaimAction(
  input: z.infer<typeof publicQuotationClaimSchema>
): Promise<
  ManualClaimActionResult<{
    claimNumber: string;
    amountPaise: number;
    status: string;
    paymentMethod: ClaimPaymentMethod;
    submittedAt: string;
  }>
> {
  try {
    const parsed = publicQuotationClaimSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid payment claim details',
      };
    }

    const normalizedUtr = normalizeBankReference(parsed.data.utrReference);
    if (!normalizedUtr) {
      return {
        success: false,
        error: 'Enter a valid 8–32 character UPI UTR or NEFT/IMPS bank reference.',
      };
    }

    const quotation = await prisma.quotation.findUnique({
      where: { id: parsed.data.quotationId },
      include: {
        lead: {
          include: {
            tenant: {
              select: { id: true, isActive: true, deletedAt: true },
            },
          },
        },
        quotationRevisions: {
          orderBy: { revisionNumber: 'desc' },
          take: 1,
          select: {
            tenantId: true,
            grandTotal: true,
            totalAmount: true,
          },
        },
        invoice: {
          select: { id: true, status: true, balanceDue: true, grandTotal: true },
        },
        eventBooking: {
          select: { id: true, invoiceId: true },
        },
      },
    });

    if (!quotation) {
      return { success: false, error: 'Quotation not found.' };
    }

    const tenantId =
      quotation.lead?.tenantId || quotation.quotationRevisions?.[0]?.tenantId;
    const tenantActive =
      quotation.lead?.tenant
        ? quotation.lead.tenant.isActive && !quotation.lead.tenant.deletedAt
        : Boolean(tenantId);

    if (!tenantId || !tenantActive) {
      return { success: false, error: 'Studio account is unavailable.' };
    }

    const quoteStatus = String(quotation.status || '').toUpperCase();
    if (!ELIGIBLE_QUOTATION_STATUSES.has(quoteStatus)) {
      return {
        success: false,
        error: 'This quotation is not eligible for advance payment submission.',
      };
    }

    const amountPaise = rupeesToPaiseSafe(parsed.data.amountInr);
    if (!amountPaise) {
      return { success: false, error: 'Enter a valid positive INR amount.' };
    }

    const expectedTotalInr = Number(
      quotation.invoice?.grandTotal ??
        quotation.quotationRevisions?.[0]?.grandTotal ??
        quotation.totalAmount ??
        quotation.advanceRequired ??
        0
    );
    const maxExpectedPaise = rupeesToPaiseSafe(expectedTotalInr);
    const amountCheck = validateClaimAmount({
      claimedPaise: amountPaise,
      maxExpectedPaise,
    });
    if (!amountCheck.valid) {
      return { success: false, error: amountCheck.error };
    }

    const duplicate = await prisma.manualPaymentClaim.findFirst({
      where: {
        tenantId,
        utrReference: normalizedUtr,
        status: { not: 'REJECTED' },
      },
      select: { claimNumber: true },
    });

    if (duplicate) {
      return {
        success: false,
        error: `This UTR / reference has already been submitted (${duplicate.claimNumber}). Our team will verify it shortly.`,
      };
    }

    const openClaimCount = await prisma.manualPaymentClaim.count({
      where: {
        tenantId,
        quotationId: quotation.id,
        status: 'AWAITING_VERIFICATION',
      },
    });

    if (openClaimCount >= 5) {
      return {
        success: false,
        error:
          'Maximum pending claims reached for this quotation. Please contact the studio team directly.',
      };
    }

    const claim = await prisma.manualPaymentClaim.create({
      data: {
        tenantId,
        claimNumber: generateManualClaimNumber(),
        sourceType: 'QUOTATION',
        quotationId: quotation.id,
        invoiceId: quotation.invoice?.id || quotation.eventBooking?.invoiceId || null,
        bookingId: quotation.eventBooking?.id || null,
        payerName: parsed.data.payerName,
        payerPhone: parsed.data.payerPhone?.trim() || null,
        amountPaise,
        currency: 'INR',
        paymentMethod: parsed.data.paymentMethod,
        utrReference: normalizedUtr,
        payerNote: parsed.data.payerNote?.trim() || null,
        status: 'AWAITING_VERIFICATION',
      },
    });

    revalidatePath(`/quote/${quotation.id}`);
    revalidatePath('/finance/invoices');

    return {
      success: true,
      data: {
        claimNumber: claim.claimNumber,
        amountPaise: claim.amountPaise,
        status: claim.status,
        paymentMethod: parsed.data.paymentMethod,
        submittedAt: claim.submittedAt.toISOString(),
      },
    };
  } catch (error: any) {
    console.error('[SUBMIT_PUBLIC_QUOTATION_CLAIM_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Could not submit payment verification claim.',
    };
  }
}

export async function getPublicQuotationClaimsAction(
  quotationId: string
): Promise<ManualClaimActionResult<PublicClaimStatusSummary[]>> {
  try {
    if (!quotationId || !z.string().uuid().safeParse(quotationId).success) {
      return { success: false, error: 'Invalid quotation ID' };
    }

    const claims = await prisma.manualPaymentClaim.findMany({
      where: { quotationId },
      orderBy: { submittedAt: 'desc' },
      take: 10,
      select: {
        claimNumber: true,
        amountPaise: true,
        paymentMethod: true,
        status: true,
        submittedAt: true,
        rejectionReason: true,
      },
    });

    return {
      success: true,
      data: claims.map((c) => ({
        claimNumber: c.claimNumber,
        amountPaise: c.amountPaise,
        paymentMethod: c.paymentMethod,
        status: c.status,
        submittedAt: c.submittedAt.toISOString(),
        rejectionReason: c.status === 'REJECTED' ? c.rejectionReason : null,
      })),
    };
  } catch (error: any) {
    console.error('[GET_PUBLIC_QUOTATION_CLAIMS_ERROR]', error);
    return { success: false, error: 'Failed to load payment claims' };
  }
}

const portalClaimSchema = z.object({
  invoiceId: z.string().uuid().optional().nullable(),
  bookingId: z.string().uuid().optional().nullable(),
  amountInr: z.coerce.number().positive('Payment amount must be greater than zero'),
  paymentMethod: z.enum(CLAIM_PAYMENT_METHODS),
  utrReference: z.string().trim().min(6, 'Please enter a valid UTR / bank reference').max(48),
  payerNote: z.string().trim().max(400).optional().nullable(),
});

export async function submitPortalPaymentClaimAction(
  input: z.infer<typeof portalClaimSchema>
): Promise<
  ManualClaimActionResult<{
    claimNumber: string;
    amountPaise: number;
    status: string;
    submittedAt: string;
  }>
> {
  try {
    const parsed = portalClaimSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid payment details',
      };
    }

    const normalizedUtr = normalizeBankReference(parsed.data.utrReference);
    if (!normalizedUtr) {
      return {
        success: false,
        error: 'Enter a valid 8–32 character UPI UTR or NEFT/IMPS bank reference.',
      };
    }

    const [session, clientSession] = await Promise.all([
      auth().catch(() => null),
      getClientPortalSession().catch(() => null),
    ]);

    const userId = (session?.user as { id?: string } | undefined)?.id;
    const userEmail = (session?.user as { email?: string } | undefined)?.email;

    if (!clientSession?.customerId && !userId) {
      return { success: false, error: 'Unauthorized: Client Portal session required.' };
    }

    const customer = await prisma.customer.findFirst({
      where: clientSession?.customerId
        ? { id: clientSession.customerId, deletedAt: null }
        : {
            OR: [
              ...(userId ? [{ userId }] : []),
              ...(userEmail ? [{ email: userEmail }] : []),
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
      },
    });

    if (!customer) {
      return { success: false, error: 'Client profile not found.' };
    }

    const targetInvoice = parsed.data.invoiceId
      ? await prisma.invoice.findFirst({
          where: {
            id: parsed.data.invoiceId,
            customerId: customer.id,
            tenantId: customer.tenantId,
            deletedAt: null,
          },
          select: {
            id: true,
            quotationId: true,
            grandTotal: true,
            balanceDue: true,
            status: true,
          },
        })
      : null;

    const targetBooking = parsed.data.bookingId
      ? await prisma.eventBooking.findFirst({
          where: {
            id: parsed.data.bookingId,
            customerId: customer.id,
            tenantId: customer.tenantId,
            deletedAt: null,
          },
          select: {
            id: true,
            invoiceId: true,
            quotationId: true,
          },
        })
      : null;

    if ((parsed.data.invoiceId && !targetInvoice) || (parsed.data.bookingId && !targetBooking)) {
      return { success: false, error: 'Target invoice or booking was not found on your account.' };
    }

    if (!targetInvoice && !targetBooking) {
      return { success: false, error: 'No active booking or invoice was specified.' };
    }

    const amountPaise = rupeesToPaiseSafe(parsed.data.amountInr);
    if (!amountPaise) {
      return { success: false, error: 'Enter a valid positive INR amount.' };
    }

    const expectedPaise = targetInvoice
      ? rupeesToPaiseSafe(Number(targetInvoice.balanceDue || targetInvoice.grandTotal || 0))
      : null;
    const amountCheck = validateClaimAmount({
      claimedPaise: amountPaise,
      maxExpectedPaise: expectedPaise,
    });
    if (!amountCheck.valid) {
      return { success: false, error: amountCheck.error };
    }

    const duplicate = await prisma.manualPaymentClaim.findFirst({
      where: {
        tenantId: customer.tenantId,
        utrReference: normalizedUtr,
        status: { not: 'REJECTED' },
      },
      select: { claimNumber: true },
    });

    if (duplicate) {
      return {
        success: false,
        error: `This UTR / reference has already been submitted (${duplicate.claimNumber}).`,
      };
    }

    const resolvedInvoiceId = targetInvoice?.id || targetBooking?.invoiceId || null;
    const resolvedQuotationId = targetInvoice?.quotationId || targetBooking?.quotationId || null;

    const openClaimCount = await prisma.manualPaymentClaim.count({
      where: {
        tenantId: customer.tenantId,
        status: 'AWAITING_VERIFICATION',
        ...(targetBooking?.id
          ? { bookingId: targetBooking.id }
          : { invoiceId: resolvedInvoiceId }),
      },
    });

    if (openClaimCount >= 5) {
      return {
        success: false,
        error: 'Too many pending payment claims on this booking. Please wait for studio verification.',
      };
    }

    const payerName = `${customer.firstName} ${customer.lastName || ''}`.trim() || 'Client';
    const claim = await prisma.manualPaymentClaim.create({
      data: {
        tenantId: customer.tenantId,
        claimNumber: generateManualClaimNumber(),
        sourceType: 'PORTAL',
        quotationId: resolvedQuotationId,
        invoiceId: resolvedInvoiceId,
        bookingId: targetBooking?.id || null,
        payerName,
        payerPhone: customer.whatsapp || customer.phone || null,
        amountPaise,
        currency: 'INR',
        paymentMethod: parsed.data.paymentMethod,
        utrReference: normalizedUtr,
        payerNote: parsed.data.payerNote?.trim() || null,
        status: 'AWAITING_VERIFICATION',
      },
    });

    revalidatePath('/portal/dashboard');
    revalidatePath('/finance/invoices');

    return {
      success: true,
      data: {
        claimNumber: claim.claimNumber,
        amountPaise: claim.amountPaise,
        status: claim.status,
        submittedAt: claim.submittedAt.toISOString(),
      },
    };
  } catch (error: any) {
    console.error('[SUBMIT_PORTAL_PAYMENT_CLAIM_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to submit payment UTR.',
    };
  }
}

export async function listManualPaymentClaimsAction(
  filterStatus: 'ALL' | 'AWAITING_VERIFICATION' | 'APPROVED' | 'REJECTED' = 'AWAITING_VERIFICATION'
): Promise<ManualClaimActionResult<ManualPaymentClaimRowDTO[]>> {
  try {
    const authCtx = await authorizeClaimReviewer();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const claims = await prisma.manualPaymentClaim.findMany({
      where: {
        tenantId: authCtx.tenantId,
        ...(filterStatus !== 'ALL' ? { status: filterStatus } : {}),
      },
      orderBy: [{ submittedAt: 'desc' }],
      take: 100,
    });

    const quotationIds = Array.from(
      new Set(claims.map((c) => c.quotationId).filter((v): v is string => Boolean(v)))
    );
    const invoiceIds = Array.from(
      new Set(claims.map((c) => c.invoiceId).filter((v): v is string => Boolean(v)))
    );
    const bookingIds = Array.from(
      new Set(claims.map((c) => c.bookingId).filter((v): v is string => Boolean(v)))
    );

    const [quotations, invoices, bookings] = await Promise.all([
      quotationIds.length > 0
        ? prisma.quotation.findMany({
            where: { id: { in: quotationIds }, lead: { tenantId: authCtx.tenantId } },
            select: {
              id: true,
              lead: {
                select: {
                  leadCode: true,
                  customer: { select: { firstName: true, lastName: true } },
                },
              },
              quotationRevisions: {
                orderBy: { revisionNumber: 'desc' },
                take: 1,
                select: { revisionNumber: true },
              },
            },
          })
        : Promise.resolve([]),
      invoiceIds.length > 0
        ? prisma.invoice.findMany({
            where: { id: { in: invoiceIds }, tenantId: authCtx.tenantId, deletedAt: null },
            select: {
              id: true,
              invoiceNumber: true,
              customer: { select: { firstName: true, lastName: true } },
            },
          })
        : Promise.resolve([]),
      bookingIds.length > 0
        ? prisma.eventBooking.findMany({
            where: { id: { in: bookingIds }, tenantId: authCtx.tenantId, deletedAt: null },
            select: {
              id: true,
              bookingNumber: true,
              customer: { select: { firstName: true, lastName: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const quoteMap = new Map(
      quotations.map((q) => {
        const rev = q.quotationRevisions?.[0]?.revisionNumber;
        const code = q.lead?.leadCode
          ? rev && rev > 1
            ? `${q.lead.leadCode}-R${rev - 1}`
            : q.lead.leadCode
          : null;
        const client = q.lead?.customer
          ? `${q.lead.customer.firstName} ${q.lead.customer.lastName || ''}`.trim()
          : null;
        return [q.id, { code, client }];
      })
    );
    const invMap = new Map(
      invoices.map((i) => [
        i.id,
        {
          invoiceNumber: i.invoiceNumber,
          client: `${i.customer.firstName} ${i.customer.lastName || ''}`.trim(),
        },
      ])
    );
    const bookMap = new Map(
      bookings.map((b) => [
        b.id,
        {
          bookingNumber: b.bookingNumber,
          client: `${b.customer.firstName} ${b.customer.lastName || ''}`.trim(),
        },
      ])
    );

    const rows: ManualPaymentClaimRowDTO[] = claims.map((c) => {
      const qInfo = c.quotationId ? quoteMap.get(c.quotationId) : undefined;
      const iInfo = c.invoiceId ? invMap.get(c.invoiceId) : undefined;
      const bInfo = c.bookingId ? bookMap.get(c.bookingId) : undefined;
      return {
        id: c.id,
        claimNumber: c.claimNumber,
        sourceType: c.sourceType,
        quotationId: c.quotationId,
        invoiceId: c.invoiceId,
        bookingId: c.bookingId,
        quotationCode: qInfo?.code || null,
        invoiceNumber: iInfo?.invoiceNumber || null,
        bookingNumber: bInfo?.bookingNumber || null,
        clientDisplayName: iInfo?.client || bInfo?.client || qInfo?.client || c.payerName,
        payerName: c.payerName,
        payerPhone: c.payerPhone,
        amountPaise: c.amountPaise,
        currency: c.currency,
        paymentMethod: c.paymentMethod,
        utrReference: c.utrReference,
        payerNote: c.payerNote,
        status: c.status,
        submittedAt: c.submittedAt.toISOString(),
        reviewedAt: c.reviewedAt ? c.reviewedAt.toISOString() : null,
        rejectionReason: c.rejectionReason,
        recordedPaymentId: c.recordedPaymentId,
      };
    });

    return { success: true, data: serializePrisma(rows) };
  } catch (error: any) {
    console.error('[LIST_MANUAL_PAYMENT_CLAIMS_ERROR]', error);
    return { success: false, error: error?.message || 'Failed to load payment claims' };
  }
}

const reviewClaimSchema = z.object({
  claimId: z.string().min(1),
  decision: z.enum(['APPROVE', 'REJECT']),
  approvedAmountInr: z.coerce.number().positive().optional(),
  rejectionReason: z.string().trim().max(300).optional(),
});

export async function reviewManualPaymentClaimAction(
  input: z.infer<typeof reviewClaimSchema>
): Promise<
  ManualClaimActionResult<{
    claimId: string;
    status: string;
    recordedPaymentId: string | null;
    invoiceId: string | null;
  }>
> {
  try {
    const authCtx = await authorizeClaimReviewer();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const parsed = reviewClaimSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message || 'Invalid review request.',
      };
    }

    const claim = await prisma.manualPaymentClaim.findFirst({
      where: { id: parsed.data.claimId, tenantId: authCtx.tenantId },
    });

    if (!claim) {
      return { success: false, error: 'Payment claim not found in your studio.' };
    }

    const targetStatus = parsed.data.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    if (!canTransitionClaimStatus(claim.status, targetStatus)) {
      return {
        success: false,
        error: `Claim ${claim.claimNumber} is already ${claim.status} and cannot be modified.`,
      };
    }

    if (parsed.data.decision === 'REJECT') {
      const reason =
        parsed.data.rejectionReason?.trim() ||
        'Transaction reference not found in studio bank statement.';
      const rejected = await prisma.manualPaymentClaim.updateMany({
        where: {
          id: claim.id,
          tenantId: authCtx.tenantId,
          status: 'AWAITING_VERIFICATION',
        },
        data: {
          status: 'REJECTED',
          reviewedByUserId: authCtx.userId,
          reviewedAt: new Date(),
          rejectionReason: reason,
        },
      });

      if (rejected.count !== 1) {
        return { success: false, error: 'Claim has already been reviewed.' };
      }

      revalidatePath('/finance/invoices');
      revalidatePath('/portal/dashboard');
      if (claim.quotationId) revalidatePath(`/quote/${claim.quotationId}`);

      return {
        success: true,
        data: {
          claimId: claim.id,
          status: 'REJECTED',
          recordedPaymentId: null,
          invoiceId: claim.invoiceId,
        },
      };
    }

    // APPROVE path: validate approved amount in integer paise
    const finalPaise =
      parsed.data.approvedAmountInr !== undefined
        ? rupeesToPaiseSafe(parsed.data.approvedAmountInr)
        : claim.amountPaise;

    if (!finalPaise) {
      return { success: false, error: 'Approved amount must be greater than zero.' };
    }

    const amountCheck = validateClaimAmount({
      claimedPaise: finalPaise,
      maxExpectedPaise: null,
    });
    if (!amountCheck.valid) {
      return { success: false, error: amountCheck.error };
    }

    const finalInr = finalPaise / 100;

    // Pre-resolve invoice from quotation if claim came from an approved quotation without an invoice yet
    let preResolvedInvoiceId = claim.invoiceId;
    if (!preResolvedInvoiceId && claim.bookingId) {
      const existingBooking = await prisma.eventBooking.findFirst({
        where: { id: claim.bookingId, tenantId: authCtx.tenantId, deletedAt: null },
        select: { invoiceId: true, quotationId: true },
      });
      if (existingBooking?.invoiceId) {
        preResolvedInvoiceId = existingBooking.invoiceId;
      } else if (existingBooking?.quotationId) {
        const gen = await InvoiceService.generateInvoiceFromQuotation(
          existingBooking.quotationId,
          authCtx.tenantId,
          undefined,
          authCtx.userId
        );
        preResolvedInvoiceId = gen?.id || null;
      }
    }

    if (!preResolvedInvoiceId && claim.quotationId) {
      const quote = await prisma.quotation.findFirst({
        where: { id: claim.quotationId, lead: { tenantId: authCtx.tenantId } },
        select: { id: true, invoice: { select: { id: true } } },
      });
      if (quote?.invoice?.id) {
        preResolvedInvoiceId = quote.invoice.id;
      } else if (quote) {
        const gen = await InvoiceService.generateInvoiceFromQuotation(
          quote.id,
          authCtx.tenantId,
          undefined,
          authCtx.userId
        );
        preResolvedInvoiceId = gen?.id || null;
      }
    }

    const txResult = await prisma.$transaction(async (tx) => {
      // 1. Atomically lock/claim the verification transition to prevent double-recording
      const claimed = await tx.manualPaymentClaim.updateMany({
        where: {
          id: claim.id,
          tenantId: authCtx.tenantId,
          status: 'AWAITING_VERIFICATION',
        },
        data: {
          status: 'APPROVED',
          reviewedByUserId: authCtx.userId,
          reviewedAt: new Date(),
          amountPaise: finalPaise,
        },
      });

      if (claimed.count !== 1) {
        throw new Error('This claim has already been reviewed.');
      }

      let resolvedInvoiceId = preResolvedInvoiceId;
      let resolvedBranchId: string | undefined;

      if (resolvedInvoiceId) {
        const inv = await tx.invoice.findFirst({
          where: { id: resolvedInvoiceId, tenantId: authCtx.tenantId, deletedAt: null },
          select: { id: true, branchId: true },
        });
        if (!inv) {
          throw new Error('Linked invoice could not be found in this studio.');
        }
        resolvedBranchId = inv.branchId;
      } else if (claim.bookingId) {
        // Direct-booking without quotation/invoice: create primary invoice atomically before PaymentService
        const booking = await tx.eventBooking.findFirst({
          where: { id: claim.bookingId, tenantId: authCtx.tenantId, deletedAt: null },
          include: { quotation: true },
        });
        if (!booking) {
          throw new Error('Linked booking was not found.');
        }

        const totalAgreed =
          booking.quotation?.totalAmount && Number(booking.quotation.totalAmount) > 0
            ? Number(booking.quotation.totalAmount)
            : finalInr;
        const grandTotal = new Prisma.Decimal(totalAgreed);
        const invoiceNumber = await NumberSeriesService.getNextNumber(
          tx,
          authCtx.tenantId,
          'INVOICE'
        );

        const createdInv = await tx.invoice.create({
          data: {
            tenantId: authCtx.tenantId,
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
            notes: `Auto-generated primary invoice for Booking ${booking.bookingNumber} (Claim ${claim.claimNumber})`,
            createdById: authCtx.userId,
            items: {
              create: [
                {
                  tenantId: authCtx.tenantId,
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
          tenantId: authCtx.tenantId,
          userId: authCtx.userId,
          tx,
        });

        resolvedInvoiceId = createdInv.id;
        resolvedBranchId = booking.branchId;
      }

      if (!resolvedInvoiceId) {
        throw new Error(
          'No linked invoice or booking found on this claim. Please generate an invoice first.'
        );
      }

      const noteParts = [
        `Verified manual ${claim.paymentMethod} claim (${claim.claimNumber})`,
        `Payer: ${claim.payerName}`,
        claim.payerNote ? `Note: ${claim.payerNote}` : null,
      ].filter(Boolean);

      // 2. Delegate atomically to PaymentService.recordPayment (handles receipt, invoice balances, booking lock, and double-entry GL!)
      const paymentResult = await PaymentService.recordPayment({
        invoiceId: resolvedInvoiceId,
        amount: finalInr,
        paymentMethod: mapClaimMethodToPrisma(claim.paymentMethod),
        transactionRef: claim.utrReference,
        notes: noteParts.join(' | '),
        paymentDate: claim.submittedAt,
        tenantId: authCtx.tenantId,
        userId: authCtx.userId,
        branchId: resolvedBranchId,
        tx,
      });

      const recordedPaymentId = paymentResult?.payment?.id || null;
      const confirmedBookingId =
        claim.bookingId || paymentResult?.booking?.id || null;

      await tx.manualPaymentClaim.update({
        where: { id: claim.id },
        data: {
          invoiceId: resolvedInvoiceId,
          bookingId: confirmedBookingId,
          recordedPaymentId,
        },
      });

      return {
        claimId: claim.id,
        status: 'APPROVED',
        recordedPaymentId,
        invoiceId: resolvedInvoiceId,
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
    if (claim.quotationId) {
      revalidatePath(`/quote/${claim.quotationId}`);
    }

    return { success: true, data: txResult };
  } catch (error: any) {
    console.error('[REVIEW_MANUAL_PAYMENT_CLAIM_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to review payment claim.',
    };
  }
}
