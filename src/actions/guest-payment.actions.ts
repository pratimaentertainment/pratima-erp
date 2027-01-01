'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { serializePrisma } from '@/lib/serialize';
import { RoleService } from '@/services/role.service';
import { encryptData } from '@/lib/security/encryption';
import { normalizePaymentDetails } from '@/lib/validations/payment-details.schema';
import { canManagePaymentSettings } from '@/lib/payments/payment-rbac';
import {
  GUEST_DELIVERY_MODES,
  GUEST_ORDER_STATUSES,
  buildTenantRazorpayWebhookUrl,
  canTransitionGuestOrderStatus,
  generateGuestDownloadToken,
  hashDownloadToken,
  isValidRazorpayKeyIdForMode,
  resolveAuthorizedGuestPhotoIds,
  timingSafeTokenHashEquals,
  type GuestDeliveryMode,
} from '@/lib/payments/guest-payment-utils';

export interface GuestPaymentActionResult<T = undefined> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface TenantGuestPaymentSettingsDTO {
  tenantId: string;
  guestDeliveryMode: GuestDeliveryMode;
  manualUpiEnabled: boolean;
  razorpayEnabled: boolean;
  razorpayMode: 'TEST' | 'LIVE';
  razorpayKeyId: string;
  hasKeySecret: boolean;
  hasWebhookSecret: boolean;
  clientPaymentsRazorpayEnabled: boolean;
  clientPaymentsFeeNote: string | null;
  defaultPhotoPricePaise: number;
  maxDownloadsPerOrder: number;
  accessExpiryDays: number;
  webhookUrl: string;
  hasTenantUpiConfigured: boolean;
  studioUpiId: string | null;
}

export interface SaveTenantGuestPaymentSettingsInput {
  guestDeliveryMode: string;
  manualUpiEnabled: boolean;
  razorpayEnabled: boolean;
  razorpayMode: string;
  razorpayKeyId?: string | null;
  razorpayKeySecret?: string | null;
  razorpayWebhookSecret?: string | null;
  clientPaymentsRazorpayEnabled?: boolean;
  clientPaymentsFeeNote?: string | null;
  defaultPhotoPricePaise: number;
  maxDownloadsPerOrder: number;
  accessExpiryDays: number;
}

export interface TenantGuestPhotoOrderRow {
  id: string;
  orderNumber: string;
  guestLeadId: string;
  guestName: string;
  eventName: string | null;
  eventBookingId: string | null;
  selectionId: string | null;
  scopeType: string;
  buyerName: string;
  buyerPhone: string;
  buyerEmail: string | null;
  amountPaise: number;
  unitPricePaise: number;
  currency: string;
  itemCount: number;
  itemRefs: string[];
  paymentMethod: string;
  status: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  upiUtrNumber: string | null;
  upiSubmittedAt: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  accessExpiresAt: string | null;
  downloadCount: number;
  maxDownloads: number;
  createdAt: string;
}

function getAppBaseOrigin(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    'https://pratima-erp.vercel.app';
  return raw.trim().replace(/\/+$/, '');
}

async function authorizePaymentManagerSession(): Promise<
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
        'Forbidden: Only Studio Owners, Admins, or authorized Finance Managers can manage guest payments and orders.',
    };
  }

  return { ok: true, tenantId, userId: dbUser.id };
}

export async function getTenantGuestPaymentSettingsAction(): Promise<
  GuestPaymentActionResult<TenantGuestPaymentSettingsDTO>
