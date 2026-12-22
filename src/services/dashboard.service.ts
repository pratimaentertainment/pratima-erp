import { prisma } from '@/lib/prisma';
import { auth } from '@/auth';
import { getActiveContext } from '@/lib/context';
import { serializePrisma } from '@/lib/serialize';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import {
  AccountType,
  EntryType,
  LeadStatus,
  InquiryStatus,
  QuotationStatus,
  FollowUpStatus,
  PaymentStatus,
  PayoutStatus,
  PayrollStatus,
  PostProductionStatus,
  InvoiceStatus,
  EventBookingStatus,
  DeliverableStatus,
  TaskStatus,
} from '@prisma/client';

export interface OverdueInvoiceItem {
  id: string;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string;
  balanceDue: number;
  grandTotal: number;
  dueDate: Date | string | null;
  daysOverdue: number;
}

export interface FinancialMetrics {
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  pendingReceivables: number;
  hasLedgerRevenue: boolean;
  hasLedgerExpenses: boolean;
  ledgerRevenue: number;
  ledgerExpenses: number;
  collectedPayments: number;
  collectedThisMonth: number;
  totalInvoiced: number;
  paidOutlays: number;
  agedAR: {
    current: number; // 0-30 days
    days31to60: number; // 31-60 days
    over60: number; // 60+ days
  };
  overdueInvoices: OverdueInvoiceItem[];
}

export interface MonthlyRevenueTrend {
  monthKey: string;
  month: string;
  shortMonth: string;
  revenue: number;
  expenses: number;
  profit: number;
}

export interface UpcomingShootItem {
  id: string;
  bookingNumber: string;
  title: string;
  startDate: Date | string;
  endDate: Date | string;
  location: string;
  status: string;
  customerName: string;
  customerPhone: string;
  crewCount: number;
  crewNames: string[];
  isPastStart?: boolean;
}

export interface RiskShootItem {
  id: string;
  bookingNumber: string;
  title: string;
  startDate: Date | string;
  endDate: Date | string;
  location: string;
  customerName: string;
}

export interface RiskTaskItem {
  id: string;
  type: string;
  taskType: string | null;
  status: string;
  dueDate: Date | string | null;
  bookingTitle: string;
  bookingNumber: string;
  assignedToName: string;
}

export interface OperationalRiskMetrics {
  shootsMissingCrewCount: number;
  shootsMissingGearCount: number;
  overdueTasksCount: number;
  openTasksCount: number;
  shootsMissingCrew: RiskShootItem[];
  shootsMissingGear: RiskShootItem[];
  overdueTasks: RiskTaskItem[];
}

export interface StaffShootItem {
  id: string;
  bookingNumber: string;
  title: string;
  startDate: Date | string;
  endDate: Date | string;
  location: string;
  status: string;
  customerName: string;
  customerPhone: string;
  myRole: string;
  payoutStatus?: string;
}

export interface StaffTaskItem {
  id: string;
  type: string;
  taskType: string | null;
  status: string;
  dueDate: Date | string | null;
  bookingTitle: string;
  bookingNumber: string;
  notes: string | null;
}

export interface StaffFollowUpItem {
  id: string;
  leadName: string;
  leadPhone: string;
  eventType: string | null;
  followUpDate: Date | string;
  type: string;
  status: string;
}

export interface StaffDashboardData {
  myShoots: StaffShootItem[];
  myTasks: StaffTaskItem[];
  myFollowUps: StaffFollowUpItem[];
  stats: {
    totalShoots: number;
    pendingTasks: number;
    pendingFollowUps: number;
  };
}

export interface RecentActivityItem {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  notes: string | null;
  createdAt: Date | string;
  performedBy: string;
  performedByEmail: string | null;
}

export interface OwnerDashboardData {
  isExecutive: boolean;
  financials?: FinancialMetrics;
  revenueTrend?: MonthlyRevenueTrend[];
  revenueTrendMode?: 'ledger' | 'operational';
  risks?: OperationalRiskMetrics;
  sales: {
    openInquiries: number;
    totalInquiries: number;
    activeLeads: number;
    totalLeads: number;
    wonLeads: number;
    activeQuotations: number;
    activeQuotationsValue: number;
    acceptedQuotations: number;
    confirmedCustomers: number;
    activeBookings: number;
  };
  operations: {
    upcomingShoots: UpcomingShootItem[];
    totalUpcoming: number;
    activeAndUpcomingCount: number;
  };
  pendingEdits: {
    count: number;
  };
  recentActivity: RecentActivityItem[];
  staffData?: StaffDashboardData;
}

export interface SessionContext {
  tenantId: string;
  userId: string;
  branchId: string | null;
  isSuperAdmin: boolean;
  isExecutive: boolean;
  userName?: string;
  role?: string;
  roles?: string[];
}

