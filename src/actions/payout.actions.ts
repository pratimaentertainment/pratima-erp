'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { serializePrisma } from '@/lib/serialize';
import {
  Prisma,
  AccountType,
  EntryType,
  VoucherType,
  PayoutStatus,
  TdsSection,
  PaymentMethod,
} from '@prisma/client';
import { AccountingService } from '@/services/accounting.service';
import { AccountingSyncService } from '@/services/accounting-sync.service';
import { RoleService } from '@/services/role.service';
import { calculateTdsBreakdownPaise } from '@/lib/finance/pricing-calculator';
import { z } from 'zod';

const AUTHORIZED_PAYOUT_ROLES = new Set([
  'SUPER_ADMIN',
  'TENANT_OWNER',
  'STUDIO_OWNER',
  'OWNER',
  'TENANT_ADMIN',
  'ADMIN',
  'FINANCE',
  'FINANCE_MANAGER',
  'ACCOUNTANT',
]);

function normalizeRoleKey(role: string | null | undefined): string {
  return String(role || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

async function validateSession() {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.tenantId || !user?.id) {
    throw new Error('Unauthorized: No active tenant session');
  }

  const userId = user.id as string;
  const tenantId = user.tenantId as string;

  const sessionRole = normalizeRoleKey(user.role);
  let authorized = AUTHORIZED_PAYOUT_ROLES.has(sessionRole);

  if (!authorized) {
    const dbRoles = await prisma.userRole.findMany({
      where: { userId, user: { tenantId, deletedAt: null } },
      include: { role: { select: { name: true, isSystem: true } } },
    });
    authorized = dbRoles.some(
      (ur) =>
        ur.role.isSystem === true || AUTHORIZED_PAYOUT_ROLES.has(normalizeRoleKey(ur.role.name))
    );
  }

  if (!authorized) {
    const perms = await RoleService.getEffectivePermissions(userId);
    authorized = perms.some(
      (p) =>
        ['finance', 'payouts', 'payout', 'vouchers', 'accounting'].includes(
          String(p.module || '').toLowerCase()
        )
    );
  }

  if (!authorized) {
    throw new Error('Forbidden: Payouts & Crew Bank Details require Owner, Admin, or Finance access.');
  }

  return {
    tenantId,
    userId,
  };
}

export interface PendingPayoutItem {
  id: string;
  assignmentType: 'STAFF' | 'EVENT';
  role: string;
  grossAmount: number;
  payoutStatus: PayoutStatus;
  user: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    panNumber: string | null;
    bankAccountNumber: string | null;
    bankIfsc: string | null;
    bankName: string | null;
    accountHolderName: string | null;
    upiId: string | null;
  };
  bookingId: string;
  bookingNumber: string;
  bookingTitle: string;
  eventDate: Date | null;
  createdAt: Date;
}

export interface DisbursedPayoutItem extends PendingPayoutItem {
  tdsSection: TdsSection;
  tdsRate: number;
  tdsAmount: number;
  netPayableAmount: number;
  disbursedAt: Date;
  disbursementReference: string | null;
  sourceAccountName?: string | null;
}

const disbursePayoutSchema = z.object({
  assignmentId: z.string().uuid('Invalid assignment ID'),
  assignmentType: z.enum(['STAFF', 'EVENT']),
  tdsSection: z.nativeEnum(TdsSection).default(TdsSection.NONE),
  paymentMethod: z.enum(['BANK', 'CASH', 'UPI']).default('BANK'),
  sourceAccountId: z.string().uuid('Invalid source ledger account ID'),
  referenceNumber: z.string().min(1, 'Reference number or disbursement note is required'),
});

export type DisbursePayoutInput = z.infer<typeof disbursePayoutSchema>;

/**
 * Fetches all pending freelancer crew payout assignments across both StaffAssignment and EventAssignment.
 */