> {
  try {
    const authCtx = await authorizePaymentManagerSession();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const [tenant, gateway] = await Promise.all([
      prisma.tenant.findUnique({
        where: { id: authCtx.tenantId },
        select: { id: true, bankDetails: true },
      }),
      prisma.tenantPaymentGateway.findUnique({
        where: { tenantId: authCtx.tenantId },
        select: {
          guestDeliveryMode: true,
          manualUpiEnabled: true,
          razorpayEnabled: true,
          razorpayMode: true,
          razorpayKeyId: true,
          encryptedKeySecret: true,
          encryptedWebhookSecret: true,
          clientPaymentsRazorpayEnabled: true,
          clientPaymentsFeeNote: true,
          defaultPhotoPricePaise: true,
          maxDownloadsPerOrder: true,
          accessExpiryDays: true,
        },
      }),
    ]);

    if (!tenant) {
      return { success: false, error: 'Studio tenant record not found.' };
    }

    const normalizedBank = normalizePaymentDetails(tenant.bankDetails);
    const deliveryModeRaw = String(gateway?.guestDeliveryMode || 'PAID_UNLOCK').toUpperCase();
    const guestDeliveryMode: GuestDeliveryMode = GUEST_DELIVERY_MODES.includes(
      deliveryModeRaw as GuestDeliveryMode
    )
      ? (deliveryModeRaw as GuestDeliveryMode)
      : 'PAID_UNLOCK';

    const razorpayMode: 'TEST' | 'LIVE' =
      String(gateway?.razorpayMode || 'TEST').toUpperCase() === 'LIVE' ? 'LIVE' : 'TEST';

    return {
      success: true,
      data: serializePrisma({
        tenantId: authCtx.tenantId,
        guestDeliveryMode,
        manualUpiEnabled: Boolean(gateway?.manualUpiEnabled),
        razorpayEnabled: Boolean(gateway?.razorpayEnabled),
        razorpayMode,
        razorpayKeyId: gateway?.razorpayKeyId || '',
        hasKeySecret: Boolean(gateway?.encryptedKeySecret),
        hasWebhookSecret: Boolean(gateway?.encryptedWebhookSecret),
        clientPaymentsRazorpayEnabled: Boolean(gateway?.clientPaymentsRazorpayEnabled),
        clientPaymentsFeeNote: gateway?.clientPaymentsFeeNote || null,
        defaultPhotoPricePaise: gateway?.defaultPhotoPricePaise ?? 0,
        maxDownloadsPerOrder: gateway?.maxDownloadsPerOrder ?? 5,
        accessExpiryDays: gateway?.accessExpiryDays ?? 30,
        webhookUrl: buildTenantRazorpayWebhookUrl(getAppBaseOrigin(), authCtx.tenantId),
        hasTenantUpiConfigured: Boolean(normalizedBank.upiId),
        studioUpiId: normalizedBank.upiId || null,
      }),
    };
  } catch (error) {
    console.error('[getTenantGuestPaymentSettingsAction] Error:', error);
    return { success: false, error: 'Failed to load guest payment gateway settings.' };
  }
}

