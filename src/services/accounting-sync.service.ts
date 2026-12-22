import { prisma } from '@/lib/prisma';
import { auth } from '@/auth';
import { serializePrisma } from '@/lib/serialize';
import { AccountingService } from './accounting.service';
import {
  assertFiniteNonNegative,
  calculateReceiptSettlementPaise,
  fromPaise,
  resolveStaffAccrualPlan,
  toPaise,
} from '@/lib/finance/pricing-calculator';
import { buildInvoiceRevenueJournalPlan } from '@/lib/finance/double-entry';
import {
  VoucherType,
  EntryType,
  AccountType,
  PaymentMethod,
  Prisma,
} from '@prisma/client';

export interface SyncBookingAdvanceParams {
  bookingId: string;
  advanceAmount?: number | string | null;
  paymentMethod?: 'BANK' | 'CASH' | string | null;
  tenantId?: string;
  userId?: string;
  tx?: Prisma.TransactionClient;
}

export interface SyncFreelancerPayoutParams {
  assignmentId: string;
  assignmentType?: 'STAFF' | 'EVENT';
  payoutAmount?: number | string | null;
  tenantId?: string;
  userId?: string;
  tx?: Prisma.TransactionClient;
}

export interface SyncPaymentReceiptParams {
  paymentId: string;
  invoiceId?: string | null;
  tenantId: string;
  amount: number | string | Prisma.Decimal;
  settleAmount?: number | string | Prisma.Decimal | null;
  surplusAmount?: number | string | Prisma.Decimal | null;
  paymentMethod: PaymentMethod | string;
  receiptNumber: string;
  paymentDate?: Date | string | null;
  isFirstPayment?: boolean;
  clientName?: string | null;
  invoiceNumber?: string | null;
  bookingTitle?: string | null;
  userId?: string;
  tx?: Prisma.TransactionClient;
}

export interface SyncInvoiceRevenueParams {
  invoiceId: string;
  tenantId?: string;
  userId?: string;
  tx?: Prisma.TransactionClient;
}

export interface ReverseInvoiceRevenueParams {
  invoiceId: string;
  reason?: string;
  tenantId?: string;
  userId?: string;
  tx?: Prisma.TransactionClient;
}

export class AccountingSyncService {
  /**
   * Resolves active user session and tenant context.
   */
  private static async resolveSession(overrides?: { tenantId?: string; userId?: string }) {
    if (overrides?.tenantId) {
      return {
        tenantId: overrides.tenantId,
        userId: overrides.userId || 'system',
      };
    }

    const session = await auth();
    const user = session?.user as any;
    if (!user?.tenantId) {
      throw new Error('Unauthorized: No active tenant session');
    }

    return {
      tenantId: user.tenantId as string,
      userId: user.id as string,
    };
  }

  /**
   * Helper to ensure default ledgers are present for the tenant
   * and find matching accounts by code, name keyword, or account type.
   */
  public static async getOrCreateTargetAccount(
    tenantId: string,
    target: string | { code?: string; preferredNameKeyword?: string },
    fallbackType: AccountType,
    client: Prisma.TransactionClient | typeof prisma = prisma
  ) {
    const code = typeof target === 'object' ? target.code : undefined;
    const preferredNameKeyword =
      typeof target === 'string' ? target : target.preferredNameKeyword;

    let account = null;

    if (code) {
      account = await client.account.findFirst({
        where: {
          tenantId,
          code,
          deletedAt: null,
        },
      });
    }

    if (!account && preferredNameKeyword) {
      account = await client.account.findFirst({
        where: {
          tenantId,
          deletedAt: null,
          name: { contains: preferredNameKeyword, mode: 'insensitive' },
        },
      });
    }

    if (!account) {
      // Find any active account of fallbackType
      account = await client.account.findFirst({
        where: {
          tenantId,
          type: fallbackType,
          deletedAt: null,
        },
      });
    }

    if (!account) {
      // Seed default accounts if missing for this tenant
      await AccountingService.initializeDefaultAccounts(tenantId, client);

      if (code) {
        account = await client.account.findFirst({
          where: {
            tenantId,
            code,
            deletedAt: null,
          },
        });
      }

      if (!account && preferredNameKeyword) {
        account = await client.account.findFirst({
          where: {
            tenantId,
            deletedAt: null,
            name: { contains: preferredNameKeyword, mode: 'insensitive' },
          },
        });
      }

      if (!account) {
        account = await client.account.findFirst({
          where: { tenantId, type: fallbackType, deletedAt: null },
        });
      }
    }

    if (!account) {
      throw new Error(
        `Failed to resolve or create a valid ${fallbackType} account for automated synchronization.`
      );
    }

    return account;
  }

