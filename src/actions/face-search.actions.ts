'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { RoleService } from '@/services/role.service';
import { canManageStorageSettings } from '@/lib/storage/storage-rbac';
import { canManagePaymentSettings } from '@/lib/payments/payment-rbac';
import {
  resolveEffectiveGuestDeliverySettings,
  validateGuestDeliveryOverrideInput,
  type GuestDeliveryMode,
} from '@/lib/payments/guest-payment-utils';
import { canManageGuestPortal } from '@/lib/portal/guest-portal-rbac';
import { getFaceSearchProvider } from '@/lib/ai/face-search-provider';
import { decryptData, encryptData } from '@/lib/security/encryption';
import { resolveActiveMatchTokenAction } from '@/lib/portal/guest-event-picker-utils';
import {
  buildFaceCollectionId,
  generateGuestMatchToken,
  hashMatchToken,
  inspectFaceImageBuffer,
  parseDataUrlToBuffer,
} from '@/lib/ai/face-search-utils';
import {
  createStorageAccessContext,
  fetchAssetBytesForIndexing,
  loadSelectionMediaAssets,
} from '@/services/ai/face-search-media.service';

export interface FaceSearchActionResult<T = undefined> {
  success: boolean;
  data?: T;
  error?: string;
  status?: string;
}

export interface SelectionFaceSearchStatusDTO {
  selectionId: string;
  providerConfigured: boolean;
  providerName: string;
  region: string;
  status: 'NOT_STARTED' | 'INDEXING' | 'READY' | 'ERROR' | 'DELETED';
  collectionId: string;
  indexedPhotoCount: number;
  indexedFaceCount: number;
  totalEligiblePhotos: number;
  taggedGuestsCount: number;
  lastIndexedAt: string | null;
  lastError: string | null;
  canManageGuestPricing: boolean;
  guestDeliveryModeOverride: GuestDeliveryMode | null;
  guestPhotoPricePaiseOverride: number | null;
  studioDefaultDeliveryMode: GuestDeliveryMode;
  studioDefaultPhotoPricePaise: number;
  effectiveDeliveryMode: GuestDeliveryMode;
  effectivePhotoPricePaise: number;
}

export interface IndexBatchResultDTO {
  selectionId: string;
  collectionId: string;
  processedCount: number;
  newlyIndexedPhotos: number;
  newlyIndexedFaces: number;
  skippedAlreadyIndexed: number;
  skippedUnsupported: number;
  webpNeedsConversionIds: string[];
  nextCursorOffset: number;
  totalEligiblePhotos: number;
  done: boolean;
  status: string;
}

async function authorizeFaceSearchStorageManager(): Promise<
  | { ok: true; tenantId: string; userId: string; canManageGuestPricing: boolean }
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
      select: { id: true, tenantId: true, role: true, isActive: true },
    }),
    prisma.userRole.findMany({
      where: {
        userId: sessionUser.id,
        user: isSuperAdmin ? { deletedAt: null } : { tenantId, deletedAt: null },
      },
      include: { role: { select: { name: true, isSystem: true } } },
    }),
    RoleService.getEffectivePermissions(sessionUser.id),
  ]);

  if (!dbUser) {
    return { ok: false, error: 'Unauthorized: Active studio user required.' };
  }

  const permInput = {
    sessionRole: sessionUser.role,
    dbUserRole: dbUser.role,
    tenantRoleNames: dbRoles.map((ur) => ur.role.name),
    isSystemRole: dbRoles.some((ur) => ur.role.isSystem),
    permissionModules: effectivePermissions.map((p) => p.module),
    isActiveUser: dbUser.isActive,
    sessionTenantId: tenantId,
    userTenantId: dbUser.tenantId,
  };

  const allowed = canManageStorageSettings(permInput);
  const canManageGuestPricing = canManagePaymentSettings(permInput);

  if (!allowed) {
    return {
      ok: false,
      error:
        'Forbidden: Only Studio Owners, Admins, or Storage Managers can index or delete event face data.',
    };
  }

  return { ok: true, tenantId, userId: dbUser.id, canManageGuestPricing };
}