export async function saveTenantGuestPaymentSettingsAction(
  input: SaveTenantGuestPaymentSettingsInput
): Promise<GuestPaymentActionResult<TenantGuestPaymentSettingsDTO>> {
  try {
    const authCtx = await authorizePaymentManagerSession();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const deliveryModeRaw = String(input.guestDeliveryMode || '')
      .trim()
      .toUpperCase();
    if (!GUEST_DELIVERY_MODES.includes(deliveryModeRaw as GuestDeliveryMode)) {
      return { success: false, error: 'Invalid guest delivery mode selected.' };
    }
    const guestDeliveryMode = deliveryModeRaw as GuestDeliveryMode;

    const razorpayModeRaw = String(input.razorpayMode || 'TEST')
      .trim()
      .toUpperCase();
    if (razorpayModeRaw !== 'TEST' && razorpayModeRaw !== 'LIVE') {
      return { success: false, error: 'Razorpay mode must be TEST or LIVE.' };
    }
    const razorpayMode: 'TEST' | 'LIVE' = razorpayModeRaw;

    const manualUpiEnabled = Boolean(input.manualUpiEnabled);
    const razorpayEnabled = Boolean(input.razorpayEnabled);
    const clientPaymentsRazorpayEnabled = Boolean(input.clientPaymentsRazorpayEnabled);
    const rawFeeNote = String(input.clientPaymentsFeeNote || '').trim();
    const clientPaymentsFeeNote = rawFeeNote ? rawFeeNote.slice(0, 120) : null;

    const pricePaise = Number(input.defaultPhotoPricePaise);
    if (!Number.isInteger(pricePaise) || pricePaise < 0 || pricePaise > 10_000_000) {
      return {
        success: false,
        error: 'Default photo price must be a whole amount up to ₹1,00,000.',
      };
    }
    if (
      guestDeliveryMode === 'PAID_UNLOCK' &&
      (manualUpiEnabled || razorpayEnabled) &&
      pricePaise < 100
    ) {
      return {
        success: false,
        error: 'Paid unlock requires a default price of at least ₹1 per photo (100 paise).',
      };
    }

    const rawMaxDownloads = Number(input.maxDownloadsPerOrder);
    if (!Number.isFinite(rawMaxDownloads)) {
      return { success: false, error: 'Invalid download limit per order.' };
    }
    const maxDownloadsPerOrder = Math.min(25, Math.max(1, Math.trunc(rawMaxDownloads)));

    const rawExpiryDays = Number(input.accessExpiryDays);
    if (!Number.isFinite(rawExpiryDays)) {
      return { success: false, error: 'Invalid access expiry window in days.' };
    }
    const accessExpiryDays = Math.min(365, Math.max(1, Math.trunc(rawExpiryDays)));

    const razorpayKeyId = String(input.razorpayKeyId || '').trim() || null;
    const rawKeySecret = String(input.razorpayKeySecret || '').trim();
    const rawWebhookSecret = String(input.razorpayWebhookSecret || '').trim();

    if (razorpayKeyId && !isValidRazorpayKeyIdForMode(razorpayKeyId, razorpayMode)) {
      return {
        success: false,
        error:
          razorpayMode === 'LIVE'
            ? 'LIVE mode requires a Razorpay Key ID starting with rzp_live_.'
            : 'TEST mode requires a Razorpay Key ID starting with rzp_test_.',
      };
    }

    const [tenant, existingGateway] = await Promise.all([
      prisma.tenant.findUnique({
        where: { id: authCtx.tenantId },
        select: { id: true, bankDetails: true },
      }),
      prisma.tenantPaymentGateway.findUnique({
        where: { tenantId: authCtx.tenantId },
        select: {
          encryptedKeySecret: true,
          encryptedWebhookSecret: true,
        },
      }),
    ]);

    if (!tenant) {
      return { success: false, error: 'Studio tenant record not found.' };
    }

    const normalizedBank = normalizePaymentDetails(tenant.bankDetails);
    if (manualUpiEnabled && !normalizedBank.upiId) {
      return {
        success: false,
        error:
          'Save your Studio UPI ID (VPA) in the Bank & UPI section first before enabling Manual UPI guest checkout.',
      };
    }

    const encryptedKeySecret = rawKeySecret
      ? encryptData(rawKeySecret)
      : existingGateway?.encryptedKeySecret || null;

    const encryptedWebhookSecret = rawWebhookSecret
      ? encryptData(rawWebhookSecret)
      : existingGateway?.encryptedWebhookSecret || null;

    if (razorpayEnabled) {
      if (!razorpayKeyId || !isValidRazorpayKeyIdForMode(razorpayKeyId, razorpayMode)) {
        return {
          success: false,
          error: `Enter a valid ${razorpayMode} Razorpay Key ID before enabling Razorpay checkout.`,
        };
      }
      if (!encryptedKeySecret) {
        return {
          success: false,
          error: 'Enter your Razorpay Key Secret before enabling Razorpay checkout.',
        };
      }
    }

    const saved = await prisma.tenantPaymentGateway.upsert({
      where: { tenantId: authCtx.tenantId },
      create: {
        tenantId: authCtx.tenantId,
        guestDeliveryMode,
        manualUpiEnabled,
        razorpayEnabled,
        razorpayMode,
        razorpayKeyId,
        encryptedKeySecret,
        encryptedWebhookSecret,
        clientPaymentsRazorpayEnabled,
        clientPaymentsFeeNote,
        defaultPhotoPricePaise: pricePaise,
        maxDownloadsPerOrder,
        accessExpiryDays,
        updatedByUserId: authCtx.userId,
      },
      update: {
        guestDeliveryMode,
        manualUpiEnabled,
        razorpayEnabled,
        razorpayMode,
        razorpayKeyId,
        encryptedKeySecret,
        encryptedWebhookSecret,
        clientPaymentsRazorpayEnabled,
        clientPaymentsFeeNote,
        defaultPhotoPricePaise: pricePaise,
        maxDownloadsPerOrder,
        accessExpiryDays,
        updatedByUserId: authCtx.userId,
      },
      select: {
        guestDeliveryMode: true,
        manualUpiEnabled: true,
        razorpayEnabled: true,
        razorpayMode: true,
        razorpayKeyId: true,
        encryptedKeySecret: true,
        encryptedWebhookSecret: true,
        clientPaymentsRazorpayEnabled: true,
        clientPaymentsFeeNote: true,
        defaultPhotoPricePaise: true,
        maxDownloadsPerOrder: true,
        accessExpiryDays: true,
      },
    });

    revalidatePath('/settings/payments');
    revalidatePath('/dashboard/marketing');

    return {
      success: true,
      data: serializePrisma({
        tenantId: authCtx.tenantId,
        guestDeliveryMode: saved.guestDeliveryMode as GuestDeliveryMode,
        manualUpiEnabled: saved.manualUpiEnabled,
        razorpayEnabled: saved.razorpayEnabled,
        razorpayMode: saved.razorpayMode === 'LIVE' ? 'LIVE' : 'TEST',
        razorpayKeyId: saved.razorpayKeyId || '',
        hasKeySecret: Boolean(saved.encryptedKeySecret),
        hasWebhookSecret: Boolean(saved.encryptedWebhookSecret),
        clientPaymentsRazorpayEnabled: Boolean(saved.clientPaymentsRazorpayEnabled),
        clientPaymentsFeeNote: saved.clientPaymentsFeeNote || null,
        defaultPhotoPricePaise: saved.defaultPhotoPricePaise,
        maxDownloadsPerOrder: saved.maxDownloadsPerOrder,
        accessExpiryDays: saved.accessExpiryDays,
        webhookUrl: buildTenantRazorpayWebhookUrl(getAppBaseOrigin(), authCtx.tenantId),
        hasTenantUpiConfigured: Boolean(normalizedBank.upiId),
        studioUpiId: normalizedBank.upiId || null,
      }),
    };
  } catch (error) {
    console.error('[saveTenantGuestPaymentSettingsAction] Error:', error);
    return { success: false, error: 'Failed to save guest payment gateway settings.' };
  }
}

