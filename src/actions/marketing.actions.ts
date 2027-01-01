'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getTenantEntitlements } from '@/services/billing/entitlement.service';
import { RoleService } from '@/services/role.service';
import { canManageGuestPortal } from '@/lib/portal/guest-portal-rbac';
import type { ActionResponse } from './action-response';

export interface MarketingGuestLeadItem {
  id: string;
  tenantId: string;
  bookingId: string | null;
  selectionId: string | null;
  guestName: string;
  whatsappNumber: string;
  selfieImageUrl: string | null;
  isMatched: boolean;
  matchedPhotosCount: number;
  paidOrdersCount: number;
  eventTagLabel: string | null;
  marketingOptIn: boolean;
  marketingOptedOutAt: string | null;
  photoReadyNotifiedAt: string | null;
  lastPromoSentAt: string | null;
  createdAt: string;
  updatedAt: string;
  booking: {
    id: string;
    title: string;
    bookingNumber: string;
    startDate: string;
    endDate: string;
    status: string;
  } | null;
}

export interface MarketingHubStats {
  totalLeads: number;
  matchedLeads: number;
  pendingMatch: number;
  uniqueEvents: number;
  totalPhotosDelivered: number;
}

/**
 * Server action to fetch all captured guest leads for a studio tenant.
 * Uses lean projection and strictly verifies multi-tenant authorization boundaries.
 */