async function authorizeGuestPricingManager(): Promise<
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
      select: { id: true, tenantId: true, role: true, isActive: true },
    }),
    prisma.userRole.findMany({
      where: {
        userId: sessionUser.id,
        user: isSuperAdmin ? { deletedAt: null } : { tenantId, deletedAt: null },
      },
      include: { role: { select: { name: true, isSystem: true } } },
    }),
    RoleService.getEffectivePermissions(sessionUser.id),
  ]);

  if (!dbUser) {
    return { ok: false, error: 'Unauthorized: Active studio user required.' };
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
        'Forbidden: Only Studio Owners, Admins, or Finance Managers can modify event guest pricing.',
    };
  }

  return { ok: true, tenantId, userId: dbUser.id };
}

export async function getSelectionFaceSearchStatusAction(
  selectionId: string
): Promise<FaceSearchActionResult<SelectionFaceSearchStatusDTO>> {
  try {
    const authCtx = await authorizeFaceSearchStorageManager();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const media = await loadSelectionMediaAssets(authCtx.tenantId, selectionId);
    if (!media) {
      return { success: false, error: 'Selection gallery not found for this studio.' };
    }

    const provider = getFaceSearchProvider();
    const [row, taggedGuestsCount, selectionRow, gatewayRow] = await Promise.all([
      prisma.faceSearchCollection.findFirst({
        where: {
          tenantId: authCtx.tenantId,
          selectionId,
        },
        select: {
          collectionId: true,
          status: true,
          indexedPhotoCount: true,
          indexedFaceCount: true,
          lastIndexedAt: true,
          lastError: true,
          provider: true,
          region: true,
        },
      }),
      prisma.guestLead.count({
        where: {
          tenantId: authCtx.tenantId,
          deletedAt: null,
          OR: [
            { selectionId },
            ...(media.selection.eventBookingId
              ? [{ bookingId: media.selection.eventBookingId }]
              : []),
          ],
        },
      }),
      prisma.clientSelection.findFirst({
        where: { id: selectionId, tenantId: authCtx.tenantId, deletedAt: null },
        select: {
          guestDeliveryModeOverride: true,
          guestPhotoPricePaiseOverride: true,
        },
      }),
      prisma.tenantPaymentGateway.findUnique({
        where: { tenantId: authCtx.tenantId },
        select: {
          guestDeliveryMode: true,
          defaultPhotoPricePaise: true,
        },
      }),
    ]);

    const effective = resolveEffectiveGuestDeliverySettings({
      studioGateway: gatewayRow,
      selectionOverride: selectionRow,
    });

    const collectionId =
      row?.collectionId ||
      buildFaceCollectionId({
        envPrefix: process.env.NODE_ENV === 'production' ? 'prod' : 'dev',
        tenantId: authCtx.tenantId,
        selectionId,
      });

    return {
      success: true,
      data: {
        selectionId,
        providerConfigured: provider.isConfigured(),
        providerName: row?.provider || provider.providerName,
        region: row?.region || provider.region,
        status: (row?.status as SelectionFaceSearchStatusDTO['status']) || 'NOT_STARTED',
        collectionId,
        indexedPhotoCount: row?.indexedPhotoCount ?? 0,
        indexedFaceCount: row?.indexedFaceCount ?? 0,
        totalEligiblePhotos: media.assets.length,
        taggedGuestsCount,
        lastIndexedAt: row?.lastIndexedAt ? row.lastIndexedAt.toISOString() : null,
        lastError: row?.lastError || null,
        canManageGuestPricing: authCtx.canManageGuestPricing,
        guestDeliveryModeOverride: effective.overrideMode,
        guestPhotoPricePaiseOverride: effective.overridePricePaise,
        studioDefaultDeliveryMode: effective.studioMode,
        studioDefaultPhotoPricePaise: effective.studioPricePaise,
        effectiveDeliveryMode: effective.effectiveDeliveryMode,
        effectivePhotoPricePaise: effective.effectivePhotoPricePaise,
      },
    };
  } catch (error) {
    console.error('[getSelectionFaceSearchStatusAction] Error:', error);
    return { success: false, error: 'Failed to inspect event face search status.' };
  }
}