export class DashboardService {
  private static normalizeRoleToken(role: string | null | undefined): string {
    return (role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  }

  /**
   * Resolves active user session, tenant context, and evaluates role-based executive permissions.
   */
  static async validateSession(): Promise<SessionContext> {
    const session = await auth();
    const user = session?.user as any;
    if (!user) {
      redirect('/login');
    }

    const rawSystemRole = (user?.role || '').trim().toUpperCase();
    const normalizedSystemRole = this.normalizeRoleToken(user?.role);
    const isSuperAdmin = normalizedSystemRole === 'SUPER_ADMIN';
    if (!user?.tenantId && !isSuperAdmin) {
      redirect('/setup');
    }

    let branchId: string | null = null;
    try {
      const [context, cookieStore] = await Promise.all([
        getActiveContext(),
        cookies().catch(() => null),
      ]);
      const explicitBranchCookie = cookieStore?.get('pratima_active_branch_id')?.value || null;

      if (context?.isAllBranches || context?.activeBranch?.id === 'ALL') {
        branchId = null;
      } else if (context && !context.isOwnerOrAdmin) {
        // Non-owner staff explicitly scoped to their assigned single branch
        branchId = context.branchId || null;
      } else if (context?.isOwnerOrAdmin && explicitBranchCookie && explicitBranchCookie !== 'ALL') {
        // Studio owner explicitly chose a single branch filter via the branch switcher
        branchId = context.branchId || null;
      } else {
        // Default Studio Owner view: tenant-wide visibility so webhook/branchless items never vanish
        branchId = null;
      }
    } catch {
      branchId = null;
    }

    const userId = (user.id as string) || '';

    // Query tenant roles assigned to user to properly identify owners, admins, accountants & finance managers
    let assignedRoleNames: string[] = [];
    if (userId) {
      try {
        const userRoles = await prisma.userRole.findMany({
          where: { userId },
          include: { role: true },
        });
        assignedRoleNames = userRoles.flatMap((ur) => {
          const trimmed = (ur.role.name || '').trim().toUpperCase();
          const normalized = this.normalizeRoleToken(ur.role.name);
          return trimmed && normalized !== trimmed ? [trimmed, normalized] : [normalized || trimmed];
        });
      } catch (err) {
        console.error('[DashboardService] Error fetching user roles:', err);
      }
    }

    const allRoles = [rawSystemRole, normalizedSystemRole, ...assignedRoleNames].filter(Boolean);
    const executiveRoleSet = new Set([
      'SUPER_ADMIN',
      'TENANT_OWNER',
      'STUDIO_OWNER',
      'STUDIO OWNER',
      'OWNER',
      'ADMIN',
      'TENANT_ADMIN',
      'TENANT ADMIN',
      'ACCOUNTANT',
      'FINANCE',
      'FINANCE_MANAGER',
    ]);

    const isExecutive =
      isSuperAdmin ||
      allRoles.some(
        (r) => executiveRoleSet.has(r) || executiveRoleSet.has(this.normalizeRoleToken(r))
      );

    return {
      tenantId: (user.tenantId as string) || '',
      userId,
      branchId,
      isSuperAdmin,
      isExecutive,
      userName: user.name as string,
      role: normalizedSystemRole || rawSystemRole,
      roles: assignedRoleNames,
    };
  }

  /**
   * Generates Role-Gated 360-Degree Master Command Center Metrics.
   * Executive roles receive complete double-entry financials, aged AR, and operational risk telemetry.
   * Staff roles receive only personal operations (assigned shoots, post-production queue, and follow-ups).
   */
  static async getOwnerDashboardMetrics(context?: Partial<SessionContext>): Promise<OwnerDashboardData> {
    // Strictly resolve session to eliminate cross-tenant override vulnerabilities
    const session = await this.validateSession();
    const tenantId = context?.tenantId && session.isSuperAdmin ? context.tenantId : session.tenantId;
    const branchId = context?.branchId !== undefined ? context.branchId : session.branchId;
    const userId = session.userId;
    const isExecutive = session.isExecutive;

    // Zero-state fallback if no tenant exists (e.g. unassigned SUPER_ADMIN)
    if (!tenantId) {
      return {
        isExecutive: false,
        sales: {
          openInquiries: 0,
          totalInquiries: 0,
          activeLeads: 0,
          totalLeads: 0,
          wonLeads: 0,
          activeQuotations: 0,
          activeQuotationsValue: 0,
          acceptedQuotations: 0,
          confirmedCustomers: 0,
          activeBookings: 0,
        },
        operations: { upcomingShoots: [], totalUpcoming: 0, activeAndUpcomingCount: 0 },
        pendingEdits: { count: 0 },
        recentActivity: [],
      };
    }

    const branchScope = branchId ? { branchId } : {};
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const thirtyDaysLater = new Date(todayStart.getTime() + 30 * 24 * 60 * 60 * 1000);
    thirtyDaysLater.setHours(23, 59, 59, 999);
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);

    // -------------------------------------------------------------------------
    // 1. BASE OPERATIONAL & PIPELINE METRICS (Shared)
    // -------------------------------------------------------------------------
    const [
      openInquiriesCount,
      totalInquiriesCount,
      activeLeadsCount,
      totalLeadsCount,
      wonLeadsCount,
      activeQuotationsAgg,
      acceptedQuotationsCount,
      confirmedCustomersCount,
      activeBookingsCount,
      futureBookings,
      inProgressPastBookings,
      totalUpcomingCount,
      activeAndUpcomingCount,
      pendingEditsCount,
      // Staff personal workspace queries
      myAssignedShoots,
      myAssignedTasks,
      myAssignedFollowUps,
      myShootsCount,
      myTasksCount,
      myFollowUpsCount,
    ] = await Promise.all([
      // Open Inquiries (unconverted, non-rejected)
      prisma.inquiry.count({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: {
            in: [InquiryStatus.NEW, InquiryStatus.CONTACTED, InquiryStatus.QUALIFIED],
          },
        },
      }),

      // Total Inquiries
      prisma.inquiry.count({
        where: { tenantId, ...branchScope, deletedAt: null },
      }),

      // Active Leads (all non-terminal pipeline stages)
      prisma.lead.count({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: {
            in: [
              LeadStatus.NEW,
              LeadStatus.QUALIFIED,
              LeadStatus.QUOTATION_SENT,
              LeadStatus.NEGOTIATION,
            ],
          },
        },
      }),

      // Total Leads
      prisma.lead.count({
        where: { tenantId, ...branchScope, deletedAt: null },
      }),

      // Won Leads
      prisma.lead.count({
        where: { tenantId, ...branchScope, deletedAt: null, status: LeadStatus.WON },
      }),

      // Active Quotations (DRAFT + SENT)
      prisma.quotation.aggregate({
        where: {
          status: { in: [QuotationStatus.DRAFT, QuotationStatus.SENT] },
          lead: { tenantId, ...branchScope, deletedAt: null },
        },
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),

      // Accepted Quotations
      prisma.quotation.count({
        where: {
          status: QuotationStatus.ACCEPTED,
          lead: { tenantId, ...branchScope, deletedAt: null },
        },
      }),

      // Confirmed Customers (strictly excluding hidden isConfirmed: false inquiry stubs)
      prisma.customer.count({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          isConfirmed: true,
        },
      }),

      // Active Non-Cancelled Bookings
      prisma.eventBooking.count({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { not: EventBookingStatus.CANCELLED },
        },
      }),