export async function listTenantGuestPhotoOrdersAction(
  filterStatus?: string
): Promise<GuestPaymentActionResult<TenantGuestPhotoOrderRow[]>> {
  try {
    const authCtx = await authorizePaymentManagerSession();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const cleanStatus = String(filterStatus || '').trim().toUpperCase();
    const statusFilter =
      cleanStatus &&
      cleanStatus !== 'ALL' &&
      (GUEST_ORDER_STATUSES as readonly string[]).includes(cleanStatus)
        ? cleanStatus
        : undefined;

    const orders = await prisma.guestPhotoOrder.findMany({
      where: {
        tenantId: authCtx.tenantId,
        ...(statusFilter ? { status: statusFilter } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        orderNumber: true,
        guestLeadId: true,
        eventBookingId: true,
        selectionId: true,
        scopeType: true,
        buyerName: true,
        buyerPhone: true,
        buyerEmail: true,
        amountPaise: true,
        unitPricePaise: true,
        currency: true,
        itemCount: true,
        itemRefs: true,
        paymentMethod: true,
        status: true,
        razorpayOrderId: true,
        razorpayPaymentId: true,
        upiUtrNumber: true,
        upiSubmittedAt: true,
        verifiedAt: true,
        rejectionReason: true,
        accessExpiresAt: true,
        downloadCount: true,
        maxDownloads: true,
        createdAt: true,
      },
    });

    const leadIds = Array.from(new Set(orders.map((o) => o.guestLeadId)));
    const leads =
      leadIds.length > 0
        ? await prisma.guestLead.findMany({
            where: {
              tenantId: authCtx.tenantId,
              id: { in: leadIds },
            },
            select: {
              id: true,
              guestName: true,
            },
          })
        : [];
    const leadMap = new Map(leads.map((l) => [l.id, l]));

    const rows: TenantGuestPhotoOrderRow[] = orders.map((order) => {
      const lead = leadMap.get(order.guestLeadId);
      const itemRefs = Array.isArray(order.itemRefs)
        ? order.itemRefs.map((ref) => String(ref))
        : [];

      return {
        id: order.id,
        orderNumber: order.orderNumber,
        guestLeadId: order.guestLeadId,
        guestName: lead?.guestName || order.buyerName,
        eventName: null,
        eventBookingId: order.eventBookingId,
        selectionId: order.selectionId,
        scopeType: order.scopeType,
        buyerName: order.buyerName,
        buyerPhone: order.buyerPhone,
        buyerEmail: order.buyerEmail,
        amountPaise: order.amountPaise,
        unitPricePaise: order.unitPricePaise,
        currency: order.currency,
        itemCount: order.itemCount,
        itemRefs,
        paymentMethod: order.paymentMethod,
        status: order.status,
        razorpayOrderId: order.razorpayOrderId,
        razorpayPaymentId: order.razorpayPaymentId,
        upiUtrNumber: order.upiUtrNumber,
        upiSubmittedAt: order.upiSubmittedAt ? order.upiSubmittedAt.toISOString() : null,
        verifiedAt: order.verifiedAt ? order.verifiedAt.toISOString() : null,
        rejectionReason: order.rejectionReason,
        accessExpiresAt: order.accessExpiresAt ? order.accessExpiresAt.toISOString() : null,
        downloadCount: order.downloadCount,
        maxDownloads: order.maxDownloads,
        createdAt: order.createdAt.toISOString(),
      };
    });

    return {
      success: true,
      data: serializePrisma(rows),
    };
  } catch (error) {
    console.error('[listTenantGuestPhotoOrdersAction] Error:', error);
    return { success: false, error: 'Failed to load guest photo orders.' };
  }
}

export async function reviewManualUpiOrderAction(input: {
  orderId: string;
  decision: 'APPROVE' | 'REJECT';
  rejectionReason?: string | null;
}): Promise<
  GuestPaymentActionResult<{
    orderId: string;
    orderNumber: string;
    status: string;
    downloadToken?: string;
    accessExpiresAt?: string;
  }>
> {
  try {
    const authCtx = await authorizePaymentManagerSession();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const orderId = String(input.orderId || '').trim();
    if (!orderId) {
      return { success: false, error: 'Order ID is required.' };
    }

    if (input.decision !== 'APPROVE' && input.decision !== 'REJECT') {
      return { success: false, error: 'Invalid decision. Must be APPROVE or REJECT.' };
    }

    const [order, gateway] = await Promise.all([
      prisma.guestPhotoOrder.findFirst({
        where: { id: orderId, tenantId: authCtx.tenantId },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          paymentMethod: true,
        },
      }),
      prisma.tenantPaymentGateway.findUnique({
        where: { tenantId: authCtx.tenantId },
        select: { accessExpiryDays: true },
      }),
    ]);

    if (!order) {
      return { success: false, error: 'Guest photo order not found for this studio.' };
    }

    if (order.paymentMethod !== 'MANUAL_UPI') {
      return {
        success: false,
        error: 'Only Manual UPI orders can be manually approved or rejected.',
      };
    }

    const targetStatus = input.decision === 'APPROVE' ? 'PAID' : 'REJECTED';
    if (!canTransitionGuestOrderStatus(order.status, targetStatus)) {
      return {
        success: false,
        error: `Order ${order.orderNumber} is already ${order.status} and cannot transition to ${targetStatus}.`,
      };
    }

    const now = new Date();

    if (input.decision === 'APPROVE') {
      const expiryDays = Math.min(365, Math.max(1, gateway?.accessExpiryDays ?? 30));
      const accessExpiresAt = new Date(now.getTime() + expiryDays * 86_400_000);
      const rawToken = generateGuestDownloadToken();
      const accessTokenHash = hashDownloadToken(rawToken);

      const updated = await prisma.guestPhotoOrder.updateMany({
        where: {
          id: order.id,
          tenantId: authCtx.tenantId,
          status: 'AWAITING_VERIFICATION',
          paymentMethod: 'MANUAL_UPI',
        },
        data: {
          status: 'PAID',
          verifiedByUserId: authCtx.userId,
          verifiedAt: now,
          rejectionReason: null,
          accessTokenHash,
          accessExpiresAt,
        },
      });

      if (updated.count !== 1) {
        return {
          success: false,
          error: 'Order status changed concurrently. Please refresh and try again.',
        };
      }

      revalidatePath('/dashboard/marketing');

      return {
        success: true,
        data: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: 'PAID',
          downloadToken: rawToken,
          accessExpiresAt: accessExpiresAt.toISOString(),
        },
      };
    }

    const cleanedReason = String(input.rejectionReason || '').trim().slice(0, 300);
    if (!cleanedReason) {
      return {
        success: false,
        error: 'Please enter a rejection reason (e.g. UTR not found in bank statement).',
      };
    }

    const updated = await prisma.guestPhotoOrder.updateMany({
      where: {
        id: order.id,
        tenantId: authCtx.tenantId,
        status: 'AWAITING_VERIFICATION',
        paymentMethod: 'MANUAL_UPI',
      },
      data: {
        status: 'REJECTED',
        verifiedByUserId: authCtx.userId,
        verifiedAt: now,
        rejectionReason: cleanedReason,
      },
    });

    if (updated.count !== 1) {
      return {
        success: false,
        error: 'Order status changed concurrently. Please refresh and try again.',
      };
    }

    revalidatePath('/dashboard/marketing');

    return {
      success: true,
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: 'REJECTED',
      },
    };
  } catch (error) {
    console.error('[reviewManualUpiOrderAction] Error:', error);
    return { success: false, error: 'Failed to update guest UPI order status.' };
  }
}