export async function updateSelectionGuestDeliverySettingsAction(input: {
  selectionId: string;
  guestDeliveryModeOverride?: string | null;
  guestPhotoPricePaiseOverride?: number | null;
}): Promise<
  FaceSearchActionResult<{
    selectionId: string;
    guestDeliveryModeOverride: GuestDeliveryMode | null;
    guestPhotoPricePaiseOverride: number | null;
    effectiveDeliveryMode: GuestDeliveryMode;
    effectivePhotoPricePaise: number;
  }>
> {
  try {
    const authCtx = await authorizeGuestPricingManager();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const selectionId = String(input.selectionId || '').trim();
    if (!selectionId) {
      return { success: false, error: 'Selection ID is required.' };
    }

    const validated = validateGuestDeliveryOverrideInput({
      guestDeliveryModeOverride: input.guestDeliveryModeOverride,
      guestPhotoPricePaiseOverride: input.guestPhotoPricePaiseOverride,
    });

    if (!validated.ok) {
      return { success: false, error: validated.error };
    }

    const existingSelection = await prisma.clientSelection.findFirst({
      where: {
        id: selectionId,
        tenantId: authCtx.tenantId,
        deletedAt: null,
      },
      select: {
        id: true,
        eventBookingId: true,
      },
    });

    if (!existingSelection) {
      return { success: false, error: 'Event gallery was not found for this studio.' };
    }

    const [updatedSelection, gatewayRow] = await Promise.all([
      prisma.clientSelection.update({
        where: { id: existingSelection.id },
        data: {
          guestDeliveryModeOverride: validated.guestDeliveryModeOverride,
          guestPhotoPricePaiseOverride: validated.guestPhotoPricePaiseOverride,
        },
        select: {
          id: true,
          guestDeliveryModeOverride: true,
          guestPhotoPricePaiseOverride: true,
        },
      }),
      prisma.tenantPaymentGateway.findUnique({
        where: { tenantId: authCtx.tenantId },
        select: {
          guestDeliveryMode: true,
          defaultPhotoPricePaise: true,
        },
      }),
    ]);

    const effective = resolveEffectiveGuestDeliverySettings({
      studioGateway: gatewayRow,
      selectionOverride: updatedSelection,
    });

    revalidatePath('/operations/selections');
    revalidatePath('/operations/bookings');
    if (existingSelection.eventBookingId) {
      revalidatePath(`/operations/bookings/${existingSelection.eventBookingId}`);
    }

    return {
      success: true,
      data: {
        selectionId: updatedSelection.id,
        guestDeliveryModeOverride: effective.overrideMode,
        guestPhotoPricePaiseOverride: effective.overridePricePaise,
        effectiveDeliveryMode: effective.effectiveDeliveryMode,
        effectivePhotoPricePaise: effective.effectivePhotoPricePaise,
      },
    };
  } catch (error) {
    console.error('[updateSelectionGuestDeliverySettingsAction] Error:', error);
    return { success: false, error: 'Failed to update event guest pricing settings.' };
  }
}