  /**
   * Synchronizes customer payment receipts to the double-entry accounting ledger.
   * Generates a RECEIPT Voucher:
   *   DEBIT:  Bank Account (1030) or Cash on Hand (1010) [Asset]
   *   CREDIT: Client Booking Advances (2030) [Liability, if advance deposit]
   *           OR Wedding & Event Photography Revenue (4010) [Revenue, if settlement]
   * Enforces strict idempotency via referenceId: "PMT-{paymentId}".
   */
  static async syncPaymentReceiptToAccounts(params: SyncPaymentReceiptParams) {
    const { tenantId, userId } = await this.resolveSession({
      tenantId: params.tenantId,
      userId: params.userId,
    });

    if (!params.paymentId) {
      throw new Error('Payment ID is required for payment receipt accounting sync.');
    }

    const client = params.tx || prisma;
    const rawAmount =
      typeof params.amount === 'number' || typeof params.amount === 'string'
        ? params.amount
        : params.amount.toString();
    const settled = calculateReceiptSettlementPaise({
      amount: rawAmount,
      settleAmount:
        params.settleAmount !== undefined && params.settleAmount !== null
          ? params.settleAmount.toString()
          : null,
      surplusAmount:
        params.surplusAmount !== undefined && params.surplusAmount !== null
          ? params.surplusAmount.toString()
          : null,
    });
    const amountNum = settled.amount;

    const referenceId = `PMT-${params.paymentId}`;

    // 1. Idempotency Check: Avoid double-posting the payment voucher
    const existingVoucher = await client.financialVoucher.findFirst({
      where: {
        tenantId,
        referenceId,
        deletedAt: null,
      },
      include: {
        entries: {
          include: { account: true },
        },
      },
    });

    if (existingVoucher) {
      return serializePrisma({
        success: true,
        message: `Payment receipt voucher already posted for payment #${params.receiptNumber}.`,
        voucher: existingVoucher,
        alreadySynced: true,
      });
    }

    // 2. Resolve Debit Ledger (Cash on Hand vs Bank Account)
    const isCash = String(params.paymentMethod).toUpperCase() === 'CASH';
    const debitAccount = await this.getOrCreateTargetAccount(
      tenantId,
      isCash
        ? { code: '1010', preferredNameKeyword: 'Cash on Hand' }
        : { code: '1030', preferredNameKeyword: 'Bank' },
      AccountType.ASSET,
      client
    );

    // 3. Resolve Credit Entries & Double-Entry Allocation (Integer-Paise Exact)
    const creditEntries: Array<{ accountId: string; type: EntryType; amount: number }> = [];
    const surplusNum = settled.surplusAmount;

    if (params.invoiceId) {
      // Invoice Settlement: Credits Accounts Receivable (1100) and routes any surplus to Client Excess (2080)
      const arAccount = await this.getOrCreateTargetAccount(
        tenantId,
        { code: '1100', preferredNameKeyword: 'Accounts Receivable' },
        AccountType.ASSET,
        client
      );

      const settleNum = settled.settleAmount;

      if (surplusNum > 0) {
        const surplusAccount = await this.getOrCreateTargetAccount(
          tenantId,
          { code: '2080', preferredNameKeyword: 'Client Excess' },
          AccountType.LIABILITY,
          client
        );

        if (settleNum > 0) {
          creditEntries.push({
            accountId: arAccount.id,
            type: EntryType.CREDIT,
            amount: settleNum,
          });
        }

        creditEntries.push({
          accountId: surplusAccount.id,
          type: EntryType.CREDIT,
          amount: surplusNum,
        });
      } else {
        creditEntries.push({
          accountId: arAccount.id,
          type: EntryType.CREDIT,
          amount: amountNum,
        });
      }
    } else {
      // Standalone Advance Booking Deposit without Invoice: Credits Client Booking Advances (2030)
      const advanceAccount = await this.getOrCreateTargetAccount(
        tenantId,
        { code: '2030', preferredNameKeyword: 'Client Booking Advances' },
        AccountType.LIABILITY,
        client
      );

      creditEntries.push({
        accountId: advanceAccount.id,
        type: EntryType.CREDIT,
        amount: amountNum,
      });
    }

    // 4. Construct narration
    const clientLabel = params.clientName ? ` from ${params.clientName}` : '';
    const contextLabel = params.bookingTitle
      ? ` for ${params.bookingTitle}`
      : params.invoiceNumber
      ? ` for Invoice #${params.invoiceNumber}`
      : '';
    const surplusNote = surplusNum > 0 ? ` (Includes ₹${surplusNum.toFixed(2)} surplus credited to Client Retainer)` : '';

    const narration = `Receipt #${params.receiptNumber} received via ${params.paymentMethod}${clientLabel}${contextLabel}${surplusNote}.`.trim();

    // 5. Post double-entry receipt voucher
    const voucher = await AccountingService.createVoucher({
      tenantId,
      userId,
      type: VoucherType.RECEIPT,
      date: params.paymentDate ? new Date(params.paymentDate) : new Date(),
      referenceId,
      narration,
      entries: [
        {
          accountId: debitAccount.id,
          type: EntryType.DEBIT,
          amount: amountNum,
        },
        ...creditEntries,
      ],
      tx: params.tx,
    });

    return serializePrisma({
      success: true,
      message: `Payment receipt voucher ${voucher.voucherNumber} posted successfully.`,
      voucher,
      alreadySynced: false,
    });
  }

