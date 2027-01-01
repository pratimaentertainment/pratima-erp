import { prisma } from '@/lib/prisma';
import { decryptData } from '@/lib/security/encryption';
import { sanitizeUniqueItemRefs } from '@/lib/payments/guest-payment-utils';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DecryptedTenantPaymentGateway {
  id: string;
  tenantId: string;
  guestDeliveryMode: string;
  manualUpiEnabled: boolean;
  razorpayEnabled: boolean;
  razorpayMode: string;
  razorpayKeyId: string | null;
  keySecret: string | null;
  webhookSecret: string | null;
  clientPaymentsRazorpayEnabled: boolean;
  clientPaymentsFeeNote: string | null;
  defaultPhotoPricePaise: number;
  maxDownloadsPerOrder: number;
  accessExpiryDays: number;
}

/**
 * Server-only loader returning tenant BYOP Razorpay secrets decrypted in memory.
 * NEVER return keySecret or webhookSecret to browser clients or logs.
 */
export async function getDecryptedTenantGateway(
  tenantId: string
): Promise<DecryptedTenantPaymentGateway | null> {
  if (!tenantId) return null;

  const row = await prisma.tenantPaymentGateway.findUnique({
    where: { tenantId },
  });

  if (!row) return null;

  let keySecret: string | null = null;
  let webhookSecret: string | null = null;

  if (row.encryptedKeySecret) {
    keySecret = decryptData(row.encryptedKeySecret);
  }
  if (row.encryptedWebhookSecret) {
    webhookSecret = decryptData(row.encryptedWebhookSecret);
  }

  return {
    id: row.id,
    tenantId: row.tenantId,
    guestDeliveryMode: row.guestDeliveryMode,
    manualUpiEnabled: row.manualUpiEnabled,
    razorpayEnabled: row.razorpayEnabled,
    razorpayMode: row.razorpayMode,
    razorpayKeyId: row.razorpayKeyId,
    keySecret,
    webhookSecret,
    clientPaymentsRazorpayEnabled: Boolean(row.clientPaymentsRazorpayEnabled),
    clientPaymentsFeeNote: row.clientPaymentsFeeNote || null,
    defaultPhotoPricePaise: row.defaultPhotoPricePaise,
    maxDownloadsPerOrder: row.maxDownloadsPerOrder,
    accessExpiryDays: row.accessExpiryDays,
  };
}

/**
 * Creates a Razorpay Order directly on the studio owner's own Razorpay merchant account
 * using native fetch + HTTP Basic Auth (zero platform billing coupling).
 */