export async function indexSelectionFacesBatchAction(input: {
  selectionId: string;
  cursorOffset?: number;
  batchSize?: number;
  browserJpegMap?: Record<string, string>;
}): Promise<FaceSearchActionResult<IndexBatchResultDTO>> {
  try {
    const authCtx = await authorizeFaceSearchStorageManager();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const provider = getFaceSearchProvider();
    if (!provider.isConfigured()) {
      return {
        success: false,
        status: 'NOT_CONFIGURED',
        error:
          'Face indexing requires AWS Rekognition credentials (AWS_REKOGNITION_ACCESS_KEY_ID / AWS_REKOGNITION_SECRET_ACCESS_KEY).',
      };
    }

    const media = await loadSelectionMediaAssets(authCtx.tenantId, input.selectionId);
    if (!media) {
      return { success: false, error: 'Selection gallery not found for this studio.' };
    }

    const cursorOffset = Math.max(0, Math.trunc(Number(input.cursorOffset || 0)));
    const batchSize = Math.min(8, Math.max(1, Math.trunc(Number(input.batchSize || 5))));

    const desiredCollectionId = buildFaceCollectionId({
      envPrefix: process.env.NODE_ENV === 'production' ? 'prod' : 'dev',
      tenantId: authCtx.tenantId,
      selectionId: media.selection.id,
    });

    const collectionRow = await prisma.faceSearchCollection.upsert({
      where: { selectionId: media.selection.id },
      create: {
        tenantId: authCtx.tenantId,
        selectionId: media.selection.id,
        eventBookingId: media.selection.eventBookingId,
        provider: provider.providerName,
        region: provider.region,
        collectionId: desiredCollectionId,
        status: 'INDEXING',
      },
      update: {
        tenantId: authCtx.tenantId,
        eventBookingId: media.selection.eventBookingId,
        provider: provider.providerName,
        region: provider.region,
        status: 'INDEXING',
        deletedAt: null,
        lastError: null,
      },
    });

    const ensured = await provider.ensureCollection(collectionRow.collectionId);
    if (!ensured.ok) {
      await prisma.faceSearchCollection.update({
        where: { id: collectionRow.id },
        data: { status: 'ERROR', lastError: ensured.error || 'Failed to create collection.' },
      });
      return {
        success: false,
        status: ensured.status,
        error: ensured.error || 'Failed to initialize AWS Rekognition collection.',
      };
    }

    const existingIndexed = await prisma.indexedFace.findMany({
      where: {
        collectionRowId: collectionRow.id,
        tenantId: authCtx.tenantId,
      },
      select: { photoId: true },
      distinct: ['photoId'],
    });
    const indexedPhotoSet = new Set(existingIndexed.map((r) => r.photoId));

    const batch = media.assets.slice(cursorOffset, cursorOffset + batchSize);
    const storageCtx = createStorageAccessContext(authCtx.tenantId);

    let newlyIndexedPhotos = 0;
    let newlyIndexedFaces = 0;
    let skippedAlreadyIndexed = 0;
    let skippedUnsupported = 0;
    const webpNeedsConversionIds: string[] = [];

    for (const asset of batch) {
      if (indexedPhotoSet.has(asset.photoId)) {
        skippedAlreadyIndexed++;
        continue;
      }

      let imageBytes: Buffer | null = null;

      const browserJpeg = input.browserJpegMap?.[asset.photoId];
      if (browserJpeg) {
        const parsedBrowser = parseDataUrlToBuffer(browserJpeg);
        if (parsedBrowser.ok) {
          imageBytes = parsedBrowser.buffer;
        }
      }

      if (!imageBytes) {
        imageBytes = await fetchAssetBytesForIndexing(storageCtx, asset);
      }

      const inspected = inspectFaceImageBuffer(imageBytes);
      if (inspected.isWebP) {
        webpNeedsConversionIds.push(asset.photoId);
        skippedUnsupported++;
        continue;
      }
      if (!inspected.supported || !imageBytes) {
        skippedUnsupported++;
        continue;
      }

      const indexResult = await provider.indexFaces({
        collectionId: collectionRow.collectionId,
        imageBytes,
        externalImageId: asset.photoId,
      });

      if (!indexResult.ok) {
        await prisma.faceSearchCollection.update({
          where: { id: collectionRow.id },
          data: { status: 'ERROR', lastError: indexResult.error || 'Face indexing batch failed.' },
        });
        return {
          success: false,
          error: indexResult.error || 'Face indexing failed mid-batch.',
        };
      }

      if (indexResult.faces.length > 0) {
        await prisma.indexedFace.createMany({
          data: indexResult.faces.map((face) => ({
            tenantId: authCtx.tenantId,
            collectionRowId: collectionRow.id,
            selectionId: media.selection.id,
            photoId: asset.photoId,
            photoSource: asset.photoSource,
            providerFaceId: face.providerFaceId,
            confidence: Number.isFinite(face.confidence) ? face.confidence : null,
          })),
          skipDuplicates: true,
        });
        newlyIndexedPhotos++;
        newlyIndexedFaces += indexResult.faces.length;
        indexedPhotoSet.add(asset.photoId);
      }
    }

    const nextCursorOffset = Math.min(media.assets.length, cursorOffset + batch.length);
    const done = nextCursorOffset >= media.assets.length;

    const [distinctPhotos, totalFaceCount] = await Promise.all([
      prisma.indexedFace.findMany({
        where: { collectionRowId: collectionRow.id },
        select: { photoId: true },
        distinct: ['photoId'],
      }),
      prisma.indexedFace.count({
        where: { collectionRowId: collectionRow.id },
      }),
    ]);

    const nextStatus = done ? 'READY' : 'INDEXING';
    await prisma.faceSearchCollection.update({
      where: { id: collectionRow.id },
      data: {
        status: nextStatus,
        indexedPhotoCount: distinctPhotos.length,
        indexedFaceCount: totalFaceCount,
        lastError: null,
        ...(done ? { lastIndexedAt: new Date() } : {}),
      },
    });

    if (done) {
      revalidatePath('/operations/selections');
      if (media.selection.eventBookingId) {
        revalidatePath(`/operations/bookings/${media.selection.eventBookingId}`);
      }
    }

    return {
      success: true,
      data: {
        selectionId: media.selection.id,
        collectionId: collectionRow.collectionId,
        processedCount: batch.length,
        newlyIndexedPhotos,
        newlyIndexedFaces,
        skippedAlreadyIndexed,
        skippedUnsupported,
        webpNeedsConversionIds,
        nextCursorOffset,
        totalEligiblePhotos: media.assets.length,
        done,
        status: nextStatus,
      },
    };
  } catch (error) {
    console.error('[indexSelectionFacesBatchAction] Error:', error);
    return { success: false, error: 'Failed to index selection faces batch.' };
  }
}