export async function getPendingFreelancerPayoutsAction(): Promise<{
  success: boolean;
  data?: {
    pendingPayouts: PendingPayoutItem[];
    sourceAccounts: Array<{ id: string; name: string; code: string | null; type: AccountType }>;
    isTdsEnabled: boolean;
  };
  error?: string;
}> {
  try {
    const { tenantId } = await validateSession();

    // 1. Fetch Tenant settings
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { isTdsEnabled: true },
    });

    // 2. Fetch StaffAssignments (all active with payout > 0 to build deduplication key set, then filter pending)
    const allStaffAssignments = await prisma.staffAssignment.findMany({
      where: {
        tenantId,
        deletedAt: null,
        payoutAmount: { not: null, gt: 0 },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            panNumber: true,
            bankAccountNumber: true,
            bankIfsc: true,
            bankName: true,
            accountHolderName: true,
            upiId: true,
          },
        },
        freelancer: {
          select: {
            id: true,
            name: true,
            phone: true,
            whatsapp: true,
            panNumber: true,
            specialty: true,
            bankAccountNumber: true,
            bankIfsc: true,
            bankName: true,
            accountHolderName: true,
            upiId: true,
          },
        },
        subEvent: {
          include: {
            eventBooking: {
              select: {
                id: true,
                bookingNumber: true,
                title: true,
                startDate: true,
                deletedAt: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const normalizeRole = (r: string | null | undefined) => (r || '').trim().toUpperCase();
    const staffPayoutKeys = new Set<string>();
    const staffAssignments = [];

    for (const sa of allStaffAssignments) {
      if (sa.subEvent?.eventBooking?.deletedAt) continue;
      const bookingId = sa.subEvent.eventBooking.id;
      const personKey = sa.freelancerId ? `F:${sa.freelancerId}` : sa.userId ? `U:${sa.userId}` : null;
      if (personKey) {
        staffPayoutKeys.add(`${bookingId}:${personKey}:${normalizeRole(sa.role)}`);
      }
      if (sa.payoutStatus !== PayoutStatus.PAID) {
        staffAssignments.push(sa);
      }
    }

    // 3. Fetch Pending EventAssignments
    const rawEventAssignments = await prisma.eventAssignment.findMany({
      where: {
        eventBooking: { tenantId, deletedAt: null },
        payoutStatus: { not: PayoutStatus.PAID },
        agreedPayment: { not: null, gt: 0 },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            panNumber: true,
            bankAccountNumber: true,
            bankIfsc: true,
            bankName: true,
            accountHolderName: true,
            upiId: true,
          },
        },
        freelancer: {
          select: {
            id: true,
            name: true,
            phone: true,
            whatsapp: true,
            panNumber: true,
            specialty: true,
            bankAccountNumber: true,
            bankIfsc: true,
            bankName: true,
            accountHolderName: true,
            upiId: true,
          },
        },
        eventBooking: {
          select: {
            id: true,
            bookingNumber: true,
            title: true,
            startDate: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Exclude mirrored EventAssignment rows already tracked by a StaffAssignment on the same booking/person/role
    const eventAssignments = rawEventAssignments.filter((ea) => {
      const personKey = ea.freelancerId ? `F:${ea.freelancerId}` : ea.userId ? `U:${ea.userId}` : null;
      if (!personKey) return true;
      return !staffPayoutKeys.has(`${ea.eventBookingId}:${personKey}:${normalizeRole(ea.role)}`);
    });

    // 4. Fetch available Cash & Bank source accounts
    let sourceAccounts = await prisma.account.findMany({
      where: {
        tenantId,
        deletedAt: null,
        type: AccountType.ASSET,
        OR: [
          { code: { in: ['1010', '1020', '1030'] } },
          { name: { contains: 'Bank', mode: 'insensitive' } },
          { name: { contains: 'Cash', mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        name: true,
        code: true,
        type: true,
      },
      orderBy: [{ code: 'asc' }, { name: 'asc' }],
    });

    if (sourceAccounts.length === 0) {
      await AccountingService.initializeDefaultAccounts(tenantId);
      sourceAccounts = await prisma.account.findMany({
        where: {
          tenantId,
          deletedAt: null,
          type: AccountType.ASSET,
          OR: [
            { code: { in: ['1010', '1020', '1030'] } },
            { name: { contains: 'Bank', mode: 'insensitive' } },
            { name: { contains: 'Cash', mode: 'insensitive' } },
          ],
        },
        select: { id: true, name: true, code: true, type: true },
        orderBy: [{ code: 'asc' }, { name: 'asc' }],
      });
    }

    // 5. Merge and format unified pending payout items
    // Prioritize native Freelancer Bank / UPI fields; fall back to same-tenant User only when a native field is null.
    const freelancerPhones = Array.from(
      new Set(
        [...staffAssignments, ...eventAssignments]
          .map((a) => a.freelancer?.phone?.trim())
          .filter((v): v is string => Boolean(v))
      )
    );
    const freelancerPans = Array.from(
      new Set(
        [...staffAssignments, ...eventAssignments]
          .map((a) => a.freelancer?.panNumber?.trim().toUpperCase())
          .filter((v): v is string => Boolean(v))
      )
    );

    const matchingUserBankProfiles =
      freelancerPhones.length > 0 || freelancerPans.length > 0
        ? await prisma.user.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                ...(freelancerPhones.length > 0 ? [{ phone: { in: freelancerPhones } }] : []),
                ...(freelancerPans.length > 0 ? [{ panNumber: { in: freelancerPans } }] : []),
              ],
            },
            select: {
              email: true,
              phone: true,
              panNumber: true,
              bankAccountNumber: true,
              bankIfsc: true,
              bankName: true,
              accountHolderName: true,
              upiId: true,
            },
          })
        : [];

    const buildFreelancerRecipient = (fl: {
      id: string;
      name: string;
      phone: string | null;
      panNumber: string | null;
      bankAccountNumber?: string | null;
      bankIfsc?: string | null;
      bankName?: string | null;
      accountHolderName?: string | null;
      upiId?: string | null;
    }) => {
      const cleanPhone = fl.phone?.trim();
      const cleanPan = fl.panNumber?.trim().toUpperCase();
      const matchedUser = matchingUserBankProfiles.find(
        (u) =>
          (cleanPhone && u.phone?.trim() === cleanPhone) ||
          (cleanPan && u.panNumber?.trim().toUpperCase() === cleanPan)
      );

      return {
        id: fl.id,
        name: fl.name,
        email: matchedUser?.email ?? null,
        phone: fl.phone,
        panNumber: fl.panNumber || matchedUser?.panNumber || null,
        bankAccountNumber: fl.bankAccountNumber || matchedUser?.bankAccountNumber || null,
        bankIfsc: fl.bankIfsc || matchedUser?.bankIfsc || null,
        bankName: fl.bankName || matchedUser?.bankName || null,
        accountHolderName: fl.accountHolderName || matchedUser?.accountHolderName || null,
        upiId: fl.upiId || matchedUser?.upiId || null,
      };
    };

    const unifiedList: PendingPayoutItem[] = [];

    for (const sa of staffAssignments) {
      const recipient = sa.freelancer
        ? buildFreelancerRecipient(sa.freelancer)
        : (sa.user || {
            id: 'unassigned',
            name: 'Unassigned Crew',
            email: null,
            phone: null,
            panNumber: null,
            bankAccountNumber: null,
            bankIfsc: null,
            bankName: null,
            accountHolderName: null,
            upiId: null,
          });

      unifiedList.push({
        id: sa.id,
        assignmentType: 'STAFF',
        role: sa.role,
        grossAmount: Number(sa.payoutAmount),
        payoutStatus: sa.payoutStatus,
        user: recipient,
        bookingId: sa.subEvent.eventBooking.id,
        bookingNumber: sa.subEvent.eventBooking.bookingNumber,
        bookingTitle: sa.subEvent.eventBooking.title,
        eventDate: sa.subEvent.eventDate || sa.subEvent.eventBooking.startDate,
        createdAt: sa.createdAt,
      });
    }

    for (const ea of eventAssignments) {
      const recipient = ea.freelancer
        ? buildFreelancerRecipient(ea.freelancer)
        : (ea.user || {
            id: 'unassigned',
            name: 'Unassigned Crew',
            email: null,
            phone: null,
            panNumber: null,
            bankAccountNumber: null,
            bankIfsc: null,
            bankName: null,
            accountHolderName: null,
            upiId: null,
          });

      unifiedList.push({
        id: ea.id,
        assignmentType: 'EVENT',
        role: ea.role,
        grossAmount: Number(ea.agreedPayment),
        payoutStatus: ea.payoutStatus,
        user: recipient,
        bookingId: ea.eventBooking.id,
        bookingNumber: ea.eventBooking.bookingNumber,
        bookingTitle: ea.eventBooking.title,
        eventDate: ea.eventBooking.startDate,
        createdAt: ea.createdAt,
      });
    }

    return {
      success: true,
      data: {
        pendingPayouts: serializePrisma(unifiedList),
        sourceAccounts: serializePrisma(sourceAccounts),
        isTdsEnabled: Boolean(tenant?.isTdsEnabled),
      },
    };
  } catch (error: any) {
    console.error('[GET_PENDING_PAYOUTS_ERROR]', error);
    return { success: false, error: error.message || 'Failed to fetch pending freelancer payouts' };
  }
}

/**
 * Executes a freelancer payout disbursement with statutory TDS deduction & multi-mode Cash/Bank routing.
 */
export async function disburseFreelancerPayoutAction(
  input: DisbursePayoutInput
): Promise<{
  success: boolean;
  message?: string;
  voucherNumber?: string;
  error?: string;
}> {
  try {
    const { tenantId, userId } = await validateSession();
    const validated = disbursePayoutSchema.parse(input);

    const result = await prisma.$transaction(async (tx) => {
      // 1. Fetch Tenant settings
      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { isTdsEnabled: true },
      });
      const isTdsEnabled = Boolean(tenant?.isTdsEnabled);

      // 2. Fetch source asset account (Bank or Cash)
      const sourceAccount = await tx.account.findFirst({
        where: {
          id: validated.sourceAccountId,
          tenantId,
          type: AccountType.ASSET,
          deletedAt: null,
        },
      });

      if (!sourceAccount) {
        throw new Error('Invalid or unauthorized source ledger account.');
      }

      // 3. Fetch Assignment and Freelancer details
      let grossAmount = 0;
      let crewName = 'Freelancer';
      let crewRole = 'Crew';
      let bookingLabel = '';
      let crewUser: any = null;

      if (validated.assignmentType === 'STAFF') {
        const staffAsg = await tx.staffAssignment.findFirst({
          where: { id: validated.assignmentId, tenantId, deletedAt: null },
          include: {
            user: true,
            freelancer: true,
            subEvent: {
              include: { eventBooking: true },
            },
          },
        });

        if (!staffAsg) throw new Error('Staff crew assignment not found.');
        if (staffAsg.payoutStatus === PayoutStatus.PAID) {
          throw new Error('This assignment has already been disbursed and paid.');
        }

        grossAmount = Number(staffAsg.payoutAmount || 0);
        crewName = staffAsg.freelancer?.name || staffAsg.user?.name || 'Crew Specialist';
        crewRole = staffAsg.role;
        bookingLabel = `#${staffAsg.subEvent.eventBooking.bookingNumber} (${staffAsg.subEvent.eventBooking.title})`;
        crewUser = staffAsg.freelancer || staffAsg.user;
      } else {
        const eventAsg = await tx.eventAssignment.findFirst({
          where: {
            id: validated.assignmentId,
            eventBooking: { tenantId, deletedAt: null },
          },
          include: {
            user: true,
            freelancer: true,
            eventBooking: true,
          },
        });

        if (!eventAsg) throw new Error('Event crew assignment not found.');
        if (eventAsg.payoutStatus === PayoutStatus.PAID) {
          throw new Error('This assignment has already been disbursed and paid.');
        }

        grossAmount = Number(eventAsg.agreedPayment || 0);
        crewName = eventAsg.freelancer?.name || eventAsg.user?.name || 'Crew Specialist';
        crewRole = eventAsg.role;
        bookingLabel = `#${eventAsg.eventBooking.bookingNumber} (${eventAsg.eventBooking.title})`;
        crewUser = eventAsg.freelancer || eventAsg.user;
      }

      if (grossAmount <= 0) {
        throw new Error('Agreed payout amount must be greater than zero to disburse.');
      }

      // 4. Calculate Statutory TDS in Integer Paise (Section 194J / 194C / 206AA)
      let rawTdsRate = 0;
      let appliedSection: TdsSection = TdsSection.NONE;

      if (isTdsEnabled && validated.tdsSection !== TdsSection.NONE) {
        appliedSection = validated.tdsSection;

        // Check PAN status: If missing PAN, Section 206AA mandates a 20% flat withholding
        const hasPan = Boolean(crewUser?.panNumber && crewUser.panNumber.trim().length === 10);

        if (!hasPan) {
          rawTdsRate = 20.0;
        } else {
          switch (validated.tdsSection) {
            case TdsSection.SEC_194J_PROFESSIONAL:
              rawTdsRate = 10.0;
              break;
            case TdsSection.SEC_194J_TECHNICAL:
              rawTdsRate = 2.0;
              break;
            case TdsSection.SEC_194C_CONTRACTOR:
              rawTdsRate = 1.0;
              break;
            default:
              rawTdsRate = 0;
          }
        }
      }

      const tdsBreakdown = calculateTdsBreakdownPaise({
        grossAmount,
        tdsRate: rawTdsRate,
      });
      grossAmount = tdsBreakdown.grossAmount;
      const tdsRate = tdsBreakdown.tdsRate;
      const tdsAmount = tdsBreakdown.tdsAmount;
      const netPayableAmount = tdsBreakdown.netPayableAmount;

      // 5. Update Assignment record
      const updateData = {
        tdsSection: appliedSection,
        tdsRate: new Prisma.Decimal(tdsRate.toFixed(2)),
        tdsAmount: new Prisma.Decimal(tdsAmount.toFixed(2)),
        netPayableAmount: new Prisma.Decimal(netPayableAmount.toFixed(2)),
        disbursedAt: new Date(),
        disbursementReference: validated.referenceNumber.trim(),
        sourceBankAccountId: sourceAccount.id,
        payoutStatus: PayoutStatus.PAID,
      };

      if (validated.assignmentType === 'STAFF') {
        const updatedStaff = await tx.staffAssignment.update({
          where: { id: validated.assignmentId },
          data: updateData,
          include: {
            subEvent: { select: { eventBookingId: true } },
          },
        });

        // Sync mirrored EventAssignment status once no remaining unpaid StaffAssignments exist for this booking/crew/role
        const personFilter = updatedStaff.freelancerId
          ? { freelancerId: updatedStaff.freelancerId }
          : updatedStaff.userId
          ? { userId: updatedStaff.userId }
          : null;

        if (personFilter && updatedStaff.subEvent?.eventBookingId) {
          const remainingUnpaid = await tx.staffAssignment.count({
            where: {
              tenantId,
              deletedAt: null,
              role: updatedStaff.role,
              payoutStatus: { not: PayoutStatus.PAID },
              payoutAmount: { not: null, gt: 0 },
              subEvent: { eventBookingId: updatedStaff.subEvent.eventBookingId },
              ...personFilter,
            },
          });

          if (remainingUnpaid === 0) {
            await tx.eventAssignment.updateMany({
              where: {
                eventBookingId: updatedStaff.subEvent.eventBookingId,
                role: updatedStaff.role,
                payoutStatus: { not: PayoutStatus.PAID },
                ...personFilter,
              },
              data: {
                payoutStatus: PayoutStatus.PAID,
                disbursedAt: updateData.disbursedAt,
                disbursementReference: updateData.disbursementReference,
              },
            });
          }
        }
      } else {
        await tx.eventAssignment.update({
          where: { id: validated.assignmentId },
          data: updateData,
        });
      }

      // 6. Post Double-Entry PAYMENT Voucher
      // DEBIT:  Freelancer & Crew Payouts Payable (2020) [Gross Amount]
      // CREDIT: Duties & Taxes - TDS Payable (2070)      [TDS Amount, if any]
      // CREDIT: Source Asset Ledger (Bank/Cash)         [Net Payable Amount]
      const payableAccount = await AccountingSyncService.getOrCreateTargetAccount(
        tenantId,
        { code: '2020', preferredNameKeyword: 'Payouts Payable' },
        AccountType.LIABILITY,
        tx
      );

      const voucherEntries: Array<{ accountId: string; type: EntryType; amount: number }> = [
        {
          accountId: payableAccount.id,
          type: EntryType.DEBIT,
          amount: grossAmount,
        },
      ];

      if (tdsAmount > 0) {
        const tdsAccount = await AccountingSyncService.getOrCreateTargetAccount(
          tenantId,
          { code: '2070', preferredNameKeyword: 'TDS Payable' },
          AccountType.LIABILITY,
          tx
        );
        voucherEntries.push({
          accountId: tdsAccount.id,
          type: EntryType.CREDIT,
          amount: tdsAmount,
        });
      }

      voucherEntries.push({
        accountId: sourceAccount.id,
        type: EntryType.CREDIT,
        amount: netPayableAmount,
      });

      const tdsNarration = tdsAmount > 0 ? ` [TDS u/s ${appliedSection.replace('SEC_', '')} @ ${tdsRate}%: ₹${tdsAmount.toFixed(2)}]` : '';
      const narration = `Payout disbursement for ${crewName} (${crewRole}) on booking ${bookingLabel} via ${validated.paymentMethod} from ${sourceAccount.name}. Ref: ${validated.referenceNumber.trim()}.${tdsNarration}`;

      const voucher = await AccountingService.createVoucher({
        tenantId,
        userId,
        type: VoucherType.PAYMENT,
        date: new Date(),
        referenceId: `PAY-DISB-${validated.assignmentId}`,
        narration,
        entries: voucherEntries,
        tx,
      });

      // 7. Activity Timeline Audit Log
      await tx.activityTimeline.create({
        data: {
          tenantId,
          entityType: 'CREW_PAYOUT',
          entityId: validated.assignmentId,
          action: 'PAYOUT_DISBURSED',
          notes: `Disbursed ₹${netPayableAmount.toFixed(2)} to ${crewName} via ${validated.paymentMethod} (Ref: ${validated.referenceNumber.trim()}). Voucher #${voucher.voucherNumber}.${tdsNarration}`,
          createdById: userId,
        },
      });

      return {
        success: true,
        message: `Disbursed ₹${netPayableAmount.toFixed(2)} to ${crewName}. Payment Voucher #${voucher.voucherNumber} posted.`,
        voucherNumber: voucher.voucherNumber,
      };
    });

    revalidatePath('/finance/payouts');
    revalidatePath('/finance/vouchers');
    revalidatePath('/dashboard');

    return result;
  } catch (error: any) {
    console.error('[DISBURSE_PAYOUT_ERROR]', error);
    return { success: false, error: error.message || 'Failed to disburse freelancer payout' };
  }
}