export async function createTenantRazorpayOrder(params: {
  keyId: string;
  keySecret: string;
  amountPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string; receipt?: string; status?: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const basicAuth = Buffer.from(
      `${params.keyId.trim()}:${params.keySecret.trim()}`,
      'utf8'
    ).toString('base64');

    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: params.amountPaise,
        currency: params.currency || 'INR',
        receipt: params.receipt.slice(0, 40),
        notes: params.notes || {},
      }),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => null)) as any;
    if (!response.ok || !data?.id) {
      const msg = data?.error?.description || `Razorpay order creation failed (${response.status}).`;
      throw new Error(msg);
    }

    return {
      id: String(data.id),
      amount: Number(data.amount),
      currency: String(data.currency || 'INR'),
      receipt: data.receipt,
      status: data.status,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function validateGuestOrderItemRefs(params: {
  tenantId: string;
  guestLeadId: string;
  eventBookingId?: string | null;
  selectionId?: string | null;
  rawItemRefs: unknown[];
}): Promise<
  | {
      ok: true;
      verifiedRefs: string[];
      guestLeadId: string;
      authoritativeSelectionId: string | null;
    }
  | { ok: false; status: number; error: string; code?: string }
> {
  if (!UUID_REGEX.test(params.tenantId) || !UUID_REGEX.test(params.guestLeadId)) {
    return { ok: false, status: 400, error: 'Invalid tenant or guest identifier.' };
  }

  let candidateRefs: string[];
  try {
    candidateRefs = sanitizeUniqueItemRefs(params.rawItemRefs);
  } catch (err: any) {
    return { ok: false, status: 400, error: err?.message || 'Invalid photo references.' };
  }

  for (const ref of candidateRefs) {
    if (!UUID_REGEX.test(ref)) {
      return { ok: false, status: 400, error: 'Invalid photo reference UUID format.' };
    }
  }

  const guestLead = await prisma.guestLead.findFirst({
    where: {
      id: params.guestLeadId,
      tenantId: params.tenantId,
      deletedAt: null,
    },
    select: {
      id: true,
      bookingId: true,
      selectionId: true,
    },
  });

  if (!guestLead) {
    return { ok: false, status: 404, error: 'Guest registration record not found for this studio.' };
  }

  if (
    params.eventBookingId &&
    guestLead.bookingId &&
    guestLead.bookingId !== params.eventBookingId
  ) {
    return {
      ok: false,
      status: 403,
      error: 'Guest registration is bound to a different event booking.',
    };
  }

  if (params.selectionId) {
    if (!UUID_REGEX.test(params.selectionId)) {
      return { ok: false, status: 400, error: 'Invalid selection gallery identifier.' };
    }
    const board = await prisma.clientSelection.findFirst({
      where: {
        id: params.selectionId,
        tenantId: params.tenantId,
        deletedAt: null,
        ...(params.eventBookingId ? { eventBookingId: params.eventBookingId } : {}),
      },
      select: { id: true },
    });
    if (!board) {
      return { ok: false, status: 404, error: 'Scoped gallery was not found for this studio.' };
    }
  }

  const [guestPhotoMatches, storageMatches, photoMatches, selectionItemMatches] = await Promise.all([
    prisma.guestPhotoMatch.findMany({
      where: {
        tenantId: params.tenantId,
        guestLeadId: guestLead.id,
        ...(params.selectionId ? { selectionId: params.selectionId } : {}),
        photoId: { in: candidateRefs },
      },
      select: { photoId: true, selectionId: true },
    }),
    prisma.storageRecord.findMany({
      where: {
        id: { in: candidateRefs },
        tenantId: params.tenantId,
        deletedAt: null,
        ...(params.eventBookingId ? { eventBookingId: params.eventBookingId } : {}),
        ...(params.selectionId
          ? {
              selectionItems: {
                some: {
                  selectionId: params.selectionId,
                  tenantId: params.tenantId,
                },
              },
            }
          : {}),
      },
      select: { id: true },
    }),
    prisma.galleryPhoto.findMany({
      where: {
        id: { in: candidateRefs },
        tenantId: params.tenantId,
        ...(params.selectionId || params.eventBookingId
          ? {
              folder: {
                ...(params.selectionId ? { selectionId: params.selectionId } : {}),
                ...(params.eventBookingId ? { eventBookingId: params.eventBookingId } : {}),
              },
            }
          : {}),
      },
      select: { id: true },
    }),
    prisma.selectionItem.findMany({
      where: {
        id: { in: candidateRefs },
        tenantId: params.tenantId,
        ...(params.selectionId ? { selectionId: params.selectionId } : {}),
        ...(params.eventBookingId
          ? {
              selection: {
                eventBookingId: params.eventBookingId,
                deletedAt: null,
              },
            }
          : {}),
      },
      select: { id: true },
    }),
  ]);

  // Strict per-guest face-match entitlement check: fail closed unless EVERY requested photo
  // belongs to this exact guest's verified GuestPhotoMatch set.
  const guestMatchedSet = new Set(guestPhotoMatches.map((m) => m.photoId));
  for (const ref of candidateRefs) {
    if (!guestMatchedSet.has(ref)) {
      return {
        ok: false,
        status: 403,
        error:
          'Strict isolation check failed: you may only order photos that matched your own face search.',
      };
    }
  }

  const verifiedSet = new Set<string>([
    ...storageMatches.map((r) => r.id),
    ...photoMatches.map((r) => r.id),
    ...selectionItemMatches.map((r) => r.id),
  ]);

  for (const ref of candidateRefs) {
    if (!verifiedSet.has(ref)) {
      return {
        ok: false,
        status: 403,
        error: 'One or more requested photos do not belong to this studio or scoped gallery.',
      };
    }
  }

  const distinctSelectionIds = Array.from(
    new Set(guestPhotoMatches.map((m) => m.selectionId).filter(Boolean))
  );
  if (distinctSelectionIds.length > 1) {
    return {
      ok: false,
      status: 400,
      code: 'SINGLE_EVENT_PER_ORDER',
      error: 'Photos from multiple events cannot be combined into a single order. Please pay per event.',
    };
  }

  const authoritativeSelectionId = distinctSelectionIds[0] || guestLead.selectionId || null;

  return {
    ok: true,
    verifiedRefs: candidateRefs,
    guestLeadId: guestLead.id,
    authoritativeSelectionId,
  };
}