  /**
   * Synchronizes booking advance deposits to the double-entry accounting ledger.
   * Generates a RECEIPT Voucher:
   *   DEBIT:  Bank / Cash Account (Asset Inflow)
   *   CREDIT: Client Booking Advances / Photography Revenue (Liability/Revenue)
   * Enforces strict idempotency via referenceId: "BKG-ADV-{bookingId}".
   */
  static async syncBookingAdvanceToAccounts(params: SyncBookingAdvanceParams) {
    const { tenantId, userId } = await this.resolveSession({
      tenantId: params.tenantId,
      userId: params.userId,
    });

    if (!params.bookingId) {
      throw new Error('Booking ID is required for advance synchronization');
    }

    const client = params.tx || prisma;

    // 1. Fetch booking details
    const booking = await client.eventBooking.findFirst({
      where: { id: params.bookingId, tenantId, deletedAt: null },
      include: {
        customer: true,
        invoice: true,
      },
    });

    if (!booking) {
      throw new Error('Event booking not found or unauthorized');
    }

    const referenceId = `BKG-ADV-${booking.id}`;

    // 2. Idempotency Check: Avoid double-posting the advance voucher
    const existingVoucher = await client.financialVoucher.findFirst({
      where: {
        tenantId,
        referenceId,
        deletedAt: null,
      },
      include: {
        entries: {
          include: { account: true },
        },
      },
    });

    if (existingVoucher) {
      return serializePrisma({
        success: true,
        message: 'Advance receipt voucher already posted for this booking.',
        voucher: existingVoucher,
        alreadySynced: true,
      });
    }

    // 3. Resolve Amount (Integer-Paise Exact)
    let rawAdvance = 0;
    if (params.advanceAmount !== undefined && params.advanceAmount !== null) {
      rawAdvance = assertFiniteNonNegative(params.advanceAmount, 'advanceAmount');
    } else if (booking.invoice?.paidAmount) {
      rawAdvance = assertFiniteNonNegative(booking.invoice.paidAmount.toString(), 'paidAmount');
    }

    const finalAmount = fromPaise(toPaise(rawAdvance));
    if (finalAmount <= 0) {
      throw new Error('Advance amount must be greater than zero to post a financial voucher.');
    }

    // 4. Resolve Debit Ledger (Bank or Cash)
    const isCash = params.paymentMethod?.toUpperCase() === 'CASH';
    const debitAccount = await this.getOrCreateTargetAccount(
      tenantId,
      isCash
        ? { code: '1010', preferredNameKeyword: 'Cash on Hand' }
        : { code: '1030', preferredNameKeyword: 'Bank' },
      AccountType.ASSET,
      client
    );

    // 5. Resolve Credit Ledger (Advance deposit or Event Revenue)
    const creditAccount = await this.getOrCreateTargetAccount(
      tenantId,
      { code: '2030', preferredNameKeyword: 'Client Booking Advances' },
      AccountType.LIABILITY,
      client
    );

    // 6. Post double-entry voucher
    const voucher = await AccountingService.createVoucher({
      tenantId,
      userId,
      type: VoucherType.RECEIPT,
      date: new Date(),
      referenceId,
      narration: `Advance deposit received for booking #${booking.bookingNumber} (${booking.title}) from ${booking.customer.firstName} ${booking.customer.lastName}.`,
      entries: [
        {
          accountId: debitAccount.id,
          type: EntryType.DEBIT,
          amount: finalAmount,
        },
        {
          accountId: creditAccount.id,
          type: EntryType.CREDIT,
          amount: finalAmount,
        },
      ],
      tx: params.tx,
    });

    return serializePrisma({
      success: true,
      message: `Advance voucher ${voucher.voucherNumber} posted successfully.`,
      voucher,
      alreadySynced: false,
    });
  }