export async function deleteSelectionFaceIndexAction(
  selectionId: string
): Promise<FaceSearchActionResult<{ deleted: boolean }>> {
  try {
    const authCtx = await authorizeFaceSearchStorageManager();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const row = await prisma.faceSearchCollection.findFirst({
      where: {
        tenantId: authCtx.tenantId,
        selectionId,
      },
      select: {
        id: true,
        collectionId: true,
        eventBookingId: true,
      },
    });

    if (!row) {
      return { success: true, data: { deleted: true } };
    }

    const provider = getFaceSearchProvider();
    if (provider.isConfigured()) {
      const delRes = await provider.deleteCollection(row.collectionId);
      if (!delRes.ok) {
        return {
          success: false,
          error: delRes.error || 'Failed to remove remote face collection.',
        };
      }
    }

    // Remove IndexedFace vectors & GuestPhotoMatch pointers for DPDP hygiene while keeping GuestPhotoOrder intact
    await prisma.$transaction([
      prisma.indexedFace.deleteMany({
        where: { collectionRowId: row.id, tenantId: authCtx.tenantId },
      }),
      prisma.guestPhotoMatch.deleteMany({
        where: { selectionId, tenantId: authCtx.tenantId },
      }),
      prisma.faceSearchCollection.update({
        where: { id: row.id },
        data: {
          status: 'DELETED',
          indexedPhotoCount: 0,
          indexedFaceCount: 0,
          lastError: null,
          deletedAt: new Date(),
        },
      }),
    ]);

    revalidatePath('/operations/selections');
    revalidatePath('/dashboard/marketing');
    if (row.eventBookingId) {
      revalidatePath(`/operations/bookings/${row.eventBookingId}`);
    }

    return { success: true, data: { deleted: true } };
  } catch (error) {
    console.error('[deleteSelectionFaceIndexAction] Error:', error);
    return { success: false, error: 'Failed to delete face search index.' };
  }
}

function getMatchBaseOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    'https://pratima-erp.vercel.app'
  )
    .trim()
    .replace(/\/+$/, '');
}

async function authorizeGuestMatchLinkCaller(): Promise<
  | { ok: true; tenantId: string }
  | { ok: false; error: string }
> {
  const session = await auth();
  const sessionUser = session?.user as
    | { id?: string; tenantId?: string; role?: string }
    | undefined;

  if (!sessionUser?.id || !sessionUser?.tenantId) {
    return { ok: false, error: 'Unauthorized: Studio session required.' };
  }

  const tenantId = sessionUser.tenantId;
  const isSuperAdmin = sessionUser.role === 'SUPER_ADMIN';

  const [dbUser, dbRoles, effectivePermissions] = await Promise.all([
    prisma.user.findFirst({
      where: isSuperAdmin
        ? { id: sessionUser.id, deletedAt: null, isActive: true }
        : { id: sessionUser.id, tenantId, deletedAt: null, isActive: true },
      select: { id: true, tenantId: true, role: true, isActive: true },
    }),
    prisma.userRole.findMany({
      where: {
        userId: sessionUser.id,
        user: isSuperAdmin ? { deletedAt: null } : { tenantId, deletedAt: null },
      },
      include: { role: { select: { name: true, isSystem: true } } },
    }),
    RoleService.getEffectivePermissions(sessionUser.id),
  ]);

  const allowed =
    Boolean(dbUser) &&
    canManageGuestPortal({
      sessionRole: sessionUser.role,
      dbUserRole: dbUser?.role,
      tenantRoleNames: dbRoles.map((ur) => ur.role.name),
      isSystemRole: dbRoles.some((ur) => ur.role.isSystem),
      permissionModules: effectivePermissions.map((p) => p.module),
      isActiveUser: Boolean(dbUser?.isActive),
      sessionTenantId: tenantId,
      userTenantId: dbUser?.tenantId || null,
    });

  if (!allowed) {
    return {
      ok: false,
      error: 'Forbidden: You do not have permission to generate guest match links.',
    };
  }

  return { ok: true, tenantId };
}

/**
 * Resends the guest's existing active `/guest/match/[token]` URL without invalidating
 * previously shared/bookmarked links. Falls back to generating a fresh token only if missing or expired.
 */
export async function getOrResendGuestMatchLinkAction(guestLeadId: string): Promise<
  FaceSearchActionResult<{
    matchUrl: string;
    expiresAt: string;
    guestName: string;
    whatsappNumber: string;
    mode: 'RESEND' | 'ROTATE';
    photoReadyNotifiedAt: string;
  }>
