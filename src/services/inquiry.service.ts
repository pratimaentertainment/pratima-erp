import { InquiryRepository } from '@/repositories/inquiry.repository';
import { CustomerRepository } from '@/repositories/customer.repository';
import { NumberSeriesService } from './number-series.service';
import { prisma } from '@/lib/prisma';
import { auth } from '@/auth';
import { getActiveContext } from '@/lib/context';
import { Prisma, Priority } from '@prisma/client';
import { CreateInquiryInput, UpdateInquiryInput } from '@/schemas/inquiry.schema';
import { serializePrisma } from '@/lib/serialize';
import { parseInquiryBudgetAmount } from '@/lib/utils/inquiry-budget';

export class InquiryService {
  static async validateSession(): Promise<{ tenantId: string; userId: string; branchId: string }> {
    const session = await auth();
    const user = session?.user as { id?: string; tenantId?: string } | undefined;
    if (!user?.tenantId || !user?.id) throw new Error('Unauthorized');

    const context = await getActiveContext();
    if (!context?.activeBranch?.id) throw new Error('No active branch selected');

    return {
      tenantId: user.tenantId,
      userId: user.id,
      branchId: context.activeBranch.id,
    };
  }

  static async logAction(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string | null,
    entityId: string,
    action: string,
    notes?: string,
    oldValues?: unknown,
    newValues?: unknown
  ) {
    const isValidUuid = typeof userId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    const validUserId = isValidUuid ? userId : null;

    await tx.auditLog.create({
      data: {
        tenantId,
        userId: validUserId,
        entityType: 'INQUIRY',
        entityId,
        action,
        oldValues: oldValues ? (JSON.parse(JSON.stringify(oldValues)) as Prisma.InputJsonValue) : Prisma.JsonNull,
        newValues: newValues ? (JSON.parse(JSON.stringify(newValues)) as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    });

    await tx.activityTimeline.create({
      data: {
        tenantId,
        entityType: 'INQUIRY',
        entityId,
        action,
        notes,
        createdById: validUserId,
      },
    });
  }

  static async findAll(
    tenantIdOrSession?: string | { tenantId?: string; branchId?: string | null },
    branchId?: string | null,
    includeConverted = false
  ) {
    let tenantId: string;
    let bId = branchId;

    if (typeof tenantIdOrSession === 'string') {
      tenantId = tenantIdOrSession;
    } else if (tenantIdOrSession?.tenantId) {
      tenantId = tenantIdOrSession.tenantId;
      bId = tenantIdOrSession.branchId !== undefined ? tenantIdOrSession.branchId : bId;
    } else {
      const sessionData = await this.validateSession();
      tenantId = sessionData.tenantId;
      bId = sessionData.branchId;
    }

    const inquiries = await InquiryRepository.findAll(tenantId, bId || undefined, includeConverted);
    const serialized = (inquiries || []).map((inquiry) => ({
      ...inquiry,
      budget: parseInquiryBudgetAmount(inquiry.budgetRange, inquiry.notes),
      budgetRange: inquiry.budgetRange || null,
      lead: inquiry.lead
        ? {
            ...inquiry.lead,
            expectedRevenue:
              inquiry.lead.expectedRevenue != null
                ? Number(inquiry.lead.expectedRevenue)
                : null,
          }
        : null,
    }));
    return serializePrisma(serialized);
  }

  static async findById(idOrTenantId: string, maybeId?: string) {
    let id = idOrTenantId;
    let tenantId: string;

    if (maybeId) {
      tenantId = idOrTenantId;
      id = maybeId;
    } else {
      const sessionData = await this.validateSession();
      tenantId = sessionData.tenantId;
    }

    const inquiry = await InquiryRepository.findById(tenantId, id);
    if (!inquiry) return null;

    const leadExpectedRev = (inquiry as unknown as { lead?: { expectedRevenue?: unknown } | null })?.lead?.expectedRevenue;

    const serialized = {
      ...inquiry,
      budget: parseInquiryBudgetAmount(inquiry.budgetRange, inquiry.notes),
      budgetRange: inquiry.budgetRange || null,
      lead: (inquiry as unknown as { lead?: Record<string, unknown> | null })?.lead
        ? {
            ...((inquiry as unknown as { lead: Record<string, unknown> }).lead),
            expectedRevenue: leadExpectedRev != null ? Number(leadExpectedRev) || null : null,
          }
        : null,
    };
    return serializePrisma(serialized);
  }

  static async create(
    dataOrTenantId: CreateInquiryInput | Record<string, unknown> | string,
    maybeBranchId?: string | null,
    maybeData?: CreateInquiryInput | Record<string, unknown>
  ) {
    let tenantId: string;
    let branchId: string | null = null;
    let userId: string | null = null;
    let data: Record<string, unknown>;

    if (maybeData) {
      tenantId = dataOrTenantId as string;
      branchId = maybeBranchId || null;
      data = maybeData as Record<string, unknown>;
      const rawUserId = data.createdById as string | undefined;
      const isValidUuid = typeof rawUserId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawUserId);
      userId = isValidUuid ? rawUserId : null;
    } else {
      data = dataOrTenantId as Record<string, unknown>;
      const sessionData = await this.validateSession();
      tenantId = sessionData.tenantId;
      userId = sessionData.userId;
      branchId = sessionData.branchId;
    }

    let firstName = ((data.firstName as string) || '').trim();
    let lastName = ((data.lastName as string) || '').trim();
    const rawCustomerName = (data.customerName || data.name) as string | undefined;
    if (!firstName && rawCustomerName) {
      const parts = rawCustomerName.trim().split(/\s+/);
      firstName = parts[0] || 'Client';
      lastName = parts.slice(1).join(' ') || '';
    }
    firstName = firstName || 'Client';
    const cleanPhone = ((data.phone || data.customerPhone) as string | undefined)?.trim() || undefined;
    const cleanEmail = ((data.email || data.customerEmail) as string | undefined)?.trim() || undefined;
    const cleanWhatsapp =
      ((data.whatsapp || data.customerWhatsapp) as string | undefined)?.trim() || cleanPhone || undefined;

    const isUuid = (val: unknown): val is string =>
      typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    const parsedInquiryDate = data.inquiryDate ? new Date(data.inquiryDate as string | number | Date) : new Date();
    const safeInquiryDate = !isNaN(parsedInquiryDate.getTime()) ? parsedInquiryDate : new Date();
    const parsedEventDate = data.eventDate ? new Date(data.eventDate as string | number | Date) : null;
    const safeEventDate = parsedEventDate && !isNaN(parsedEventDate.getTime()) ? parsedEventDate : null;

    return prisma.$transaction(async (tx) => {
      let resolvedBranchId = branchId;
      if (!resolvedBranchId) {
        const defaultBranch = await tx.branch.findFirst({
          where: { tenantId, deletedAt: null },
          orderBy: [{ isHeadOffice: 'desc' }, { createdAt: 'asc' }],
        });
        if (!defaultBranch) {
          throw new Error('No active branch found for tenant');
        }
        resolvedBranchId = defaultBranch.id;
      }

      // 1. Resolve or Provision Hidden Customer Backbone (isConfirmed: false)
      let customerId: string | null = null;
      const matchClauses: Prisma.CustomerWhereInput[] = [];
      if (cleanPhone) {
        matchClauses.push({ phone: cleanPhone }, { whatsapp: cleanPhone });
      }
      if (cleanWhatsapp && cleanWhatsapp !== cleanPhone) {
        matchClauses.push({ phone: cleanWhatsapp }, { whatsapp: cleanWhatsapp });
      }
      if (cleanEmail) {
        matchClauses.push({ email: cleanEmail });
      }

      const existingCustomer =
        matchClauses.length > 0
          ? await tx.customer.findFirst({
              where: {
                tenantId,
                OR: matchClauses,
                deletedAt: null,
              },
              orderBy: { createdAt: 'asc' },
            })
          : null;

      if (existingCustomer) {
        customerId = existingCustomer.id;
        const customerUpdates: Prisma.CustomerUpdateInput = {};
        if ((!existingCustomer.firstName || existingCustomer.firstName === 'Client') && firstName && firstName !== 'Client') {
          customerUpdates.firstName = firstName;
        }
        if (!existingCustomer.lastName && lastName) {
          customerUpdates.lastName = lastName;
        }
        if (!existingCustomer.phone && (cleanPhone || cleanWhatsapp)) {
          customerUpdates.phone = cleanPhone || cleanWhatsapp;
        }
        if (!existingCustomer.whatsapp && (cleanWhatsapp || cleanPhone)) {
          customerUpdates.whatsapp = cleanWhatsapp || cleanPhone;
        }
        if (!existingCustomer.email && cleanEmail) {
          customerUpdates.email = cleanEmail;
        }
        if (Object.keys(customerUpdates).length > 0) {
          await tx.customer.update({
            where: { id: existingCustomer.id },
            data: customerUpdates,
          });
        }
      } else {
        const customerCode = await NumberSeriesService.getNextNumber(tx, tenantId, 'CUSTOMER');
        const hiddenCustomer = await CustomerRepository.create(tx, {
          tenantId,
          branchId: resolvedBranchId,
          customerCode,
          firstName,
          lastName,
          phone: cleanPhone || cleanWhatsapp || null,
          whatsapp: cleanWhatsapp || cleanPhone || null,
          email: cleanEmail || null,
          isConfirmed: false,
          portalAccessGranted: false,
          createdById: userId,
        });
        customerId = hiddenCustomer.id;
      }

      // 2. Generate Inquiry Code
      const inquiryCode = await NumberSeriesService.getNextNumber(tx, tenantId, 'INQUIRY');

      // 3. Create Inquiry linked to the continuous Customer backbone
      const clientFullName =
        (rawCustomerName && rawCustomerName.trim()) ||
        [firstName, lastName].filter(Boolean).join(' ').trim() ||
        'Client';

      const inquiry = await InquiryRepository.create(tx, {
        tenantId,
        branchId: resolvedBranchId,
        inquiryCode,
        customerId,
        firstName,
        lastName: lastName || null,
        name: clientFullName,
        phone: cleanPhone || cleanWhatsapp || null,
        whatsapp: cleanWhatsapp || cleanPhone || null,
        email: cleanEmail || null,
        venue: (data.venue as string) || null,
        source: (data.source as string) || (isUuid(data.leadSourceId) ? 'CRM' : 'STOREFRONT'),
        inquiryDate: safeInquiryDate,
        eventDate: safeEventDate,
        eventType: (data.eventType as string) || 'Wedding',
        preferredContactTime: (data.preferredContactTime as string) || null,
        budgetRange: (data.budgetRange as string) || null,
        leadSourceId: isUuid(data.leadSourceId) ? data.leadSourceId : null,
        assignedToId: isUuid(data.assignedToId) ? data.assignedToId : null,
        priority: (data.priority as Priority) || 'MEDIUM',
        notes: (data.notes as string) || null,
        createdById: userId,
      });

      // 4. Log Action and Activity Timeline
      await this.logAction(
        tx,
        tenantId,
        userId,
        inquiry.id,
        'INQUIRY_CREATED',
        `Inquiry ${inquiryCode} created for ${firstName} ${lastName}.`,
        null,
        inquiry
      );

      return inquiry;
    });
  }

  static async update(id: string, data: UpdateInquiryInput | Prisma.InquiryUncheckedUpdateInput) {
    const { tenantId, userId } = await this.validateSession();

    return prisma.$transaction(async (tx) => {
      const old = await tx.inquiry.findUnique({
        where: { id, tenantId },
        include: { customer: true },
      });
      if (!old) throw new Error('Inquiry not found');

      const nextFirstName =
        typeof (data as any).firstName === 'string' && (data as any).firstName.trim()
          ? (data as any).firstName.trim()
          : old.firstName;
      const nextLastName =
        (data as any).lastName !== undefined
          ? ((data as any).lastName ? String((data as any).lastName).trim() : null)
          : old.lastName;
      const nextFullName =
        [nextFirstName, nextLastName].filter(Boolean).join(' ').trim() || old.name || null;

      const updated = await InquiryRepository.update(tenantId, id, {
        ...data,
        ...(nextFirstName ? { firstName: nextFirstName } : {}),
        ...((data as any).lastName !== undefined ? { lastName: nextLastName } : {}),
        ...(nextFullName ? { name: nextFullName } : {}),
        updatedById: userId,
      });

      if (!updated) throw new Error('Failed to update inquiry');

      // Keep unconfirmed prospect Customer synchronized when editing Inquiry contact details
      if (old.customerId && old.customer && !old.customer.isConfirmed) {
        const customerSync: Record<string, any> = {};
        if (nextFirstName) customerSync.firstName = nextFirstName;
        if ((data as any).lastName !== undefined) customerSync.lastName = nextLastName || '';
        if ((data as any).phone) customerSync.phone = String((data as any).phone).trim();
        if ((data as any).whatsapp !== undefined) {
          customerSync.whatsapp = (data as any).whatsapp
            ? String((data as any).whatsapp).trim()
            : null;
        }
        if ((data as any).email !== undefined) {
          customerSync.email = (data as any).email ? String((data as any).email).trim() : null;
        }
        if (Object.keys(customerSync).length > 0) {
          await tx.customer.update({
            where: { id: old.customerId },
            data: customerSync,
          });
        }
      }

      await this.logAction(tx, tenantId, userId, updated.id, 'INQUIRY_UPDATED', 'Inquiry details updated.', old, updated);
      return updated;
    });
  }

  static async softDelete(id: string) {
    const { tenantId, userId } = await this.validateSession();

    return prisma.$transaction(async (tx) => {
      const old = await tx.inquiry.findUnique({ where: { id, tenantId } });
      if (!old) throw new Error('Inquiry not found');

      const deleted = await InquiryRepository.softDelete(tenantId, id, userId);

      if (!deleted) throw new Error('Failed to delete inquiry');

      await this.logAction(tx, tenantId, userId, deleted.id, 'INQUIRY_DELETED', 'Inquiry was deleted.', old, null);
      return true;
    });
  }
}