  /**
   * Synchronizes agreed freelancer / crew payouts into accounts when dispatch duties or raw backups are verified.
   * Generates a JOURNAL Voucher:
   *   DEBIT:  Freelancer & Crew Shooting Fees (Expense)
   *   CREDIT: Freelancer & Crew Payouts Payable (Liability)
   * Supports per-SubEvent `StaffAssignment` (`ASG-STAFF-{id}`) so multi-subevent bookings accrue the full sum,
   * while remaining backward-compatible with legacy `ASG-PAYOUT-{eventAssignmentId}` vouchers.
   */
  static async syncFreelancerPayoutToAccounts(params: SyncFreelancerPayoutParams) {
    const { tenantId, userId } = await this.resolveSession({
      tenantId: params.tenantId,
      userId: params.userId,
    });

    if (!params.assignmentId) {
      throw new Error('Assignment ID is required for payout synchronization');
    }

    const client = params.tx || prisma;

    // 1A. Resolve StaffAssignment directly when assignmentType === 'STAFF' or fallback lookup matches StaffAssignment
    const staffAsg =
      params.assignmentType !== 'EVENT'
        ? await client.staffAssignment.findFirst({
            where: {
              id: params.assignmentId,
              tenantId,
              deletedAt: null,
            },
            include: {
              user: true,
              freelancer: true,
              subEvent: {
                include: { eventBooking: true },
              },
            },
          })
        : null;

    if (staffAsg && staffAsg.subEvent?.eventBooking) {
      if (staffAsg.voucherId) {
        const linkedVoucher = await client.financialVoucher.findFirst({
          where: { id: staffAsg.voucherId, tenantId, deletedAt: null },
          include: { entries: { include: { account: true } } },
        });
        if (linkedVoucher) {
          return serializePrisma({
            success: true,
            message: 'Crew payout liability voucher already posted.',
            voucher: linkedVoucher,
            alreadySynced: true,
          });
        }
      }

      const personFilter = staffAsg.freelancerId
        ? { freelancerId: staffAsg.freelancerId }
        : staffAsg.userId
        ? { userId: staffAsg.userId }
        : null;

      const siblingStaff = personFilter
        ? await client.staffAssignment.findMany({
            where: {
              tenantId,
              deletedAt: null,
              role: staffAsg.role,
              ...personFilter,
              subEvent: {
                eventBookingId: staffAsg.subEvent.eventBookingId,
                deletedAt: null,
              },
            },
            orderBy: { createdAt: 'asc' },
            select: { id: true, payoutAmount: true, voucherId: true },
          })
        : [{ id: staffAsg.id, payoutAmount: staffAsg.payoutAmount, voucherId: staffAsg.voucherId }];

      const existingStaffVoucher = await client.financialVoucher.findFirst({
        where: {
          tenantId,
          deletedAt: null,
          referenceId: { in: [`ASG-STAFF-${staffAsg.id}`, `ASG-PAYOUT-${staffAsg.id}`] },
        },
        include: { entries: { include: { account: true } } },
      });

      let legacyEventVoucher: { id: string; totalDebitAmount: number } | null = null;
      let legacyVoucherFull: any = null;
      if (!existingStaffVoucher && personFilter) {
        const matchingEv = await client.eventAssignment.findFirst({
          where: {
            eventBookingId: staffAsg.subEvent.eventBookingId,
            role: staffAsg.role,
            ...personFilter,
          },
          select: { id: true, voucherId: true },
        });
        if (matchingEv) {
          legacyVoucherFull = await client.financialVoucher.findFirst({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                ...(matchingEv.voucherId ? [{ id: matchingEv.voucherId }] : []),
                { referenceId: `ASG-PAYOUT-${matchingEv.id}` },
              ],
            },
            include: { entries: { include: { account: true } } },
          });
          if (legacyVoucherFull) {
            const totalDebitPaise = legacyVoucherFull.entries
              .filter((e: any) => e.type === EntryType.DEBIT)
              .reduce((acc: number, e: any) => acc + toPaise(e.amount.toString()), 0);
            legacyEventVoucher = {
              id: legacyVoucherFull.id,
              totalDebitAmount: fromPaise(totalDebitPaise),
            };
          }
        }
      }