> {
  try {
    const authCtx = await authorizeGuestMatchLinkCaller();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const lead = await prisma.guestLead.findFirst({
      where: {
        id: guestLeadId,
        tenantId: authCtx.tenantId,
        deletedAt: null,
      },
      select: {
        id: true,
        guestName: true,
        whatsappNumber: true,
        matchTokenHash: true,
        encryptedMatchToken: true,
        matchTokenExpiresAt: true,
      },
    });

    if (!lead) {
      return { success: false, error: 'Guest registration record not found for this studio.' };
    }

    const decision = resolveActiveMatchTokenAction({
      storedHash: lead.matchTokenHash,
      encryptedToken: lead.encryptedMatchToken,
      expiresAt: lead.matchTokenExpiresAt,
    });

    let rawToken: string | null = null;
    let mode: 'RESEND' | 'ROTATE' = decision.mode;
    let expiresAt = lead.matchTokenExpiresAt || new Date(Date.now() + 180 * 86_400_000);

    if (mode === 'RESEND' && lead.encryptedMatchToken) {
      try {
        const decrypted = decryptData(lead.encryptedMatchToken);
        if (decrypted && hashMatchToken(decrypted) === lead.matchTokenHash) {
          rawToken = decrypted;
        }
      } catch {
        rawToken = null;
      }
    }

    const now = new Date();
    if (!rawToken) {
      mode = 'ROTATE';
      rawToken = generateGuestMatchToken();
      expiresAt = new Date(Date.now() + 180 * 86_400_000);
      await prisma.guestLead.update({
        where: { id: lead.id },
        data: {
          matchTokenHash: hashMatchToken(rawToken),
          encryptedMatchToken: encryptData(rawToken),
          matchTokenExpiresAt: expiresAt,
          photoReadyNotifiedAt: now,
        },
      });
    } else {
      await prisma.guestLead.update({
        where: { id: lead.id },
        data: {
          photoReadyNotifiedAt: now,
        },
      });
    }

    revalidatePath('/dashboard/marketing');

    return {
      success: true,
      data: {
        matchUrl: `${getMatchBaseOrigin()}/guest/match/${encodeURIComponent(rawToken)}`,
        expiresAt: expiresAt.toISOString(),
        guestName: lead.guestName,
        whatsappNumber: lead.whatsappNumber,
        mode,
        photoReadyNotifiedAt: now.toISOString(),
      },
    };
  } catch (error) {
    console.error('[getOrResendGuestMatchLinkAction] Error:', error);
    return { success: false, error: 'Failed to prepare guest match link.' };
  }
}

export async function rotateGuestMatchLinkAction(guestLeadId: string): Promise<
  FaceSearchActionResult<{
    matchUrl: string;
    expiresAt: string;
    guestName: string;
    whatsappNumber: string;
    photoReadyNotifiedAt: string;
  }>
> {
  try {
    const authCtx = await authorizeGuestMatchLinkCaller();
    if (!authCtx.ok) {
      return { success: false, error: authCtx.error };
    }

    const lead = await prisma.guestLead.findFirst({
      where: {
        id: guestLeadId,
        tenantId: authCtx.tenantId,
        deletedAt: null,
      },
      select: {
        id: true,
        guestName: true,
        whatsappNumber: true,
      },
    });

    if (!lead) {
      return { success: false, error: 'Guest registration record not found for this studio.' };
    }

    const rawToken = generateGuestMatchToken();
    const tokenHash = hashMatchToken(rawToken);
    const encryptedMatchToken = encryptData(rawToken);
    const now = new Date();
    const expiresAt = new Date(Date.now() + 180 * 86_400_000);

    await prisma.guestLead.update({
      where: { id: lead.id },
      data: {
        matchTokenHash: tokenHash,
        encryptedMatchToken,
        matchTokenExpiresAt: expiresAt,
        photoReadyNotifiedAt: now,
      },
    });

    revalidatePath('/dashboard/marketing');

    return {
      success: true,
      data: {
        matchUrl: `${getMatchBaseOrigin()}/guest/match/${encodeURIComponent(rawToken)}`,
        expiresAt: expiresAt.toISOString(),
        guestName: lead.guestName,
        whatsappNumber: lead.whatsappNumber,
        photoReadyNotifiedAt: now.toISOString(),
      },
    };
  } catch (error) {
    console.error('[rotateGuestMatchLinkAction] Error:', error);
    return { success: false, error: 'Failed to generate guest match link.' };
  }
}