/**
 * Server-side per-guest, per-photo download entitlement verifier & atomic quota consumer.
 * Used by Stage 4C download delivery handlers to verify a guest order unlock token
 * and guarantee strictly isolated photo IDs (zero cross-guest or full-folder leakage).
 */
export async function verifyAndConsumeGuestOrderDownloadAccess(params: {
  tenantId: string;
  guestLeadId: string;
  orderId: string;
  rawToken: string;
  requestedPhotoIds: readonly string[];
  verifiedMatchedPhotoIds?: readonly string[] | null;
}): Promise<{
  allowed: boolean;
  reason?: string;
  photoIds: string[];
  deniedPhotoIds: string[];
  remainingDownloads?: number;
}> {
  const tenantId = String(params.tenantId || '').trim();
  const guestLeadId = String(params.guestLeadId || '').trim();
  const orderId = String(params.orderId || '').trim();
  const rawToken = String(params.rawToken || '').trim();

  if (!tenantId || !guestLeadId || !orderId || !rawToken) {
    return {
      allowed: false,
      reason: 'Missing tenant, guest, order, or unlock token.',
      photoIds: [],
      deniedPhotoIds: [...(params.requestedPhotoIds || [])],
    };
  }

  const order = await prisma.guestPhotoOrder.findFirst({
    where: {
      id: orderId,
      tenantId,
      guestLeadId,
    },
    select: {
      id: true,
      tenantId: true,
      guestLeadId: true,
      status: true,
      scopeType: true,
      accessTokenHash: true,
      accessExpiresAt: true,
      downloadCount: true,
      maxDownloads: true,
      itemRefs: true,
    },
  });

  if (!order) {
    return {
      allowed: false,
      reason: 'Guest photo order not found for this guest and studio.',
      photoIds: [],
      deniedPhotoIds: [...(params.requestedPhotoIds || [])],
    };
  }

  if (!timingSafeTokenHashEquals(rawToken, order.accessTokenHash)) {
    return {
      allowed: false,
      reason: 'Invalid or expired download unlock token.',
      photoIds: [],
      deniedPhotoIds: [...(params.requestedPhotoIds || [])],
    };
  }

  const orderItemRefs = Array.isArray(order.itemRefs)
    ? order.itemRefs.map((ref) => String(ref))
    : [];

  const resolution = resolveAuthorizedGuestPhotoIds({
    orderTenantId: order.tenantId,
    requestTenantId: tenantId,
    orderGuestLeadId: order.guestLeadId,
    requestGuestLeadId: guestLeadId,
    orderStatus: order.status,
    scopeType: order.scopeType,
    accessExpiresAt: order.accessExpiresAt,
    downloadCount: order.downloadCount,
    maxDownloads: order.maxDownloads,
    orderItemRefs,
    requestedPhotoIds: params.requestedPhotoIds,
    verifiedMatchedPhotoIds: params.verifiedMatchedPhotoIds,
  });

  if (!resolution.allowed || resolution.photoIds.length === 0) {
    return resolution;
  }

  const consumed = await prisma.guestPhotoOrder.updateMany({
    where: {
      id: order.id,
      tenantId,
      guestLeadId,
      status: 'PAID',
      downloadCount: order.downloadCount,
    },
    data: {
      downloadCount: { increment: 1 },
    },
  });

  if (consumed.count !== 1) {
    return {
      allowed: false,
      reason: 'Concurrent download detected or download quota exhausted.',
      photoIds: [],
      deniedPhotoIds: [...(params.requestedPhotoIds || [])],
    };
  }

  return {
    ...resolution,
    remainingDownloads: Math.max(0, order.maxDownloads - (order.downloadCount + 1)),
  };
}