      const resolvedInputPayout =
        params.payoutAmount !== undefined && params.payoutAmount !== null
          ? params.payoutAmount.toString()
          : staffAsg.payoutAmount?.toString() ?? '0';

      const plan = resolveStaffAccrualPlan({
        staffAssignment: {
          id: staffAsg.id,
          payoutAmount: resolvedInputPayout,
          voucherId: staffAsg.voucherId,
        },
        siblingStaffAssignments: siblingStaff.map((s) => ({
          id: s.id,
          payoutAmount: s.payoutAmount?.toString() ?? '0',
          voucherId: s.voucherId,
        })),
        existingStaffVoucherId: existingStaffVoucher?.id || null,
        legacyEventVoucher,
      });

      if (plan.action === 'ZERO_PAYOUT') {
        throw new Error('Agreed payout amount must be greater than zero to post a crew expense voucher.');
      }

      if (plan.action === 'SKIP_ALREADY_SYNCED' || plan.action === 'LINK_EXISTING_VOUCHER') {
        const voucherToLink =
          existingStaffVoucher?.id === plan.existingVoucherId
            ? existingStaffVoucher
            : legacyVoucherFull;

        if (!staffAsg.voucherId && plan.existingVoucherId) {
          await client.staffAssignment.update({
            where: { id: staffAsg.id },
            data: { voucherId: plan.existingVoucherId },
          });
        }

        return serializePrisma({
          success: true,
          message: 'Crew payout liability voucher already posted.',
          voucher: voucherToLink || { id: plan.existingVoucherId },
          alreadySynced: true,
        });
      }

      const expenseAccount = await this.getOrCreateTargetAccount(
        tenantId,
        { code: '5010', preferredNameKeyword: 'Freelancer & Crew Shooting Fees' },
        AccountType.EXPENSE,
        client
      );
      const payableAccount = await this.getOrCreateTargetAccount(
        tenantId,
        { code: '2020', preferredNameKeyword: 'Freelancer & Crew Payouts Payable' },
        AccountType.LIABILITY,
        client
      );

      const crewDisplayName = staffAsg.freelancer?.name || staffAsg.user?.name || 'Crew Member';
      const voucher = await AccountingService.createVoucher({
        tenantId,
        userId,
        type: VoucherType.JOURNAL,
        date: new Date(),
        referenceId: plan.referenceId,
        narration: `Accrued shoot payout for ${crewDisplayName} (${staffAsg.role}) on booking #${staffAsg.subEvent.eventBooking.bookingNumber} — ${staffAsg.subEvent.name}.`,
        entries: [
          { accountId: expenseAccount.id, type: EntryType.DEBIT, amount: plan.payoutAmount },
          { accountId: payableAccount.id, type: EntryType.CREDIT, amount: plan.payoutAmount },
        ],
        tx: params.tx,
      });