      // Next 6 Future Event Bookings (no 14-day cutoff so weddings months away appear immediately)
      prisma.eventBooking.findMany({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
          deliverableStatus: { not: DeliverableStatus.DELIVERED },
          startDate: { gte: todayStart },
        },
        include: {
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
            },
          },
          assignments: {
            include: {
              user: { select: { id: true, name: true } },
              freelancer: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { startDate: 'asc' },
        take: 6,
      }),

      // Active In-Progress Bookings whose startDate already passed but aren't completed/delivered
      prisma.eventBooking.findMany({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
          deliverableStatus: { not: DeliverableStatus.DELIVERED },
          startDate: { lt: todayStart },
        },
        include: {
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
            },
          },
          assignments: {
            include: {
              user: { select: { id: true, name: true } },
              freelancer: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { startDate: 'desc' },
        take: 6,
      }),

      // Total future upcoming shoots (all non-cancelled future shoots)
      prisma.eventBooking.count({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
          startDate: { gte: todayStart },
        },
      }),

      // Total active & upcoming uncompleted shoots
      prisma.eventBooking.count({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
          deliverableStatus: { not: DeliverableStatus.DELIVERED },
        },
      }),

      // Pending Post-Production Jobs (status != DELIVERED)
      prisma.postProductionJob.count({
        where: {
          tenantId,
          deletedAt: null,
          status: { not: PostProductionStatus.DELIVERED },
          ...(branchId ? { eventBooking: { branchId } } : {}),
        },
      }),

      // Staff Workspace: My Assigned Shoots
      userId
        ? prisma.eventBooking.findMany({
            where: {
              tenantId,
              deletedAt: null,
              status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
              startDate: { gte: todayStart },
              assignments: { some: { userId } },
            },
            select: {
              id: true,
              bookingNumber: true,
              title: true,
              startDate: true,
              endDate: true,
              location: true,
              status: true,
              customer: {
                select: {
                  firstName: true,
                  lastName: true,
                  phone: true,
                },
              },
              assignments: {
                where: { userId },
                select: { role: true, payoutStatus: true },
              },
            },
            take: 6,
            orderBy: { startDate: 'asc' },
          })
        : Promise.resolve([]),

      // Staff Workspace: My Workflow Tasks
      userId
        ? prisma.workflowTask.findMany({
            where: {
              tenantId,
              deletedAt: null,
              assignedTo: userId,
              status: { notIn: [TaskStatus.COMPLETED, TaskStatus.APPROVED, TaskStatus.CANCELLED] },
            },
            include: {
              eventBooking: {
                select: { id: true, title: true, bookingNumber: true },
              },
            },
            take: 6,
            orderBy: { dueDate: 'asc' },
          })
        : Promise.resolve([]),

      // Staff Workspace: My Follow-Up Calls (includes RESCHEDULED, excludes closed WON/LOST leads)
      userId
        ? prisma.followUp.findMany({
            where: {
              tenantId,
              ...branchScope,
              deletedAt: null,
              assignedToId: userId,
              status: { in: [FollowUpStatus.PENDING, FollowUpStatus.RESCHEDULED] },
              lead: {
                status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
                deletedAt: null,
              },
            },
            include: {
              lead: {
                select: {
                  id: true,
                  leadCode: true,
                  customer: {
                    select: {
                      firstName: true,
                      lastName: true,
                      phone: true,
                    },
                  },
                },
              },
            },
            take: 6,
            orderBy: { followUpDate: 'asc' },
          })
        : Promise.resolve([]),

      // Counts for Staff Workspace stats
      userId
        ? prisma.eventBooking.count({
            where: {
              tenantId,
              deletedAt: null,
              status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
              startDate: { gte: todayStart },
              assignments: { some: { userId } },
            },
          })
        : Promise.resolve(0),

      userId
        ? prisma.workflowTask.count({
            where: {
              tenantId,
              deletedAt: null,
              assignedTo: userId,
              status: { notIn: [TaskStatus.COMPLETED, TaskStatus.APPROVED, TaskStatus.CANCELLED] },
            },
          })
        : Promise.resolve(0),

      userId
        ? prisma.followUp.count({
            where: {
              tenantId,
              ...branchScope,
              deletedAt: null,
              assignedToId: userId,
              status: { in: [FollowUpStatus.PENDING, FollowUpStatus.RESCHEDULED] },
              lead: {
                status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
                deletedAt: null,
              },
            },
          })
        : Promise.resolve(0),
    ]);

    const combinedActiveShoots = [...futureBookings, ...inProgressPastBookings].slice(0, 6);

    // Format upcoming & active shoots
    const upcomingShoots: UpcomingShootItem[] = combinedActiveShoots.map((b) => {
      const customerFullName = b.customer
        ? `${b.customer.firstName || ''} ${b.customer.lastName || ''}`.trim() || 'Client'
        : 'Walk-in Client';
      const crewNames = b.assignments
        .map((a) => a.user?.name || a.freelancer?.name)
        .filter(Boolean) as string[];

      return {
        id: b.id,
        bookingNumber: b.bookingNumber,
        title: b.title || 'Wedding & Reception Shoot',
        startDate: b.startDate,
        endDate: b.endDate,
        location: b.location || 'Studio / Designated Venue',
        status: b.status,
        customerName: customerFullName,
        customerPhone: b.customer?.phone || 'N/A',
        crewCount: b.assignments.length,
        crewNames,
        isPastStart: new Date(b.startDate) < todayStart,
      };
    });

    const salesMetrics = {
      openInquiries: openInquiriesCount,
      totalInquiries: totalInquiriesCount,
      activeLeads: activeLeadsCount,
      totalLeads: totalLeadsCount,
      wonLeads: wonLeadsCount,
      activeQuotations: activeQuotationsAgg._count._all || 0,
      activeQuotationsValue: Number(activeQuotationsAgg._sum.totalAmount || 0),
      acceptedQuotations: acceptedQuotationsCount,
      confirmedCustomers: confirmedCustomersCount,
      activeBookings: activeBookingsCount,
    };

    // Format staff personal workspace items
    const staffData: StaffDashboardData = {
      myShoots: (myAssignedShoots as any[]).map((b) => ({
        id: b.id,
        bookingNumber: b.bookingNumber,
        title: b.title || 'Assigned Shoot',
        startDate: b.startDate,
        endDate: b.endDate,
        location: b.location || 'Studio / Venue',
        status: b.status,
        customerName: b.customer
          ? `${b.customer.firstName || ''} ${b.customer.lastName || ''}`.trim() || 'Client'
          : 'Client',
        customerPhone: b.customer?.phone || 'N/A',
        myRole: b.assignments?.[0]?.role || 'Crew Member',
        payoutStatus: b.assignments?.[0]?.payoutStatus || 'PENDING',
      })),
      myTasks: (myAssignedTasks as any[]).map((t) => ({
        id: t.id,
        type: t.type,
        taskType: t.taskType,
        status: t.status,
        dueDate: t.dueDate,
        bookingTitle: t.eventBooking?.title || 'Production Event',
        bookingNumber: t.eventBooking?.bookingNumber || 'BK',
        notes: t.notes,
      })),
      myFollowUps: (myAssignedFollowUps as any[]).map((f) => {
        const cust = f.lead?.customer;
        const name = cust
          ? `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || 'Inquiry Contact'
          : 'Inquiry Contact';
        return {
          id: f.id,
          leadName: name,
          leadPhone: cust?.phone || 'N/A',
          eventType: f.lead?.leadCode ? `Lead #${f.lead.leadCode}` : null,
          followUpDate: f.followUpDate,
          type: f.type,
          status: f.status,
        };
      }),
      stats: {
        totalShoots: myShootsCount,
        pendingTasks: myTasksCount,
        pendingFollowUps: myFollowUpsCount,
      },
    };

    // -------------------------------------------------------------------------
    // 2. RESTRICTED STAFF VIEW: ZERO FINANCIAL LEAKAGE
    // -------------------------------------------------------------------------
    if (!isExecutive) {
      return serializePrisma({
        isExecutive: false,
        sales: salesMetrics,
        operations: {
          upcomingShoots,
          totalUpcoming: totalUpcomingCount,
          activeAndUpcomingCount,
        },
        pendingEdits: {
          count: pendingEditsCount,
        },
        recentActivity: [],
        staffData,
      });
    }

    // -------------------------------------------------------------------------
    // 3. EXECUTIVE 360-DEGREE VIEW: LEDGER + OPERATIONAL FINANCIALS & RISK RADAR
    // -------------------------------------------------------------------------
    const [
      // Double-entry Revenue Aggregates (isVoided: false, deletedAt: null)
      revCreditsAgg,
      revDebitsAgg,

      // Double-entry Expense Aggregates
      expDebitsAgg,
      expCreditsAgg,

      // Operational Payments & Invoices (for immediate cash visibility without double-counting)
      successfulPayments,
      totalInvoicedAgg,

      // Operational Paid Outlays (Crew Payouts + Payroll)
      paidStaffAssignments,
      paidEventAssignments,
      paidPayrolls,

      // Standardized Accounts Receivable Account Code '1100'
      arAccount,

      // Open Invoices for Reconciled Balance Due & Aging Breakdown
      openInvoices,

      // 6-Month Trend Voucher Entries
      trendVoucherEntries,

      // Operational Risk: Shoots in next 30 days missing crew (assignments: none)
      shootsMissingCrew,
      shootsMissingCrewCount,

      // Operational Risk: Shoots in next 30 days missing gear (allocations: none)
      shootsMissingGear,
      shootsMissingGearCount,

      // Operational Risk: Overdue & total open post-production workflow tasks
      overdueTasks,
      overdueTasksCount,
      openTasksCount,

      // 6 Most Recent Audit Timeline Actions
      recentTimeline,
    ] = await Promise.all([
      // REVENUE: Normal balance is Credit (Credits - Debits)
      prisma.voucherEntry.aggregate({
        where: {
          voucher: { tenantId, isVoided: false, deletedAt: null },
          account: { tenantId, deletedAt: null, type: AccountType.REVENUE },
          type: EntryType.CREDIT,
        },
        _sum: { amount: true },
      }),
      prisma.voucherEntry.aggregate({
        where: {
          voucher: { tenantId, isVoided: false, deletedAt: null },
          account: { tenantId, deletedAt: null, type: AccountType.REVENUE },
          type: EntryType.DEBIT,
        },
        _sum: { amount: true },
      }),

      // EXPENSE: Normal balance is Debit (Debits - Credits)
      prisma.voucherEntry.aggregate({
        where: {
          voucher: { tenantId, isVoided: false, deletedAt: null },
          account: { tenantId, deletedAt: null, type: AccountType.EXPENSE },
          type: EntryType.DEBIT,
        },
        _sum: { amount: true },
      }),
      prisma.voucherEntry.aggregate({
        where: {
          voucher: { tenantId, isVoided: false, deletedAt: null },
          account: { tenantId, deletedAt: null, type: AccountType.EXPENSE },
          type: EntryType.CREDIT,
        },
        _sum: { amount: true },
      }),

      // Successful Customer Payments
      prisma.payment.findMany({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: PaymentStatus.SUCCESS,
          invoice: { deletedAt: null, status: { not: InvoiceStatus.CANCELLED } },
        },
        select: {
          amount: true,
          paymentDate: true,
        },
      }),

      // Total Issued/Active Invoiced Value
      prisma.invoice.aggregate({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [InvoiceStatus.CANCELLED, InvoiceStatus.DRAFT] },
        },
        _sum: { grandTotal: true },
      }),

      // Paid Sub-Event Staff Assignments
      prisma.staffAssignment.findMany({
        where: {
          tenantId,
          deletedAt: null,
          payoutStatus: PayoutStatus.PAID,
          ...(branchId ? { subEvent: { eventBooking: { branchId } } } : {}),
        },
        select: {
          payoutAmount: true,
          netPayableAmount: true,
          disbursedAt: true,
          updatedAt: true,
        },
      }),

      // Paid Event-Level Assignments
      prisma.eventAssignment.findMany({
        where: {
          payoutStatus: PayoutStatus.PAID,
          eventBooking: {
            tenantId,
            ...branchScope,
            deletedAt: null,
          },
        },
        select: {
          agreedPayment: true,
          netPayableAmount: true,
          disbursedAt: true,
          updatedAt: true,
        },
      }),

      // Paid HR Payroll Records
      prisma.payroll.findMany({
        where: {
          tenantId,
          status: PayrollStatus.PAID,
        },
        select: {
          netPay: true,
          paidAt: true,
          updatedAt: true,
        },
      }),

      // Accounts Receivable Account: Code '1100'
      prisma.account.findFirst({
        where: {
          tenantId,
          deletedAt: null,
          code: '1100',
        },
        select: { id: true },
      }),

      // Open Invoices with outstanding balance
      prisma.invoice.findMany({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [InvoiceStatus.PAID, InvoiceStatus.CANCELLED] },
          balanceDue: { gt: 0 },
        },
        select: {
          id: true,
          invoiceNumber: true,
          grandTotal: true,
          paidAmount: true,
          balanceDue: true,
          dueDate: true,
          issueDate: true,
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
            },
          },
        },
        orderBy: { dueDate: 'asc' },
      }),

      // 6-Month Voucher Entries for Trend Calculation
      prisma.voucherEntry.findMany({
        where: {
          voucher: {
            tenantId,
            isVoided: false,
            deletedAt: null,
            date: { gte: sixMonthsAgo },
          },
          account: {
            tenantId,
            deletedAt: null,
            type: { in: [AccountType.REVENUE, AccountType.EXPENSE] },
          },
        },
        select: {
          type: true,
          amount: true,
          account: {
            select: { type: true },
          },
          voucher: {
            select: { date: true },
          },
        },
      }),

      // Shoots Missing Crew (next 30 days)
      prisma.eventBooking.findMany({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
          startDate: { gte: todayStart, lte: thirtyDaysLater },
          assignments: { none: {} },
        },
        select: {
          id: true,
          bookingNumber: true,
          title: true,
          startDate: true,
          endDate: true,
          location: true,
          customer: { select: { firstName: true, lastName: true } },
        },
        take: 5,
        orderBy: { startDate: 'asc' },
      }),
      prisma.eventBooking.count({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
          startDate: { gte: todayStart, lte: thirtyDaysLater },
          assignments: { none: {} },
        },
      }),

      // Shoots Missing Gear (next 30 days)
      prisma.eventBooking.findMany({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
          startDate: { gte: todayStart, lte: thirtyDaysLater },
          shootGearAllocations: { none: {} },
        },
        select: {
          id: true,
          bookingNumber: true,
          title: true,
          startDate: true,
          endDate: true,
          location: true,
          customer: { select: { firstName: true, lastName: true } },
        },
        take: 5,
        orderBy: { startDate: 'asc' },
      }),
      prisma.eventBooking.count({
        where: {
          tenantId,
          ...branchScope,
          deletedAt: null,
          status: { notIn: [EventBookingStatus.CANCELLED, EventBookingStatus.COMPLETED] },
          startDate: { gte: todayStart, lte: thirtyDaysLater },
          shootGearAllocations: { none: {} },
        },
      }),

      // Overdue Post-Production Workflow Tasks
      prisma.workflowTask.findMany({
        where: {
          tenantId,
          deletedAt: null,
          status: { notIn: [TaskStatus.COMPLETED, TaskStatus.APPROVED, TaskStatus.CANCELLED] },
          dueDate: { lt: now },
          ...(branchId ? { eventBooking: { branchId } } : {}),
        },
        include: {
          eventBooking: { select: { id: true, title: true, bookingNumber: true } },
          user: { select: { id: true, name: true } },
        },
        take: 5,
        orderBy: { dueDate: 'asc' },
      }),
      prisma.workflowTask.count({
        where: {
          tenantId,
          deletedAt: null,
          status: { notIn: [TaskStatus.COMPLETED, TaskStatus.APPROVED, TaskStatus.CANCELLED] },
          dueDate: { lt: now },
          ...(branchId ? { eventBooking: { branchId } } : {}),
        },
      }),

      // Total Open Post-Production Tasks (including tasks with no deadline)
      prisma.workflowTask.count({
        where: {
          tenantId,
          deletedAt: null,
          status: { notIn: [TaskStatus.COMPLETED, TaskStatus.APPROVED, TaskStatus.CANCELLED] },
          ...(branchId ? { eventBooking: { branchId } } : {}),
        },
      }),

      // 6 Most Recent Activity Records
      prisma.activityTimeline.findMany({
        where: { tenantId },
        include: {
          createdBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 6,
      }),
    ]);

    // ----------------------------------------------------
    // COMPUTE LEDGER & OPERATIONAL REVENUE / EXPENSES (NO DOUBLE-COUNTING)
    // ----------------------------------------------------
    const revCreditSum = Number(revCreditsAgg._sum.amount || 0);
    const revDebitSum = Number(revDebitsAgg._sum.amount || 0);
    const ledgerRevenue = Math.max(0, revCreditSum - revDebitSum);

    const expDebitSum = Number(expDebitsAgg._sum.amount || 0);
    const expCreditSum = Number(expCreditsAgg._sum.amount || 0);
    const ledgerExpenses = Math.max(0, expDebitSum - expCreditSum);

    let collectedPayments = 0;
    let collectedThisMonth = 0;
    for (const pmt of successfulPayments) {
      const amt = Number(pmt.amount || 0);
      if (!Number.isFinite(amt)) continue;
      collectedPayments += amt;
      if (pmt.paymentDate && new Date(pmt.paymentDate) >= monthStart) {
        collectedThisMonth += amt;
      }
    }

    const totalInvoiced = Number(totalInvoicedAgg._sum.grandTotal || 0);

    const paidOutlayItems: Array<{ amount: number; date: Date }> = [];
    for (const a of paidStaffAssignments) {
      const amt = Number(a.payoutAmount ?? a.netPayableAmount ?? 0);
      if (Number.isFinite(amt) && amt > 0) {
        paidOutlayItems.push({ amount: amt, date: new Date(a.disbursedAt || a.updatedAt) });
      }
    }
    for (const a of paidEventAssignments) {
      const amt = Number(a.agreedPayment ?? a.netPayableAmount ?? 0);
      if (Number.isFinite(amt) && amt > 0) {
        paidOutlayItems.push({ amount: amt, date: new Date(a.disbursedAt || a.updatedAt) });
      }
    }
    for (const pr of paidPayrolls) {
      const amt = Number(pr.netPay || 0);
      if (Number.isFinite(amt) && amt > 0) {
        paidOutlayItems.push({ amount: amt, date: new Date(pr.paidAt || pr.updatedAt) });
      }
    }
    const paidOutlays = paidOutlayItems.reduce((sum, item) => sum + item.amount, 0);

    const hasLedgerRevenue = ledgerRevenue > 0;
    const hasLedgerExpenses = ledgerExpenses > 0;

    // Never sum ledger + operational together; display formal ledger if present, else cash collected / paid outlays
    const totalRevenue = hasLedgerRevenue ? ledgerRevenue : collectedPayments;
    const totalExpenses = hasLedgerExpenses ? ledgerExpenses : paidOutlays;
    const netProfit = totalRevenue - totalExpenses;

    // ----------------------------------------------------
    // COMPUTE ACCOUNTS RECEIVABLE (LEDGER 1100 + OPEN INVOICES)
    // ----------------------------------------------------
    let arVoucherBalance = 0;
    if (arAccount) {
      const [arDebits, arCredits] = await Promise.all([
        prisma.voucherEntry.aggregate({
          where: {
            accountId: arAccount.id,
            voucher: { tenantId, isVoided: false, deletedAt: null },
            type: EntryType.DEBIT,
          },
          _sum: { amount: true },
        }),
        prisma.voucherEntry.aggregate({
          where: {
            accountId: arAccount.id,
            voucher: { tenantId, isVoided: false, deletedAt: null },
            type: EntryType.CREDIT,
          },
          _sum: { amount: true },
        }),
      ]);
      arVoucherBalance = Number(arDebits._sum.amount || 0) - Number(arCredits._sum.amount || 0);
    }

    // ----------------------------------------------------
    // COMPUTE AGED AR (0-30, 31-60, 60+ DAYS) & OVERDUE INVOICES
    // ----------------------------------------------------
    let agedCurrent = 0;
    let aged31to60 = 0;
    let agedOver60 = 0;
    let invoiceBalanceDueSum = 0;
    const overdueInvoicesList: OverdueInvoiceItem[] = [];

    for (const inv of openInvoices) {
      const balance = Number(inv.balanceDue || 0);
      invoiceBalanceDueSum += balance;

      const due = inv.dueDate ? new Date(inv.dueDate) : new Date(inv.issueDate);
      const diffMs = now.getTime() - due.getTime();
      const daysOverdue = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));

      if (daysOverdue <= 30) {
        agedCurrent += balance;
      } else if (daysOverdue <= 60) {
        aged31to60 += balance;
      } else {
        agedOver60 += balance;
      }

      if (diffMs > 0) {
        const custName = inv.customer
          ? `${inv.customer.firstName || ''} ${inv.customer.lastName || ''}`.trim() || 'Client'
          : 'Client';
        overdueInvoicesList.push({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          customerName: custName,
          customerPhone: inv.customer?.phone || 'N/A',
          balanceDue: balance,
          grandTotal: Number(inv.grandTotal || 0),
          dueDate: inv.dueDate,
          daysOverdue,
        });
      }
    }

    // Pending Receivables reconciled
    const pendingReceivables = Math.max(
      arVoucherBalance > 0 ? arVoucherBalance : 0,
      invoiceBalanceDueSum
    );

    // Sort overdue invoices by days overdue descending and take top 5
    overdueInvoicesList.sort((a, b) => b.daysOverdue - a.daysOverdue);
    const top5OverdueInvoices = overdueInvoicesList.slice(0, 5);

    // ----------------------------------------------------
    // COMPUTE 6-MONTH REVENUE TREND
    // ----------------------------------------------------
    const monthBuckets: Record<
      string,
      { month: string; shortMonth: string; revenue: number; expenses: number }
    > = {};

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    const shortMonthNames = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets[key] = {
        month: `${monthNames[d.getMonth()]} ${d.getFullYear()}`,
        shortMonth: shortMonthNames[d.getMonth()],
        revenue: 0,
        expenses: 0,
      };
    }

    const hasTrendLedgerRevenue = trendVoucherEntries.some(
      (e) => e.account.type === AccountType.REVENUE && Number(e.amount || 0) !== 0
    );
    const hasTrendLedgerExpenses = trendVoucherEntries.some(
      (e) => e.account.type === AccountType.EXPENSE && Number(e.amount || 0) !== 0
    );

    for (const entry of trendVoucherEntries) {
      if (!entry.voucher?.date) continue;
      const d = new Date(entry.voucher.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthBuckets[key]) {
        const amt = Number(entry.amount || 0);
        if (!Number.isFinite(amt)) continue;
        if (hasTrendLedgerRevenue && entry.account.type === AccountType.REVENUE) {
          if (entry.type === EntryType.CREDIT) {
            monthBuckets[key].revenue += amt;
          } else {
            monthBuckets[key].revenue -= amt;
          }
        } else if (hasTrendLedgerExpenses && entry.account.type === AccountType.EXPENSE) {
          if (entry.type === EntryType.DEBIT) {
            monthBuckets[key].expenses += amt;
          } else {
            monthBuckets[key].expenses -= amt;
          }
        }
      }
    }

    // Operational fallback per series when formal ledger vouchers do not exist in the 6-month window
    if (!hasTrendLedgerRevenue) {
      for (const pmt of successfulPayments) {
        if (!pmt.paymentDate) continue;
        const d = new Date(pmt.paymentDate);
        if (d < sixMonthsAgo) continue;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const amt = Number(pmt.amount || 0);
        if (monthBuckets[key] && Number.isFinite(amt)) {
          monthBuckets[key].revenue += amt;
        }
      }
    }

    if (!hasTrendLedgerExpenses) {
      for (const item of paidOutlayItems) {
        if (item.date < sixMonthsAgo) continue;
        const key = `${item.date.getFullYear()}-${String(item.date.getMonth() + 1).padStart(2, '0')}`;
        if (monthBuckets[key] && Number.isFinite(item.amount)) {
          monthBuckets[key].expenses += item.amount;
        }
      }
    }

    const revenueTrendMode: 'ledger' | 'operational' =
      hasTrendLedgerRevenue || hasTrendLedgerExpenses ? 'ledger' : 'operational';

    const revenueTrend: MonthlyRevenueTrend[] = Object.entries(monthBuckets).map(
      ([monthKey, val]) => {
        const rev = Math.max(0, Number.isFinite(val.revenue) ? val.revenue : 0);
        const exp = Math.max(0, Number.isFinite(val.expenses) ? val.expenses : 0);
        return {
          monthKey,
          month: val.month,
          shortMonth: val.shortMonth,
          revenue: rev,
          expenses: exp,
          profit: rev - exp,
        };
      }
    );

    // ----------------------------------------------------
    // FORMAT RISKS & RECENT ACTIVITIES
    // ----------------------------------------------------
    const formattedRisks: OperationalRiskMetrics = {
      shootsMissingCrewCount,
      shootsMissingGearCount,
      overdueTasksCount,
      openTasksCount,
      shootsMissingCrew: shootsMissingCrew.map((s) => ({
        id: s.id,
        bookingNumber: s.bookingNumber,
        title: s.title || 'Studio Production',
        startDate: s.startDate,
        endDate: s.endDate,
        location: s.location || 'Studio / Venue',
        customerName: s.customer
          ? `${s.customer.firstName || ''} ${s.customer.lastName || ''}`.trim() || 'Client'
          : 'Client',
      })),
      shootsMissingGear: shootsMissingGear.map((s) => ({
        id: s.id,
        bookingNumber: s.bookingNumber,
        title: s.title || 'Studio Production',
        startDate: s.startDate,
        endDate: s.endDate,
        location: s.location || 'Studio / Venue',
        customerName: s.customer
          ? `${s.customer.firstName || ''} ${s.customer.lastName || ''}`.trim() || 'Client'
          : 'Client',
      })),
      overdueTasks: overdueTasks.map((t) => ({
        id: t.id,
        type: t.type,
        taskType: t.taskType,
        status: t.status,
        dueDate: t.dueDate,
        bookingTitle: t.eventBooking?.title || 'Event Deliverables',
        bookingNumber: t.eventBooking?.bookingNumber || 'BK',
        assignedToName: t.user?.name || 'Unassigned',
      })),
    };

    const recentActivity: RecentActivityItem[] = recentTimeline.map((item) => ({
      id: item.id,
      entityType: item.entityType,
      entityId: item.entityId,
      action: item.action,
      notes: item.notes,
      createdAt: item.createdAt,
      performedBy: item.createdBy?.name || item.createdBy?.email || 'Studio Staff',
      performedByEmail: item.createdBy?.email || null,
    }));

    return serializePrisma({
      isExecutive: true,
      financials: {
        totalRevenue,
        totalExpenses,
        netProfit,
        pendingReceivables,
        hasLedgerRevenue,
        hasLedgerExpenses,
        ledgerRevenue,
        ledgerExpenses,
        collectedPayments,
        collectedThisMonth,
        totalInvoiced,
        paidOutlays,
        agedAR: {
          current: agedCurrent,
          days31to60: aged31to60,
          over60: agedOver60,
        },
        overdueInvoices: top5OverdueInvoices,
      },
      revenueTrend,
      revenueTrendMode,
      risks: formattedRisks,
      sales: salesMetrics,
      operations: {
        upcomingShoots,
        totalUpcoming: totalUpcomingCount,
        activeAndUpcomingCount,
      },
      pendingEdits: {
        count: pendingEditsCount,
      },
      recentActivity,
      staffData,
    });
  }

  /**
   * Follow-Up Metrics query for conversion pipeline tracking.
   */
  static async getMetrics(ctx?: { tenantId?: string; branchId?: string | null }) {
    let tenantId = ctx?.tenantId;
    let branchId = ctx?.branchId;

    if (!tenantId) {
      const sessionData = await this.validateSession();
      tenantId = sessionData.tenantId;
      branchId = sessionData.branchId;
    }

    if (!tenantId) {
      return {
        todaysFollowUps: 0,
        overdueFollowUps: 0,
        rescheduledFollowUps: 0,
        upcomingFollowUps: 0,
        completedToday: 0,
        missedFollowUps: 0,
        hiddenClosedCount: 0,
      };
    }

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);
    sevenDaysFromNow.setHours(23, 59, 59, 999);

    const baseWhere: any = {
      tenantId,
      ...(branchId ? { branchId } : {}),
      deletedAt: null,
    };

    // Match /operations/follow-ups default: active queues exclude WON / LOST closed leads
    const activeLeadWhere = {
      lead: {
        status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
        deletedAt: null,
      },
    };

    const closedLeadWhere = {
      lead: {
        status: { in: [LeadStatus.WON, LeadStatus.LOST] },
        deletedAt: null,
      },
    };

    const activeStatuses = [FollowUpStatus.PENDING, FollowUpStatus.RESCHEDULED];

    const [
      todaysFollowUps,
      overdueFollowUps,
      rescheduledFollowUps,
      upcomingFollowUps,
      completedToday,
      missedFollowUps,
      hiddenClosedCount,
    ] = await Promise.all([
      prisma.followUp.count({
        where: {
          ...baseWhere,
          ...activeLeadWhere,
          followUpDate: { gte: todayStart, lte: todayEnd },
          status: { in: activeStatuses },
        },
      }),
      prisma.followUp.count({
        where: {
          ...baseWhere,
          ...activeLeadWhere,
          followUpDate: { lt: todayStart },
          status: { in: activeStatuses },
        },
      }),
      prisma.followUp.count({
        where: {
          ...baseWhere,
          ...activeLeadWhere,
          status: FollowUpStatus.RESCHEDULED,
        },
      }),
      prisma.followUp.count({
        where: {
          ...baseWhere,
          ...activeLeadWhere,
          followUpDate: { gt: todayEnd, lte: sevenDaysFromNow },
          status: { in: activeStatuses },
        },
      }),
      prisma.followUp.count({
        where: {
          ...baseWhere,
          status: FollowUpStatus.COMPLETED,
          OR: [
            { completedAt: { gte: todayStart, lte: todayEnd } },
            { completedAt: null, updatedAt: { gte: todayStart, lte: todayEnd } },
          ],
        },
      }),
      prisma.followUp.count({
        where: {
          ...baseWhere,
          ...activeLeadWhere,
          followUpDate: { lt: todayStart },
          status: { in: activeStatuses },
          priority: 'HIGH',
        },
      }),
      prisma.followUp.count({
        where: {
          ...baseWhere,
          ...closedLeadWhere,
          status: { in: activeStatuses },
        },
      }),
    ]);

    return {
      todaysFollowUps,
      overdueFollowUps,
      rescheduledFollowUps,
      upcomingFollowUps,
      completedToday,
      missedFollowUps,
      hiddenClosedCount,
    };
  }
}