export async function getGuestLeadsAction(
  tenantId?: string
): Promise<ActionResponse<MarketingGuestLeadItem[]>> {
  try {
    const session = await auth();
    const user = session?.user as any;

    if (!user) {
      return { success: false, error: 'Unauthorized: Authentication required' };
    }

    const resolvedTenantId = tenantId || user.tenantId;

    if (!resolvedTenantId) {
      return { success: false, error: 'Tenant identifier is missing' };
    }

    // Strict multi-tenant security verification
    if (user.role !== 'SUPER_ADMIN' && user.tenantId !== resolvedTenantId) {
      return { success: false, error: 'Access denied: Cross-tenant query forbidden' };
    }

    const [leads, paidOrderCounts] = await Promise.all([
      prisma.guestLead.findMany({
        where: {
          tenantId: resolvedTenantId,
          deletedAt: null,
        },
        select: {
          id: true,
          tenantId: true,
          bookingId: true,
          selectionId: true,
          guestName: true,
          whatsappNumber: true,
          selfieImageUrl: true,
          isMatched: true,
          matchedPhotosCount: true,
          eventTagLabel: true,
          marketingOptIn: true,
          marketingOptedOutAt: true,
          photoReadyNotifiedAt: true,
          lastPromoSentAt: true,
          createdAt: true,
          updatedAt: true,
          booking: {
            select: {
              id: true,
              title: true,
              bookingNumber: true,
              startDate: true,
              endDate: true,
              status: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      }),
      prisma.guestPhotoOrder.groupBy({
        by: ['guestLeadId'],
        where: {
          tenantId: resolvedTenantId,
          status: 'PAID',
        },
        _count: { _all: true },
      }),
    ]);

    const paidCountByLead = new Map<string, number>(
      paidOrderCounts.map((row) => [row.guestLeadId, row._count._all])
    );

    const formattedLeads: MarketingGuestLeadItem[] = leads.map((lead) => ({
      id: lead.id,
      tenantId: lead.tenantId,
      bookingId: lead.bookingId,
      selectionId: lead.selectionId,
      guestName: lead.guestName,
      whatsappNumber: lead.whatsappNumber,
      selfieImageUrl: lead.selfieImageUrl,
      isMatched: lead.isMatched,
      matchedPhotosCount: lead.matchedPhotosCount,
      paidOrdersCount: paidCountByLead.get(lead.id) ?? 0,
      eventTagLabel: lead.eventTagLabel || null,
      marketingOptIn: Boolean(lead.marketingOptIn),
      marketingOptedOutAt: lead.marketingOptedOutAt ? lead.marketingOptedOutAt.toISOString() : null,
      photoReadyNotifiedAt: lead.photoReadyNotifiedAt ? lead.photoReadyNotifiedAt.toISOString() : null,
      lastPromoSentAt: lead.lastPromoSentAt ? lead.lastPromoSentAt.toISOString() : null,
      createdAt: lead.createdAt.toISOString(),
      updatedAt: lead.updatedAt.toISOString(),
      booking: lead.booking
        ? {
            id: lead.booking.id,
            title: lead.booking.title,
            bookingNumber: lead.booking.bookingNumber,
            startDate: lead.booking.startDate.toISOString(),
            endDate: lead.booking.endDate.toISOString(),
            status: lead.booking.status,
          }
        : null,
    }));

    return {
      success: true,
      data: formattedLeads,
    };
  } catch (error: any) {
    console.error('Error fetching marketing guest leads:', error);
    return {
      success: false,
      error: error?.message || 'Failed to fetch guest leads',
    };
  }
}

/**
 * Server action to fetch aggregated CRM metrics for the Marketing & Guest Leads Hub.
 */
export async function getMarketingHubStatsAction(
  tenantId?: string
): Promise<ActionResponse<MarketingHubStats>> {
  try {
    const session = await auth();
    const user = session?.user as any;

    if (!user) {
      return { success: false, error: 'Unauthorized: Authentication required' };
    }

    const resolvedTenantId = tenantId || user.tenantId;

    if (!resolvedTenantId) {
      return { success: false, error: 'Tenant identifier is missing' };
    }

    if (user.role !== 'SUPER_ADMIN' && user.tenantId !== resolvedTenantId) {
      return { success: false, error: 'Access denied: Cross-tenant query forbidden' };
    }

    const [totalLeads, matchedLeads, aggregateCount, uniqueEventsGroup] = await Promise.all([
      prisma.guestLead.count({
        where: { tenantId: resolvedTenantId, deletedAt: null },
      }),
      prisma.guestLead.count({
        where: { tenantId: resolvedTenantId, isMatched: true, deletedAt: null },
      }),
      prisma.guestLead.aggregate({
        where: { tenantId: resolvedTenantId, deletedAt: null },
        _sum: { matchedPhotosCount: true },
      }),
      prisma.guestLead.groupBy({
        by: ['bookingId'],
        where: {
          tenantId: resolvedTenantId,
          bookingId: { not: null },
          deletedAt: null,
        },
      }),
    ]);

    return {
      success: true,
      data: {
        totalLeads,
        matchedLeads,
        pendingMatch: Math.max(0, totalLeads - matchedLeads),
        uniqueEvents: uniqueEventsGroup.length,
        totalPhotosDelivered: aggregateCount._sum.matchedPhotosCount || 0,
      },
    };
  } catch (error: any) {
    console.error('Error fetching marketing hub stats:', error);
    return {
      success: false,
      error: error?.message || 'Failed to fetch marketing stats',
    };
  }
}

/**
 * Internal RBAC + entitlement guard shared across Guest Portal toggle and selfie management actions.
 */
async function authorizeGuestPortalManagerSession(): Promise<
  | { ok: true; tenantId: string; userId: string }
  | { ok: false; error: string }
> {
  const session = await auth();
  const sessionUser = session?.user as { id?: string; tenantId?: string; role?: string } | undefined;

  if (!sessionUser?.id || !sessionUser?.tenantId) {
    return { ok: false, error: 'Unauthorized: Studio login required.' };
  }

  const tenantId = sessionUser.tenantId;
  const isSuperAdmin = sessionUser.role === 'SUPER_ADMIN';

  if (!isSuperAdmin) {
    const entitlements = await getTenantEntitlements(tenantId);
    if (!entitlements.features.includes('GOOGLE_BUSINESS')) {
      return {
        ok: false,
        error: 'This plan does not include the Marketing Hub & Guest Portal feature.',
      };
    }
  }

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

  const allowed = canManageGuestPortal({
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
        'Permission denied: Only studio owners, admins, or authorized managers can manage the Guest Portal.',
    };
  }

  return { ok: true, tenantId, userId: dbUser.id };
}

/**
 * Deletes only the stored reference selfie for a single GuestLead (setting selfieImageUrl = null)
 * while preserving the guest lead name, WhatsApp number, and event linkage.
 */
export async function deleteGuestSelfieAction(
  guestLeadId: string
): Promise<ActionResponse<{ id: string }>> {
  try {
    const authCtx = await authorizeGuestPortalManagerSession();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    if (!guestLeadId || typeof guestLeadId !== 'string') {
      return { success: false, error: 'Guest lead ID is required.' };
    }

    const existing = await prisma.guestLead.findFirst({
      where: {
        id: guestLeadId,
        tenantId: authCtx.tenantId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!existing) {
      return { success: false, error: 'Guest lead not found or access denied.' };
    }

    await prisma.guestLead.update({
      where: { id: existing.id },
      data: { selfieImageUrl: null },
    });

    revalidatePath('/dashboard/marketing');

    return {
      success: true,
      data: { id: existing.id },
    };
  } catch (error: any) {
    console.error('[DELETE_GUEST_SELFIE_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to delete guest reference photo.',
    };
  }
}

/**
 * Bulk-purges stored guest reference selfies older than `olderThanDays` (clamped >= 7)
 * within the calling studio tenant to minimize Neon PostgreSQL footprint under DPDP retention.
 */
export async function purgeOldGuestSelfiesAction(
  olderThanDays = 30
): Promise<ActionResponse<{ purgedCount: number; daysThreshold: number }>> {
  try {
    const authCtx = await authorizeGuestPortalManagerSession();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const safeDays = Math.max(7, Math.min(3650, Math.floor(Number(olderThanDays) || 30)));
    const cutoffDate = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);

    const result = await prisma.guestLead.updateMany({
      where: {
        tenantId: authCtx.tenantId,
        deletedAt: null,
        createdAt: { lt: cutoffDate },
        AND: [{ selfieImageUrl: { not: null } }, { selfieImageUrl: { not: '' } }],
      },
      data: {
        selfieImageUrl: null,
      },
    });

    revalidatePath('/dashboard/marketing');

    return {
      success: true,
      data: {
        purgedCount: result.count,
        daysThreshold: safeDays,
      },
    };
  } catch (error: any) {
    console.error('[PURGE_OLD_GUEST_SELFIES_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to purge old guest selfies.',
    };
  }
}

const toggleGuestPortalSchema = z.object({
  enabled: z.boolean(),
});

/**
 * Enables or pauses the studio's public Guest Photo Portal (`Tenant.isAIGuestPortalEnabled`).
 * Enforces GOOGLE_BUSINESS entitlement + tenant-scoped Studio Owner / Admin / Marketing RBAC.
 */
export async function toggleGuestPortalAction(
  enabled: boolean
): Promise<ActionResponse<{ enabled: boolean }>> {
  try {
    const parsed = toggleGuestPortalSchema.parse({ enabled });

    const authCtx = await authorizeGuestPortalManagerSession();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const { tenantId, userId } = authCtx;

    const updatedTenant = await prisma.$transaction(async (tx) => {
      const existingTenant = await tx.tenant.findFirst({
        where: { id: tenantId, deletedAt: null },
        select: {
          id: true,
          slug: true,
          universalStudioQrCode: true,
          isAIGuestPortalEnabled: true,
        },
      });

      if (!existingTenant) {
        throw new Error('Studio tenant record not found.');
      }

      const saved = await tx.tenant.update({
        where: { id: existingTenant.id },
        data: { isAIGuestPortalEnabled: parsed.enabled },
        select: {
          id: true,
          slug: true,
          universalStudioQrCode: true,
          isAIGuestPortalEnabled: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          userId,
          action: parsed.enabled ? 'GUEST_PORTAL_ENABLED' : 'GUEST_PORTAL_PAUSED',
          entityType: 'Tenant',
          entityId: tenantId,
          oldValues: { isAIGuestPortalEnabled: existingTenant.isAIGuestPortalEnabled },
          newValues: { isAIGuestPortalEnabled: saved.isAIGuestPortalEnabled },
        },
      });

      return saved;
    });

    revalidatePath('/dashboard/marketing');
    revalidatePath('/guest', 'layout');
    revalidatePath(`/guest/${updatedTenant.id}`);
    if (updatedTenant.slug) {
      revalidatePath(`/guest/${updatedTenant.slug}`);
    }
    if (updatedTenant.universalStudioQrCode) {
      revalidatePath(`/guest/${updatedTenant.universalStudioQrCode}`);
    }

    return {
      success: true,
      data: { enabled: updatedTenant.isAIGuestPortalEnabled },
    };
  } catch (error: any) {
    console.error('[TOGGLE_GUEST_PORTAL_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to update Guest Portal status.',
    };
  }
}