      await client.staffAssignment.update({
        where: { id: staffAsg.id },
        data: { voucherId: voucher.id },
      });

      return serializePrisma({
        success: true,
        message: `Crew fee liability voucher ${voucher.voucherNumber} posted successfully.`,
        voucher,
        alreadySynced: false,
      });
    }

    // 1B. Standalone EventAssignment path
    const assignment =
      params.assignmentType !== 'STAFF'
        ? await client.eventAssignment.findFirst({
            where: {
              id: params.assignmentId,
              eventBooking: { tenantId, deletedAt: null },
            },
            include: {
              user: true,
              freelancer: true,
              eventBooking: true,
            },
          })
        : null;

    if (!assignment) {
      throw new Error('Event crew assignment not found or unauthorized');
    }

    if (assignment.voucherId) {
      const linkedVoucher = await client.financialVoucher.findFirst({
        where: {
          id: assignment.voucherId,
          tenantId,
          deletedAt: null,
        },
        include: {
          entries: {
            include: { account: true },
          },
        },
      });
      if (linkedVoucher) {
        return serializePrisma({
          success: true,
          message: 'Crew payout liability voucher already posted.',
          voucher: linkedVoucher,
          alreadySynced: true,
        });
      }
    }

    const referenceId = `ASG-PAYOUT-${assignment.id}`;

    // 2. Idempotency Check
    const existingVoucher = await client.financialVoucher.findFirst({
      where: {
        tenantId,
        referenceId: { in: [referenceId, `ASG-PAYOUT-${params.assignmentId}`] },
        deletedAt: null,
      },
      include: {
        entries: {
          include: { account: true },
        },
      },
    });

    if (existingVoucher) {
      if (!assignment.voucherId) {
        await client.eventAssignment.update({
          where: { id: assignment.id },
          data: { voucherId: existingVoucher.id },
        });
      }
      return serializePrisma({
        success: true,
        message: 'Crew payout liability voucher already posted.',
        voucher: existingVoucher,
        alreadySynced: true,
      });
    }

    // 3. Resolve payout amount (Integer-Paise Exact)
    const rawPayout =
      params.payoutAmount !== undefined && params.payoutAmount !== null
        ? assertFiniteNonNegative(params.payoutAmount, 'payoutAmount')
        : assignment.agreedPayment
        ? assertFiniteNonNegative(assignment.agreedPayment.toString(), 'agreedPayment')
        : 0;
    const finalPayout = fromPaise(toPaise(rawPayout));

    if (finalPayout <= 0) {
      throw new Error('Agreed payout amount must be greater than zero to post a crew expense voucher.');
    }

    // 4. Resolve Expense Ledger (Debit)
    const expenseAccount = await this.getOrCreateTargetAccount(
      tenantId,
      { code: '5010', preferredNameKeyword: 'Freelancer & Crew Shooting Fees' },
      AccountType.EXPENSE,
      client
    );

    // 5. Resolve Payable Ledger (Credit)
    const payableAccount = await this.getOrCreateTargetAccount(
      tenantId,
      { code: '2020', preferredNameKeyword: 'Freelancer & Crew Payouts Payable' },
      AccountType.LIABILITY,
      client
    );

    const crewDisplayName = assignment.freelancer?.name || assignment.user?.name || 'Crew Member';

    // 6. Post double-entry journal voucher
    const voucher = await AccountingService.createVoucher({
      tenantId,
      userId,
      type: VoucherType.JOURNAL,
      date: new Date(),
      referenceId,
      narration: `Accrued shoot payout for ${crewDisplayName} as ${assignment.role} on booking #${assignment.eventBooking.bookingNumber} (${assignment.eventBooking.title}).`,
      entries: [
        {
          accountId: expenseAccount.id,
          type: EntryType.DEBIT,
          amount: finalPayout,
        },
        {
          accountId: payableAccount.id,
          type: EntryType.CREDIT,
          amount: finalPayout,
        },
      ],
      tx: params.tx,
    });

    await client.eventAssignment.update({
      where: { id: assignment.id },
      data: { voucherId: voucher.id },
    });

    return serializePrisma({
      success: true,
      message: `Crew fee liability voucher ${voucher.voucherNumber} posted successfully.`,
      voucher,
      alreadySynced: false,
    });
  }

  /**
   * Batch synchronizes all crew assignments for an EventBooking upon wrap-up.
   */
  static async syncCompletedBookingOperations(bookingId: string, tenantIdOverride?: string) {
    const { tenantId } = await this.resolveSession({ tenantId: tenantIdOverride });

    const booking = await prisma.eventBooking.findFirst({
      where: { id: bookingId, tenantId, deletedAt: null },
      include: {
        assignments: {
          where: { agreedPayment: { not: null } },
          include: { user: true },
        },
      },
    });

    if (!booking) {
      throw new Error('Event booking not found');
    }

    const results = [];
    for (const asg of booking.assignments) {
      if (Number(asg.agreedPayment) > 0) {
        try {
          const res = await this.syncFreelancerPayoutToAccounts({
            assignmentId: asg.id,
            tenantId,
          });
          results.push(res);
        } catch (err: any) {
          console.error(`[SYNC_PAYOUT_ERR] Assignment ${asg.id}:`, err.message);
        }
      }
    }

    return results;
  }

  /**
   * Posts an idempotent double-entry JOURNAL voucher recognizing Invoice REVENUE + Output GST
   * against Accounts Receivable (1100), using authoritative integer-paise invoice totals.
   * Reference key: "INV-{invoiceId}" (matches historical InvoiceService vouchers).
   */
  static async syncInvoiceRevenueToAccounts(params: SyncInvoiceRevenueParams) {
    const { tenantId, userId } = await this.resolveSession({
      tenantId: params.tenantId,
      userId: params.userId,
    });

    if (!params.invoiceId) {
      throw new Error('Invoice ID is required for revenue voucher synchronization.');
    }

    const client = params.tx || prisma;
    const referenceId = `INV-${params.invoiceId}`;

    // 1. Idempotency Check: return existing active voucher cleanly
    const existingVoucher = await client.financialVoucher.findFirst({
      where: {
        tenantId,
        referenceId,
        isVoided: false,
        deletedAt: null,
      },
      include: {
        entries: { include: { account: true } },
      },
    });

    if (existingVoucher) {
      return serializePrisma({
        success: true,
        message: `Revenue voucher ${existingVoucher.voucherNumber} already posted.`,
        voucher: existingVoucher,
        alreadySynced: true,
        skipped: false,
      });
    }

    // 2. Fetch authoritative invoice header
    const invoice = await client.invoice.findFirst({
      where: { id: params.invoiceId, tenantId, deletedAt: null },
      select: {
        id: true,
        invoiceNumber: true,
        status: true,
        issueDate: true,
        grandTotal: true,
        taxAmount: true,
        cgstAmount: true,
        sgstAmount: true,
        igstAmount: true,
        customerTradeName: true,
        customer: {
          select: { firstName: true, lastName: true, companyName: true },
        },
        tenant: {
          select: { isGstRegistered: true },
        },
      },
    });

    if (!invoice) {
      throw new Error('Invoice not found or unauthorized for accounting synchronization.');
    }

    const partyName =
      invoice.customerTradeName ||
      invoice.customer?.companyName ||
      [invoice.customer?.firstName, invoice.customer?.lastName].filter(Boolean).join(' ').trim() ||
      'Client';

    const plan = buildInvoiceRevenueJournalPlan({
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      grandTotal: invoice.grandTotal.toString(),
      taxAmount: invoice.taxAmount?.toString() ?? '0',
      cgstAmount: invoice.cgstAmount?.toString() ?? '0',
      sgstAmount: invoice.sgstAmount?.toString() ?? '0',
      igstAmount: invoice.igstAmount?.toString() ?? '0',
      customerTradeName: partyName,
    });

    if (plan.action === 'SKIP') {
      return serializePrisma({
        success: true,
        message: plan.reason,
        voucher: null,
        alreadySynced: false,
        skipped: true,
      });
    }

    // 3. Resolve Accounts Receivable, Photography Revenue, and GST Liability ledgers
    const resolvedEntries: Array<{ accountId: string; type: EntryType; amount: number }> = [];
    for (const leg of plan.legs) {
      const account = await this.getOrCreateTargetAccount(
        tenantId,
        { code: leg.accountCode, preferredNameKeyword: leg.preferredNameKeyword },
        leg.accountType === 'ASSET'
          ? AccountType.ASSET
          : leg.accountType === 'REVENUE'
            ? AccountType.REVENUE
            : AccountType.LIABILITY,
        client
      );
      resolvedEntries.push({
        accountId: account.id,
        type: leg.entryType,
        amount: leg.amount,
      });
    }

    const docLabel = invoice.tenant?.isGstRegistered ? 'Tax Invoice' : 'Bill of Supply';
    const voucher = await AccountingService.createVoucher({
      tenantId,
      userId,
      type: VoucherType.JOURNAL,
      date: invoice.issueDate || new Date(),
      referenceId: plan.referenceId,
      narration: `Sales Accrual for ${docLabel} #${invoice.invoiceNumber} issued to ${partyName}.`,
      entries: resolvedEntries,
      tx: params.tx,
    });

    return serializePrisma({
      success: true,
      message: `Revenue accrual voucher ${voucher.voucherNumber} posted for Invoice #${invoice.invoiceNumber}.`,
      voucher,
      alreadySynced: false,
      skipped: false,
    });
  }

  /**
   * Idempotently reverses an active Invoice REVENUE voucher when an invoice is cancelled/voided directly.
   * Preserves audit trail immutability via offsetting Journal entries.
   */
  static async reverseInvoiceRevenueVoucher(params: ReverseInvoiceRevenueParams) {
    const { tenantId, userId } = await this.resolveSession({
      tenantId: params.tenantId,
      userId: params.userId,
    });

    if (!params.invoiceId) {
      throw new Error('Invoice ID is required to reverse a revenue voucher.');
    }

    const client = params.tx || prisma;
    const referenceId = `INV-${params.invoiceId}`;

    const originalVoucher = await client.financialVoucher.findFirst({
      where: { tenantId, referenceId, deletedAt: null },
      include: { entries: true },
    });

    if (!originalVoucher || !originalVoucher.entries || originalVoucher.entries.length === 0) {
      return serializePrisma({
        success: true,
        skipped: true,
        alreadyReversed: false,
        reversalVoucher: null,
      });
    }

    if (originalVoucher.isVoided) {
      return serializePrisma({
        success: true,
        skipped: false,
        alreadyReversed: true,
        reversalVoucher: null,
      });
    }

    const reversalRef = `REV-${originalVoucher.voucherNumber}`;
    const existingReversal = await client.financialVoucher.findFirst({
      where: { tenantId, referenceId: reversalRef, deletedAt: null },
    });

    if (existingReversal) {
      return serializePrisma({
        success: true,
        skipped: false,
        alreadyReversed: true,
        reversalVoucher: existingReversal,
      });
    }

    const reasonText = (params.reason || 'Invoice cancelled / voided').trim();
    const reversalVoucher = await AccountingService.createVoucher({
      tenantId,
      userId,
      type: VoucherType.JOURNAL,
      date: new Date(),
      referenceId: reversalRef,
      narration: `Reversal of ${originalVoucher.voucherNumber} (${referenceId}). Reason: ${reasonText}`,
      entries: originalVoucher.entries.map((entry) => ({
        accountId: entry.accountId,
        type: entry.type === EntryType.DEBIT ? EntryType.CREDIT : EntryType.DEBIT,
        amount: Number(entry.amount),
      })),
      tx: params.tx,
    });

    await client.financialVoucher.update({
      where: { id: originalVoucher.id },
      data: {
        isVoided: true,
        voidedAt: new Date(),
        voidedById: userId !== 'system' ? userId : null,
        voidReason: reasonText,
        reversalVoucherId: reversalVoucher.id,
      },
    });

    await client.financialVoucher.update({
      where: { id: reversalVoucher.id },
      data: { reversalVoucherId: originalVoucher.id },
    });

    return serializePrisma({
      success: true,
      skipped: false,
      alreadyReversed: false,
      reversalVoucher,
    });
  }
}
