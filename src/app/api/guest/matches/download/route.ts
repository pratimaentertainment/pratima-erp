import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  GUEST_ORDER_SCOPE,
  canDeliverGuestAssetVariant,
  resolveAuthorizedGuestPhotoIds,
  resolveEffectiveGuestDeliverySettings,
  timingSafeTokenHashEquals,
} from '@/lib/payments/guest-payment-utils';
import {
  authenticateGuestByMatchToken,
  createStorageAccessContext,
  loadSelectionMediaAssets,
  resolveGuestDownloadDelivery,
} from '@/services/ai/face-search-media.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const downloadRequestSchema = z.object({
  matchToken: z.string().trim().min(16).max(256),
  photoId: z.string().uuid('Invalid photo identifier'),
  variant: z.enum(['watermarked', 'preview', 'original']),
  orderId: z.string().trim().optional().nullable(),
  orderAccessToken: z.string().trim().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    const parsed = downloadRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: 'INVALID_REQUEST',
          error: parsed.error.issues[0]?.message || 'Invalid download request.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { matchToken, photoId, variant, orderId, orderAccessToken } = parsed.data;

    const authRes = await authenticateGuestByMatchToken(matchToken);
    if (!authRes.ok) {
      return NextResponse.json(
        { success: false, code: 'UNAUTHORIZED', error: authRes.error },
        { status: authRes.status, headers: NO_STORE_HEADERS }
      );
    }
    const { lead } = authRes;

    // Strictly verify THIS photo exists in THIS guest's GuestPhotoMatch rows
    const guestMatches = await prisma.guestPhotoMatch.findMany({
      where: {
        tenantId: lead.tenantId,
        guestLeadId: lead.id,
      },
      select: {
        photoId: true,
        selectionId: true,
      },
    });

    const targetMatch = guestMatches.find((m) => m.photoId === photoId);
    if (!targetMatch) {
      return NextResponse.json(
        {
          success: false,
          code: 'FORBIDDEN_PHOTO',
          error: 'Access denied: photo is not matched to this guest.',
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const [gateway, selectionOverride, loadedSelection] = await Promise.all([
      prisma.tenantPaymentGateway.findUnique({
        where: { tenantId: lead.tenantId },
        select: { guestDeliveryMode: true, defaultPhotoPricePaise: true },
      }),
      prisma.clientSelection.findFirst({
        where: { id: targetMatch.selectionId, tenantId: lead.tenantId, deletedAt: null },
        select: { guestDeliveryModeOverride: true, guestPhotoPricePaiseOverride: true },
      }),
      loadSelectionMediaAssets(lead.tenantId, targetMatch.selectionId),
    ]);

    const effectiveDelivery = resolveEffectiveGuestDeliverySettings({
      studioGateway: gateway,
      selectionOverride,
    });
    const deliveryMode = effectiveDelivery.effectiveDeliveryMode;
    const asset = loadedSelection?.assets.find((a) => a.photoId === photoId);
    if (!asset) {
      return NextResponse.json(
        { success: false, code: 'ASSET_NOT_FOUND', error: 'Photo asset is no longer available.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const storageCtx = createStorageAccessContext(lead.tenantId);

    if (variant === 'watermarked') {
      if (
        !canDeliverGuestAssetVariant({
          guestDeliveryMode: deliveryMode,
          isPaidAndEntitledForThisPhoto: false,
          variant: 'watermarked',
        })
      ) {
        return NextResponse.json(
          { success: false, code: 'FORBIDDEN', error: 'Watermarked download unavailable.' },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      const delivery = await resolveGuestDownloadDelivery(storageCtx, asset, 'watermarked', {
        selectionId: targetMatch.selectionId,
        isPaidAndEntitledForThisPhoto: false,
      });
      if (!delivery.ok) {
        return NextResponse.json(
          { success: false, code: delivery.code, error: delivery.error },
          { status: delivery.status, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          success: true,
          downloadUrl: delivery.downloadUrl,
          fileName: delivery.fileName,
          providerKind: delivery.providerKind,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // High-res clean preview / original path
    if (deliveryMode === 'FREE_WATERMARKED') {
      return NextResponse.json(
        {
          success: false,
          code: 'WATERMARK_ONLY',
          error: 'Studio has enabled watermarked previews only for this event.',
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (deliveryMode === 'FREE_ALL') {
      if (
        !canDeliverGuestAssetVariant({
          guestDeliveryMode: 'FREE_ALL',
          isPaidAndEntitledForThisPhoto: false,
          variant,
        })
      ) {
        return NextResponse.json(
          { success: false, code: 'FORBIDDEN', error: 'Download denied.' },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      const delivery = await resolveGuestDownloadDelivery(storageCtx, asset, variant, {
        selectionId: targetMatch.selectionId,
        isPaidAndEntitledForThisPhoto: false,
      });
      if (!delivery.ok) {
        return NextResponse.json(
          { success: false, code: delivery.code, error: delivery.error },
          { status: delivery.status, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          success: true,
          downloadUrl: delivery.downloadUrl,
          fileName: delivery.fileName,
          providerKind: delivery.providerKind,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // PAID_UNLOCK: require a PAID, unexpired, quota-available GuestPhotoOrder belonging to THIS guest + photoId
    const paidOrders = await prisma.guestPhotoOrder.findMany({
      where: {
        tenantId: lead.tenantId,
        guestLeadId: lead.id,
        status: 'PAID',
        scopeType: GUEST_ORDER_SCOPE,
        ...(orderId ? { id: orderId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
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

    const verifiedMatchedPhotoIds = guestMatches.map((m) => m.photoId);
    let entitledOrder: (typeof paidOrders)[number] | null = null;
    let lastRejectionReason = 'Purchase required to unlock high-resolution download.';

    for (const candidate of paidOrders) {
      if (orderAccessToken && !timingSafeTokenHashEquals(orderAccessToken, candidate.accessTokenHash)) {
        lastRejectionReason = 'Invalid order download unlock token.';
        continue;
      }

      const refs = Array.isArray(candidate.itemRefs) ? candidate.itemRefs.map(String) : [];
      const authCheck = resolveAuthorizedGuestPhotoIds({
        orderTenantId: candidate.tenantId,
        requestTenantId: lead.tenantId,
        orderGuestLeadId: candidate.guestLeadId,
        requestGuestLeadId: lead.id,
        orderStatus: candidate.status,
        scopeType: candidate.scopeType,
        accessExpiresAt: candidate.accessExpiresAt,
        downloadCount: candidate.downloadCount,
        maxDownloads: candidate.maxDownloads,
        orderItemRefs: refs,
        requestedPhotoIds: [photoId],
        verifiedMatchedPhotoIds,
      });

      if (authCheck.allowed && authCheck.photoIds.includes(photoId)) {
        entitledOrder = candidate;
        break;
      } else if (authCheck.reason) {
        lastRejectionReason = authCheck.reason;
      }
    }

    if (!entitledOrder) {
      return NextResponse.json(
        {
          success: false,
          code: 'PAYMENT_REQUIRED',
          error: lastRejectionReason,
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (
      !canDeliverGuestAssetVariant({
        guestDeliveryMode: 'PAID_UNLOCK',
        isPaidAndEntitledForThisPhoto: true,
        variant,
      })
    ) {
      return NextResponse.json(
        { success: false, code: 'PAYMENT_REQUIRED', error: 'Photo is not unlocked.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    // Resolve signed URL or GATEWAY_REQUIRED BEFORE incrementing quota so failed gateways do not burn quota
    const delivery = await resolveGuestDownloadDelivery(storageCtx, asset, variant);
    if (!delivery.ok) {
      return NextResponse.json(
        { success: false, code: delivery.code, error: delivery.error },
        { status: delivery.status, headers: NO_STORE_HEADERS }
      );
    }

    // Atomic CAS quota increment scoped strictly to this tenant, guest & order
    const consumed = await prisma.guestPhotoOrder.updateMany({
      where: {
        id: entitledOrder.id,
        tenantId: lead.tenantId,
        guestLeadId: lead.id,
        status: 'PAID',
        downloadCount: entitledOrder.downloadCount,
      },
      data: {
        downloadCount: { increment: 1 },
      },
    });

    if (consumed.count !== 1) {
      return NextResponse.json(
        {
          success: false,
          code: 'QUOTA_EXHAUSTED',
          error: 'Download quota exceeded or concurrent download detected. Please refresh.',
        },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        downloadUrl: delivery.downloadUrl,
        fileName: delivery.fileName,
        providerKind: delivery.providerKind,
        remainingDownloads: Math.max(
          0,
          entitledOrder.maxDownloads - (entitledOrder.downloadCount + 1)
        ),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('[/api/guest/matches/download] Error:', error);
    return NextResponse.json(
      { success: false, code: 'INTERNAL_ERROR', error: 'Failed to prepare photo download.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
