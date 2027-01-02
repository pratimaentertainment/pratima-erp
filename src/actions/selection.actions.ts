'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import {
  SelectionStatus,
  SelectionItemStatus,
  StorageProvider,
  PostProductionStatus,
  TaskStatus,
  WorkflowType,
  JourneyStatus,
  Prisma,
} from '@prisma/client';
import { serializePrisma } from '@/lib/serialize';
import { z } from 'zod';
import { getDecryptedStorageCredentialsInternal } from '@/actions/storage.actions';
import {
  extractGoogleDriveId,
  batchDeleteDriveAssets,
  deleteDriveFolder,
  getGoogleDriveClient,
  setDriveFolderAnyoneAccess,
} from '@/services/storage/google-drive.service';
import { S3Client, DeleteObjectsCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { decryptData } from '@/lib/security/encryption';
import { RoleService } from '@/services/role.service';
import { canManageStorageSettings, normalizeStorageRoleKey } from '@/lib/storage/storage-rbac';
import {
  canExposeCleanPreview,
  canExposeOriginalDriveFolder,
} from '@/lib/storage/derivative-utils';
import {
  buildDriveDirectDownloadUrl,
  extractDriveFileIdPure,
  isLegacyPlaceholderOrBrokenUrl,
  isValidDriveFileId,
  sanitizeDownloadFilename,
} from '@/lib/storage/download-utils';
import {
  buildStreamGatewayDownloadUrl,
  isDriveStreamGatewayConfigured,
  normalizeStreamGatewayUrl,
  resolveStreamGatewaySecret,
  signStreamTicket,
} from '@/lib/storage/stream-ticket';
import {
  loadDriveSelectionGateAndAssets,
  sliceDriveBatch,
} from '@/lib/storage/selection-drive-manifest';
import {
  DEFAULT_SELECTION_COOKIE_TTL_MS,
  MAX_PIN_FAILED_ATTEMPTS,
  buildSignedSelectionUnlockCookieValue,
  canSelectMorePhotos,
  chunkArray,
  evaluatePinAttemptLock,
  generateRandomSelectionPin,
  getSelectionUnlockCookieName,
  hashSelectionPinDigest,
  neutralizeCsvCell,
  resolveSelectionCookieSecret,
  timingSafePinEquals,
  verifySignedSelectionUnlockCookieValue,
} from '@/lib/storage/selection-safety-utils';

const PERMITTED_SELECTION_ROLES = new Set([
  'SUPER_ADMIN',
  'TENANT_OWNER',
  'STUDIO_OWNER',
  'OWNER',
  'TENANT_ADMIN',
  'ADMIN',
  'STUDIO_MANAGER',
  'OPERATIONS_MANAGER',
  'OPERATION_MANAGER',
  'PROJECT_MANAGER',
  'MANAGER',
  'PRODUCER',
  'COORDINATOR',
]);

const PERMITTED_SELECTION_MODULES = new Set([
  'projects',
  'operations',
  'selections',
  'client_proofing',
  'bookings',
  'customers',
  'post_production',
  'settings',
  'storage',
]);

/**
 * Verifies an active, tenant-matched database user session for studio read queries.
 */
async function validateSession() {
  const session = await auth();
  const user = session?.user as { id?: string; tenantId?: string; role?: string } | undefined;
  if (!user?.id || !user?.tenantId) {
    throw new Error('Unauthorized: No active tenant session found.');
  }
  const dbUser = await prisma.user.findFirst({
    where:
      user.role === 'SUPER_ADMIN'
        ? { id: user.id, deletedAt: null, isActive: true }
        : { id: user.id, tenantId: user.tenantId, deletedAt: null, isActive: true },
    select: { id: true, tenantId: true },
  });
  if (!dbUser) {
    throw new Error('Unauthorized: Active studio staff account required.');
  }
  return {
    tenantId: user.tenantId as string,
    userId: dbUser.id,
  };
}

/**
 * Strict DB-verified RBAC guard for studio selection board mutations & cloud storage purge.
 */
async function authorizeSelectionAdmin(options?: { requireStorageAdmin?: boolean }) {
  const session = await auth();
  const sessionUser = session?.user as { id?: string; tenantId?: string; role?: string } | undefined;

  if (!sessionUser?.id || !sessionUser?.tenantId) {
    throw new Error('Unauthorized: Active tenant session required.');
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

  if (!dbUser || !dbUser.isActive) {
    throw new Error('Unauthorized: Active studio staff account required.');
  }

  if (!isSuperAdmin && dbUser.tenantId !== tenantId) {
    throw new Error('Unauthorized: Tenant mismatch.');
  }

  const hasStorageAdmin = canManageStorageSettings({
    sessionRole: sessionUser.role,
    dbUserRole: dbUser.role,
    tenantRoleNames: dbRoles.map((ur) => ur.role.name),
    isSystemRole: dbRoles.some((ur) => ur.role.isSystem),
    permissionModules: effectivePermissions.map((p) => p.module),
    isActiveUser: dbUser.isActive,
    sessionTenantId: tenantId,
    userTenantId: dbUser.tenantId,
  });

  if (options?.requireStorageAdmin) {
    if (!hasStorageAdmin) {
      throw new Error('Permission denied: Only studio owners or storage admins can perform this action.');
    }
    return { tenantId, userId: dbUser.id };
  }

  if (hasStorageAdmin) {
    return { tenantId, userId: dbUser.id };
  }

  const hasRoleAccess =
    PERMITTED_SELECTION_ROLES.has(normalizeStorageRoleKey(sessionUser.role)) ||
    PERMITTED_SELECTION_ROLES.has(normalizeStorageRoleKey(dbUser.role)) ||
    dbRoles.some((ur) => PERMITTED_SELECTION_ROLES.has(normalizeStorageRoleKey(ur.role.name)));

  const hasModuleAccess = effectivePermissions.some((p) =>
    PERMITTED_SELECTION_MODULES.has(String(p.module || '').trim().toLowerCase())
  );

  if (!hasRoleAccess && !hasModuleAccess) {
    throw new Error('Permission denied: Studio selection management role or module access required.');
  }

  return { tenantId, userId: dbUser.id };
}

/**
 * Verifies public board PIN either via signed HttpOnly unlock cookie or timing-safe PIN check
 * with DB-backed brute-force lockout (`5` failures -> `15` min cooldown).
 */
async function verifyPublicBoardPinAccess(
  board: {
    id: string;
    tenantId: string;
    pinCode: string | null;
    pinFailedAttempts?: number | null;
    pinLockedUntil?: Date | null;
  },
  providedPin?: string | null,
  options?: { setCookieOnSuccess?: boolean }
): Promise<{
  ok: boolean;
  missingPin?: boolean;
  locked?: boolean;
  error?: string;
}> {
  const storedPin = typeof board.pinCode === 'string' ? board.pinCode.trim() : '';
  if (!storedPin) {
    return { ok: true };
  }

  const secret = resolveSelectionCookieSecret(process.env);
  const pinDigest = hashSelectionPinDigest(storedPin);
  const cookieName = getSelectionUnlockCookieName(board.id);

  // 1. Check existing signed HttpOnly unlock cookie first
  if (secret) {
    try {
      const cookieStore = await cookies();
      const existingCookie = cookieStore.get(cookieName)?.value;
      if (existingCookie) {
        const check = verifySignedSelectionUnlockCookieValue(existingCookie, {
          selectionId: board.id,
          tenantId: board.tenantId,
          pinDigest,
          secret,
        });
        if (check.valid) {
          return { ok: true };
        }
      }
    } catch {
      // Ignore outside HTTP request context (unit/CLI invocations)
    }
  }

  const cleanInput = typeof providedPin === 'string' ? providedPin.trim() : '';
  if (!cleanInput) {
    return { ok: false, missingPin: true, error: 'PIN code is required to access this gallery.' };
  }

  const lockState = evaluatePinAttemptLock({
    failedAttempts: board.pinFailedAttempts ?? 0,
    lockedUntil: board.pinLockedUntil ?? null,
  });

  if (lockState.isLocked) {
    const mins = Math.max(1, Math.ceil(lockState.remainingMs / 60000));
    return {
      ok: false,
      locked: true,
      error: `Too many incorrect PIN attempts. Please wait ${mins} minute(s) before trying again.`,
    };
  }

  if (!timingSafePinEquals(cleanInput, storedPin)) {
    await prisma.clientSelection
      .update({
        where: { id: board.id },
        data: {
          pinFailedAttempts: lockState.nextFailedAttempts,
          pinLockedUntil: lockState.nextLockedUntil,
        },
      })
      .catch((err) => console.warn('[SELECTION_PIN_LOCK_UPDATE_WARN]', err));

    if (lockState.nextLockedUntil) {
      return {
        ok: false,
        locked: true,
        error: 'Too many incorrect PIN attempts. Gallery PIN access temporarily locked for 15 minutes.',
      };
    }

    const attemptsRemaining = Math.max(0, MAX_PIN_FAILED_ATTEMPTS - lockState.nextFailedAttempts);
    return {
      ok: false,
      error: `Incorrect PIN code entered. ${attemptsRemaining} attempt(s) remaining before temporary cooldown.`,
    };
  }

  if ((board.pinFailedAttempts ?? 0) > 0 || board.pinLockedUntil) {
    await prisma.clientSelection
      .update({
        where: { id: board.id },
        data: {
          pinFailedAttempts: 0,
          pinLockedUntil: null,
        },
      })
      .catch((err) => console.warn('[SELECTION_PIN_RESET_WARN]', err));
  }

  if (options?.setCookieOnSuccess && secret) {
    try {
      const cookieStore = await cookies();
      const token = buildSignedSelectionUnlockCookieValue({
        selectionId: board.id,
        tenantId: board.tenantId,
        pinDigest,
        expiresAt: Date.now() + DEFAULT_SELECTION_COOKIE_TTL_MS,
        secret,
      });
      cookieStore.set(cookieName, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: Math.floor(DEFAULT_SELECTION_COOKIE_TTL_MS / 1000),
      });
    } catch {
      // Setting cookies is a no-op during RSC initial SSR render
    }
  }

  return { ok: true };
}

/**
 * Computes deduplicated dual-source selection metrics across SelectionItem + legacy un-backfilled GalleryPhoto rows.
 */
function buildUnifiedBoardDeduplication(board: {
  items: Array<{
    id: string;
    status: SelectionItemStatus;
    isFavorite?: boolean;
    clientNote?: string | null;
    folderPath?: string | null;
    storageRecord?: {
      id: string;
      fileName: string;
      externalFileId?: string | null;
      url?: string | null;
      folderPath?: string | null;
    } | null;
  }>;
  galleryFolders?: Array<{
    id: string;
    name: string;
    photos: Array<{
      id: string;
      filename: string;
      url: string;
      isSelected: boolean;
      clientNote?: string | null;
    }>;
  }>;
}) {
  const coveredDriveIds = new Set<string>();
  const coveredUrls = new Set<string>();
  const coveredFolderFileKeys = new Set<string>();

  for (const item of board.items) {
    const sr = item.storageRecord;
    if (!sr) continue;
    const extId = sr.externalFileId?.trim();
    const dId = (extId ? extractDriveFileIdPure(extId) : null) || extractDriveFileIdPure(sr.url);
    if (dId) coveredDriveIds.add(dId);
    if (extId) coveredUrls.add(extId);
    if (sr.url?.trim()) coveredUrls.add(sr.url.trim());
    const folderName = (item.folderPath || sr.folderPath || 'General').trim().toLowerCase();
    const fileName = sr.fileName.trim().toLowerCase();
    coveredFolderFileKeys.add(`${folderName}::${fileName}`);
  }

  const unmatchedGalleryPhotos: Array<{
    id: string;
    folderId: string;
    folderName: string;
    filename: string;
    url: string;
    isSelected: boolean;
    clientNote: string | null;
  }> = [];

  for (const folder of board.galleryFolders || []) {
    const folderName = folder.name?.trim() || 'General';
    const folderLower = folderName.toLowerCase();
    for (const gp of folder.photos) {
      const gpUrl = (gp.url || '').trim();
      const gpDriveId = extractDriveFileIdPure(gpUrl);
      const folderFileKey = `${folderLower}::${gp.filename.trim().toLowerCase()}`;
      if (
        (gpDriveId && coveredDriveIds.has(gpDriveId)) ||
        (gpUrl && coveredUrls.has(gpUrl)) ||
        coveredFolderFileKeys.has(folderFileKey)
      ) {
        continue;
      }
      unmatchedGalleryPhotos.push({
        id: gp.id,
        folderId: folder.id,
        folderName,
        filename: gp.filename,
        url: gp.url,
        isSelected: gp.isSelected,
        clientNote: gp.clientNote || null,
      });
    }
  }

  const selectedItemsCount = board.items.filter((i) => i.status === SelectionItemStatus.SELECTED).length;
  const rejectedItemsCount = board.items.filter((i) => i.status === SelectionItemStatus.REJECTED).length;
  const favoriteItemsCount = board.items.filter((i) => Boolean(i.isFavorite)).length;
  const unmatchedSelectedCount = unmatchedGalleryPhotos.filter((p) => p.isSelected).length;

  return {
    totalItems: board.items.length + unmatchedGalleryPhotos.length,
    selectedCount: selectedItemsCount + unmatchedSelectedCount,
    rejectedCount: rejectedItemsCount,
    favoriteCount: favoriteItemsCount,
    coveredDriveIds,
    coveredUrls,
    coveredFolderFileKeys,
    unmatchedGalleryPhotos,
  };
}

/**
 * Strict RBAC guard for studio Drive access control & folder unlock/revoke actions.
 */
async function authorizeBoardDriveManager() {
  const session = await auth();
  const sessionUser = session?.user as { id?: string; tenantId?: string; role?: string } | undefined;

  if (!sessionUser?.id || !sessionUser?.tenantId) {
    throw new Error('Unauthorized: Active tenant session required.');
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
    throw new Error('Unauthorized: Active studio staff account required.');
  }

  const allowed = canManageStorageSettings({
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
    throw new Error('Permission denied: Only studio owners or admins can manage Google Drive folder access.');
  }

  return { tenantId, userId: dbUser.id };
}

async function getDecryptedTenantDriveCredentials(tenantId: string): Promise<Record<string, any> | null> {
  const integration = await prisma.storageIntegration.findFirst({
    where: {
      tenantId,
      provider: StorageProvider.GOOGLE_DRIVE,
      isActive: true,
      deletedAt: null,
    },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    select: { encryptedCredentials: true },
  });

  if (!integration) return null;
  const parsed = JSON.parse(decryptData(integration.encryptedCredentials));
  return parsed as Record<string, any>;
}

/**
 * Generates a random secure 6-digit numeric PIN for client portal access.
 */
function generateSecurePin(): string {
  return generateRandomSelectionPin(4);
}

// ============================================================================
// SCHEMAS
// ============================================================================

const createSelectionBoardSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  eventBookingId: z.string().uuid('Invalid booking ID').optional().nullable(),
  title: z.string().min(2, 'Title must be at least 2 characters').max(150, 'Title cannot exceed 150 characters'),
  pinCode: z.string().min(4, 'PIN must be at least 4 digits').max(10, 'PIN cannot exceed 10 digits').optional().nullable(),
  selectionDeadline: z.union([z.string(), z.date()]).optional().nullable(),
  deadlinePolicyNote: z.string().max(500).optional().nullable(),
  instructions: z.string().optional().nullable(),
  minSelections: z.number().int().positive().optional().nullable(),
  maxSelections: z.number().int().positive().optional().nullable(),
  galleryMode: z.enum(['SELECTION', 'DELIVERY']).optional().default('SELECTION'),
  allowDownloads: z.boolean().optional(),
  applyWatermark: z.boolean().optional(),
});

const updateSelectionBoardSettingsSchema = z.object({
  selectionId: z.string().uuid('Invalid selection board ID'),
  title: z.string().min(2, 'Title must be at least 2 characters').max(150, 'Title cannot exceed 150 characters'),
  pinCode: z.string().min(4, 'PIN must be at least 4 digits').max(10, 'PIN cannot exceed 10 digits').optional().nullable(),
  regeneratePin: z.boolean().optional(),
  selectionDeadline: z.union([z.string(), z.date()]).optional().nullable(),
  deadlinePolicyNote: z.string().max(500).optional().nullable(),
  instructions: z.string().optional().nullable(),
  minSelections: z.number().int().positive().optional().nullable(),
  maxSelections: z.number().int().positive().optional().nullable(),
  galleryMode: z.enum(['SELECTION', 'DELIVERY']).optional(),
  allowDownloads: z.boolean().optional(),
  applyWatermark: z.boolean().optional(),
  isSelectionLocked: z.boolean().optional(),
});

const addPhotosToSelectionSchema = z.object({
  selectionId: z.string().uuid('Invalid selection board ID'),
  storageRecordIds: z.array(z.string().uuid('Invalid storage record ID')).min(1, 'At least one photo must be provided'),
});

const updateSelectionItemStatusSchema = z.object({
  itemId: z.string().uuid('Invalid selection item ID'),
  status: z.nativeEnum(SelectionItemStatus).optional(),
  isFavorite: z.boolean().optional(),
  clientNote: z.string().optional().nullable(),
});

const updateSelectionBoardStatusSchema = z.object({
  selectionId: z.string().uuid('Invalid selection board ID'),
  status: z.nativeEnum(SelectionStatus),
});

const updateSelectionDeadlineSchema = z.object({
  selectionId: z.string().uuid('Invalid selection board ID'),
  selectionDeadline: z.union([z.string(), z.date()]).optional().nullable(),
  isSelectionLocked: z.boolean().optional(),
});

// ============================================================================
// STUDIO ADMIN ACTIONS
// ============================================================================

/**
 * Creates a new ClientSelection board with a secure PIN code and optional expiry.
 */
export async function createSelectionBoardAction(input: z.infer<typeof createSelectionBoardSchema>) {
  try {
    const { tenantId, userId } = await authorizeSelectionAdmin();
    const validated = createSelectionBoardSchema.parse(input);

    const customer = await prisma.customer.findFirst({
      where: { id: validated.customerId, tenantId, deletedAt: null },
    });

    if (!customer) {
      return { success: false, error: 'Customer not found or access denied.' };
    }

    if (validated.eventBookingId) {
      const booking = await prisma.eventBooking.findFirst({
        where: { id: validated.eventBookingId, tenantId, deletedAt: null },
      });
      if (!booking) {
        return { success: false, error: 'Event booking not found or access denied.' };
      }
    }

    const pinCode = validated.pinCode && validated.pinCode.trim() !== ''
      ? validated.pinCode.trim()
      : generateSecurePin();

    let selectionDeadline: Date | null = null;
    if (validated.selectionDeadline) {
      const parsed = typeof validated.selectionDeadline === 'string'
        ? new Date(validated.selectionDeadline)
        : validated.selectionDeadline;
      if (!Number.isNaN(parsed.getTime())) {
        selectionDeadline = parsed;
      }
    }

    const board = await prisma.clientSelection.create({
      data: {
        tenantId,
        customerId: validated.customerId,
        eventBookingId: validated.eventBookingId || null,
        title: validated.title.trim(),
        pinCode,
        selectionDeadline,
        deadlinePolicyNote: validated.deadlinePolicyNote?.trim() || null,
        instructions: validated.instructions ? validated.instructions.trim() : null,
        minSelections: validated.minSelections ?? null,
        maxSelections: validated.maxSelections ?? null,
        galleryMode: validated.galleryMode || 'SELECTION',
        allowDownloads: validated.allowDownloads ?? (validated.galleryMode === 'DELIVERY'),
        applyWatermark: validated.applyWatermark ?? (validated.galleryMode !== 'DELIVERY'),
        status: SelectionStatus.DRAFT,
      },
      include: {
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            customerCode: true,
            email: true,
            phone: true,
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
    });

    await prisma.activityTimeline
      .create({
        data: {
          tenantId,
          entityType: 'CUSTOMER',
          entityId: validated.customerId,
          action: 'SELECTION_BOARD_CREATED',
          notes: `Created photo selection board "${board.title}".`,
          metadata: {
            actorUserId: userId,
            selectionId: board.id,
            selectionDeadline: selectionDeadline?.toISOString() || null,
            galleryMode: board.galleryMode,
          },
        },
      })
      .catch((err) => console.warn('[SELECTION_CREATE_AUDIT_WARN]', err));

    revalidatePath(`/customers/${validated.customerId}`);
    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    if (validated.eventBookingId) {
      revalidatePath(`/operations/bookings/${validated.eventBookingId}`);
    }

    return {
      success: true,
      data: serializePrisma(board),
    };
  } catch (error: unknown) {
    console.error('[CREATE_SELECTION_BOARD_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to create selection board.',
    };
  }
}

/**
 * Updates settings for an existing ClientSelection board (PIN, limits, deadline, policy note, watermark, downloads).
 */
export async function updateSelectionBoardSettingsAction(
  input: z.infer<typeof updateSelectionBoardSettingsSchema>
) {
  try {
    const { tenantId, userId } = await authorizeSelectionAdmin();
    const validated = updateSelectionBoardSettingsSchema.parse(input);

    const board = await prisma.clientSelection.findFirst({
      where: { id: validated.selectionId, tenantId, deletedAt: null },
      include: {
        items: { select: { id: true, status: true, isFavorite: true, folderPath: true, storageRecord: { select: { id: true, fileName: true, externalFileId: true, url: true, folderPath: true } } } },
        galleryFolders: { select: { id: true, name: true, photos: { select: { id: true, filename: true, url: true, isSelected: true } } } },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    let parsedDeadline: Date | null | undefined = undefined;
    if (validated.selectionDeadline !== undefined) {
      if (!validated.selectionDeadline) {
        parsedDeadline = null;
      } else {
        const d = typeof validated.selectionDeadline === 'string'
          ? new Date(validated.selectionDeadline)
          : validated.selectionDeadline;
        if (Number.isNaN(d.getTime())) {
          return { success: false, error: 'Invalid deadline date format.' };
        }
        parsedDeadline = d;
      }
    }

    const nextPin = validated.regeneratePin
      ? generateRandomSelectionPin(4)
      : validated.pinCode !== undefined
      ? (validated.pinCode?.trim() || null)
      : board.pinCode;

    const metrics = buildUnifiedBoardDeduplication(board);
    const isPastDeadline = parsedDeadline ? new Date() > parsedDeadline : false;
    let nextStatus = board.status;
    let nextLocked = validated.isSelectionLocked ?? board.isSelectionLocked;

    if (parsedDeadline !== undefined) {
      if (parsedDeadline && !isPastDeadline) {
        if (board.status === SelectionStatus.EXPIRED || board.status === SelectionStatus.EXTENSION_REQUESTED) {
          nextStatus = metrics.selectedCount > 0 ? SelectionStatus.IN_PROGRESS : SelectionStatus.SHARED;
        }
        if (validated.isSelectionLocked === undefined && board.isSelectionLocked && board.status !== SelectionStatus.SUBMITTED) {
          nextLocked = false;
        }
      } else if (isPastDeadline && (board.status === SelectionStatus.SHARED || board.status === SelectionStatus.IN_PROGRESS)) {
        nextStatus = SelectionStatus.EXPIRED;
      }
    }

    const updated = await prisma.clientSelection.update({
      where: { id: board.id },
      data: {
        title: validated.title.trim(),
        pinCode: nextPin,
        ...(nextPin !== board.pinCode ? { pinFailedAttempts: 0, pinLockedUntil: null } : {}),
        ...(parsedDeadline !== undefined ? { selectionDeadline: parsedDeadline } : {}),
        ...(parsedDeadline && !isPastDeadline ? { extensionRequested: false, extensionReason: null } : {}),
        ...(validated.deadlinePolicyNote !== undefined
          ? { deadlinePolicyNote: validated.deadlinePolicyNote?.trim() || null }
          : {}),
        ...(validated.instructions !== undefined
          ? { instructions: validated.instructions?.trim() || null }
          : {}),
        ...(validated.minSelections !== undefined ? { minSelections: validated.minSelections } : {}),
        ...(validated.maxSelections !== undefined ? { maxSelections: validated.maxSelections } : {}),
        ...(validated.galleryMode !== undefined ? { galleryMode: validated.galleryMode } : {}),
        ...(validated.allowDownloads !== undefined ? { allowDownloads: validated.allowDownloads } : {}),
        ...(validated.applyWatermark !== undefined ? { applyWatermark: validated.applyWatermark } : {}),
        status: nextStatus,
        isSelectionLocked: nextLocked,
      },
    });

    await prisma.activityTimeline
      .create({
        data: {
          tenantId,
          entityType: 'CUSTOMER',
          entityId: board.customerId,
          action: 'SELECTION_SETTINGS_UPDATED',
          notes: `Updated settings for photo selection board "${updated.title}".`,
          metadata: {
            actorUserId: userId,
            selectionId: board.id,
            selectionDeadline: updated.selectionDeadline?.toISOString() || null,
            pinChanged: nextPin !== board.pinCode,
          },
        },
      })
      .catch((err) => console.warn('[SELECTION_SETTINGS_AUDIT_WARN]', err));

    revalidatePath(`/customers/${board.customerId}`);
    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    revalidatePath(`/gallery/selection/${board.id}`);
    if (board.eventBookingId) {
      revalidatePath(`/operations/bookings/${board.eventBookingId}`);
    }

    return {
      success: true,
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[UPDATE_SELECTION_BOARD_SETTINGS_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to update selection board settings.',
    };
  }
}

/**
 * Soft-archives or restores a ClientSelection board without deleting any photos, records, or orders.
 */
export async function archiveSelectionBoardAction(selectionId: string, archive: boolean = true) {
  try {
    const { tenantId, userId } = await authorizeSelectionAdmin();

    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, tenantId, deletedAt: null },
      select: { id: true, title: true, customerId: true, eventBookingId: true },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    const updated = await prisma.clientSelection.update({
      where: { id: board.id },
      data: { archivedAt: archive ? new Date() : null },
    });

    await prisma.activityTimeline
      .create({
        data: {
          tenantId,
          entityType: 'CUSTOMER',
          entityId: board.customerId,
          action: archive ? 'SELECTION_BOARD_ARCHIVED' : 'SELECTION_BOARD_RESTORED',
          notes: `${archive ? 'Archived' : 'Restored'} photo selection board "${board.title}".`,
          metadata: { actorUserId: userId, selectionId: board.id },
        },
      })
      .catch((err) => console.warn('[SELECTION_ARCHIVE_AUDIT_WARN]', err));

    revalidatePath(`/customers/${board.customerId}`);
    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    if (board.eventBookingId) {
      revalidatePath(`/operations/bookings/${board.eventBookingId}`);
    }

    return {
      success: true,
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[ARCHIVE_SELECTION_BOARD_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to archive selection board.',
    };
  }
}

/**
 * Fetches tenant customers & bookings for Create Selection Board modal.
 */
export async function getSelectionBoardFormOptionsAction() {
  try {
    const { tenantId } = await authorizeSelectionAdmin();

    const [customers, bookings] = await Promise.all([
      prisma.customer.findMany({
        where: { tenantId, deletedAt: null },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          customerCode: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
      prisma.eventBooking.findMany({
        where: { tenantId, deletedAt: null },
        select: {
          id: true,
          customerId: true,
          bookingNumber: true,
          title: true,
        },
        orderBy: { startDate: 'desc' },
        take: 150,
      }),
    ]);

    return {
      success: true,
      data: serializePrisma({ customers, bookings }),
    };
  } catch (error: unknown) {
    console.error('[GET_SELECTION_FORM_OPTIONS_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to load customers and bookings.',
    };
  }
}

/**
 * Links multiple StorageRecord items to a ClientSelection board.
 */
export async function addPhotosToSelectionAction(input: z.infer<typeof addPhotosToSelectionSchema>) {
  try {
    const { tenantId } = await authorizeSelectionAdmin();
    const validated = addPhotosToSelectionSchema.parse(input);

    const selection = await prisma.clientSelection.findFirst({
      where: { id: validated.selectionId, tenantId, deletedAt: null },
    });

    if (!selection) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    const records = await prisma.storageRecord.findMany({
      where: {
        id: { in: validated.storageRecordIds },
        tenantId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (records.length === 0) {
      return { success: false, error: 'No valid storage records found to add.' };
    }

    const itemsToCreate = records.map((record) => ({
      tenantId,
      selectionId: validated.selectionId,
      storageRecordId: record.id,
      status: SelectionItemStatus.PENDING,
      isFavorite: false,
    }));

    const result = await prisma.selectionItem.createMany({
      data: itemsToCreate,
      skipDuplicates: true,
    });

    revalidatePath(`/customers/${selection.customerId}`);
    revalidatePath('/operations');
    revalidatePath('/operations/selections');

    return {
      success: true,
      count: result.count,
    };
  } catch (error: unknown) {
    console.error('[ADD_PHOTOS_TO_SELECTION_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to add photos to selection board.',
    };
  }
}

/**
 * Updates a selection item's status, favorite toggle, or note (Admin / Internal).
 */
export async function updateSelectionItemStatusAction(input: z.infer<typeof updateSelectionItemStatusSchema>) {
  try {
    const { tenantId } = await authorizeSelectionAdmin();
    const validated = updateSelectionItemStatusSchema.parse(input);

    const existingItem = await prisma.selectionItem.findFirst({
      where: {
        id: validated.itemId,
        selection: { tenantId, deletedAt: null },
      },
      include: {
        selection: {
          select: { id: true, customerId: true, status: true },
        },
      },
    });

    if (!existingItem) {
      return { success: false, error: 'Selection item not found or access denied.' };
    }

    const updateData: Prisma.SelectionItemUpdateInput = {};
    if (validated.status !== undefined) updateData.status = validated.status;
    if (validated.isFavorite !== undefined) updateData.isFavorite = validated.isFavorite;
    if (validated.clientNote !== undefined) updateData.clientNote = validated.clientNote ? validated.clientNote.trim() : null;

    const updated = await prisma.selectionItem.update({
      where: { id: validated.itemId },
      data: updateData,
    });

    if (existingItem.selection.status === SelectionStatus.SHARED && validated.status === SelectionItemStatus.SELECTED) {
      await prisma.clientSelection.update({
        where: { id: existingItem.selection.id },
        data: { status: SelectionStatus.IN_PROGRESS },
      });
    }

    revalidatePath(`/customers/${existingItem.selection.customerId}`);
    revalidatePath(`/gallery/selection/${existingItem.selection.id}`);

    return {
      success: true,
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[UPDATE_SELECTION_ITEM_STATUS_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to update selection item.',
    };
  }
}

/**
 * Updates the overall status of a selection board.
 */
export async function updateSelectionBoardStatusAction(input: z.infer<typeof updateSelectionBoardStatusSchema>) {
  try {
    const { tenantId } = await authorizeSelectionAdmin();
    const validated = updateSelectionBoardStatusSchema.parse(input);

    const selection = await prisma.clientSelection.findFirst({
      where: { id: validated.selectionId, tenantId, deletedAt: null },
    });

    if (!selection) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    const updated = await prisma.clientSelection.update({
      where: { id: validated.selectionId },
      data: { status: validated.status },
    });

    revalidatePath(`/customers/${selection.customerId}`);
    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    revalidatePath(`/gallery/selection/${validated.selectionId}`);

    return {
      success: true,
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[UPDATE_SELECTION_BOARD_STATUS_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to update selection board status.',
    };
  }
}

/**
 * Removes a single photo item from a selection board.
 */
export async function removePhotoFromSelectionAction(selectionId: string, storageRecordId: string) {
  try {
    const { tenantId } = await authorizeSelectionAdmin();

    const selection = await prisma.clientSelection.findFirst({
      where: { id: selectionId, tenantId, deletedAt: null },
    });

    if (!selection) {
      return { success: false, error: 'Selection board not found.' };
    }

    await prisma.selectionItem.deleteMany({
      where: {
        selectionId,
        storageRecordId,
      },
    });

    revalidatePath(`/customers/${selection.customerId}`);
    revalidatePath(`/gallery/selection/${selectionId}`);

    return { success: true };
  } catch (error: unknown) {
    console.error('[REMOVE_PHOTO_FROM_SELECTION_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to remove photo from selection.',
    };
  }
}

/**
 * Studio Admin: Grants an expiry extension to a selection board.
 */
export async function grantSelectionExtensionAction(selectionId: string, additionalDays: number = 7) {
  try {
    const { tenantId, userId } = await authorizeSelectionAdmin();

    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, tenantId, deletedAt: null },
      include: {
        items: {
          select: {
            id: true,
            status: true,
            isFavorite: true,
            folderPath: true,
            storageRecord: {
              select: { id: true, fileName: true, externalFileId: true, url: true, folderPath: true },
            },
          },
        },
        galleryFolders: {
          select: {
            id: true,
            name: true,
            photos: { select: { id: true, filename: true, url: true, isSelected: true } },
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or unauthorized.' };
    }

    const baseDate = board.selectionDeadline && board.selectionDeadline > new Date()
      ? board.selectionDeadline
      : new Date();

    const metrics = buildUnifiedBoardDeduplication(board);
    const newDeadline = new Date(baseDate.getTime() + additionalDays * 24 * 60 * 60 * 1000);
    const newStatus = metrics.selectedCount > 0 ? SelectionStatus.IN_PROGRESS : SelectionStatus.SHARED;

    const updated = await prisma.clientSelection.update({
      where: { id: selectionId },
      data: {
        selectionDeadline: newDeadline,
        status: newStatus,
        isSelectionLocked: false,
        extensionRequested: false,
        extensionReason: null,
      },
    });

    await prisma.activityTimeline
      .create({
        data: {
          tenantId,
          entityType: 'CUSTOMER',
          entityId: board.customerId,
          action: 'SELECTION_EXTENSION_GRANTED',
          notes: `Granted +${additionalDays} day(s) deadline extension for "${board.title}".`,
          metadata: { actorUserId: userId, selectionId: board.id, newDeadline: newDeadline.toISOString(), additionalDays },
        },
      })
      .catch((err) => console.warn('[SELECTION_EXT_AUDIT_WARN]', err));

    revalidatePath(`/customers/${board.customerId}`);
    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    revalidatePath(`/gallery/selection/${selectionId}`);

    return {
      success: true,
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[GRANT_SELECTION_EXTENSION_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to extend selection board expiry.',
    };
  }
}

/**
 * Studio Admin: Sets, updates, or removes selection deadline and controls lock state.
 */
export async function updateSelectionDeadlineAction(
  selectionId: string,
  selectionDeadline?: Date | string | null,
  isSelectionLocked?: boolean
) {
  try {
    const { tenantId, userId } = await authorizeSelectionAdmin();
    const validated = updateSelectionDeadlineSchema.parse({ selectionId, selectionDeadline, isSelectionLocked });

    const board = await prisma.clientSelection.findFirst({
      where: { id: validated.selectionId, tenantId, deletedAt: null },
      include: {
        items: {
          select: {
            id: true,
            status: true,
            isFavorite: true,
            folderPath: true,
            storageRecord: {
              select: { id: true, fileName: true, externalFileId: true, url: true, folderPath: true },
            },
          },
        },
        galleryFolders: {
          select: {
            id: true,
            name: true,
            photos: { select: { id: true, filename: true, url: true, isSelected: true } },
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    let parsedDeadline: Date | null = null;
    if (validated.selectionDeadline) {
      parsedDeadline = typeof validated.selectionDeadline === 'string' ? new Date(validated.selectionDeadline) : validated.selectionDeadline;
      if (isNaN(parsedDeadline.getTime())) {
        return { success: false, error: 'Invalid deadline date format.' };
      }
    }

    const metrics = buildUnifiedBoardDeduplication(board);
    const isPastDeadline = parsedDeadline ? new Date() > parsedDeadline : false;
    let nextStatus = board.status;

    // Transition status appropriately
    if (parsedDeadline && !isPastDeadline) {
      if (board.status === SelectionStatus.EXPIRED || board.status === SelectionStatus.EXTENSION_REQUESTED) {
        nextStatus = metrics.selectedCount > 0 ? SelectionStatus.IN_PROGRESS : SelectionStatus.SHARED;
      }
    } else if (isPastDeadline && (board.status === SelectionStatus.SHARED || board.status === SelectionStatus.IN_PROGRESS)) {
      nextStatus = SelectionStatus.EXPIRED;
    }

    const updatePayload: Prisma.ClientSelectionUpdateInput = {
      selectionDeadline: parsedDeadline,
      status: nextStatus,
    };

    if (parsedDeadline && !isPastDeadline) {
      updatePayload.extensionRequested = false;
      updatePayload.extensionReason = null;
    }

    if (validated.isSelectionLocked !== undefined) {
      updatePayload.isSelectionLocked = validated.isSelectionLocked;
    } else if (parsedDeadline && !isPastDeadline && board.isSelectionLocked) {
      updatePayload.isSelectionLocked = false;
    }

    const updated = await prisma.clientSelection.update({
      where: { id: validated.selectionId },
      data: updatePayload,
    });

    await prisma.activityTimeline
      .create({
        data: {
          tenantId,
          entityType: 'CUSTOMER',
          entityId: board.customerId,
          action: 'SELECTION_DEADLINE_UPDATED',
          notes: `Updated selection deadline for "${board.title}".`,
          metadata: {
            actorUserId: userId,
            selectionId: board.id,
            selectionDeadline: parsedDeadline?.toISOString() || null,
            isSelectionLocked: updated.isSelectionLocked,
          },
        },
      })
      .catch((err) => console.warn('[SELECTION_DEADLINE_AUDIT_WARN]', err));

    revalidatePath(`/customers/${board.customerId}`);
    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    revalidatePath(`/gallery/selection/${validated.selectionId}`);

    return {
      success: true,
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[UPDATE_SELECTION_DEADLINE_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to update selection deadline.',
    };
  }
}

/**
 * Editor Export: Generates Lightroom-compatible comma-separated query and CSV/JSON metadata.
 */
export async function exportSelectionDataAction(selectionId: string) {
  try {
    const { tenantId } = await authorizeSelectionAdmin();

    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, tenantId, deletedAt: null },
      include: {
        customer: {
          select: {
            firstName: true,
            lastName: true,
            customerCode: true,
          },
        },
        eventBooking: {
          select: {
            bookingNumber: true,
            title: true,
          },
        },
        items: {
          include: {
            storageRecord: {
              select: {
                id: true,
                fileName: true,
                externalFileId: true,
                mimeType: true,
                sizeBytes: true,
                url: true,
                folderPath: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        galleryFolders: {
          orderBy: { order: 'asc' },
          include: {
            photos: {
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    const metrics = buildUnifiedBoardDeduplication(board);

    const selectedFromItems = board.items
      .filter((item) => item.status === SelectionItemStatus.SELECTED)
      .map((item) => ({
        fileName: item.storageRecord.fileName,
        baseName: item.storageRecord.fileName.replace(/\.[^/.]+$/, ''),
        isFavorite: item.isFavorite,
        clientNote: item.clientNote || '',
        url: item.storageRecord.url || '',
        storageRecordId: item.storageRecordId,
        folderPath: item.folderPath || (item.storageRecord as any)?.folderPath || 'General',
      }));

    const selectedFromLegacyGallery = metrics.unmatchedGalleryPhotos
      .filter((gp) => gp.isSelected)
      .map((gp) => ({
        fileName: gp.filename,
        baseName: gp.filename.replace(/\.[^/.]+$/, ''),
        isFavorite: false,
        clientNote: gp.clientNote || '',
        url: gp.url || '',
        storageRecordId: gp.id,
        folderPath: gp.folderName || 'General',
      }));

    const selectedItems = [...selectedFromItems, ...selectedFromLegacyGallery];

    // Lightroom search strings
    const lightroomQuery = selectedItems.map((i) => i.fileName).join(', ');
    const lightroomQueryWithoutExt = selectedItems.map((i) => i.baseName).join(', ');

    // CSV format for album designers and photo retouchers (RFC-4180 + formula-injection neutralized)
    const csvRows = [
      ['Folder', 'File Name', 'Base Name', 'Favorite', 'Client Note'].join(','),
      ...selectedItems.map((item) =>
        [
          neutralizeCsvCell(item.folderPath),
          neutralizeCsvCell(item.fileName),
          neutralizeCsvCell(item.baseName),
          neutralizeCsvCell(item.isFavorite ? 'YES' : 'NO'),
          neutralizeCsvCell(item.clientNote),
        ].join(',')
      ),
    ];
    const csvContent = csvRows.join('\n');

    // Structured JSON for automation pipelines
    const jsonPayload = {
      boardId: board.id,
      boardTitle: board.title,
      customerName: `${board.customer.firstName} ${board.customer.lastName}`,
      customerCode: board.customer.customerCode,
      eventBooking: board.eventBooking ? `${board.eventBooking.bookingNumber} - ${board.eventBooking.title}` : null,
      exportedAt: new Date().toISOString(),
      totalSelected: selectedItems.length,
      favoritesCount: selectedItems.filter((i) => i.isFavorite).length,
      withNotesCount: selectedItems.filter((i) => i.clientNote.length > 0).length,
      lightroomQuery,
      lightroomQueryWithoutExt,
      items: selectedItems,
    };

    return {
      success: true,
      data: serializePrisma({
        lightroomQuery,
        lightroomQueryWithoutExt,
        totalSelected: selectedItems.length,
        csvContent,
        jsonContent: JSON.stringify(jsonPayload, null, 2),
        items: selectedItems,
      }),
    };
  } catch (error: unknown) {
    console.error('[EXPORT_SELECTION_DATA_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to export selection data for editors.',
    };
  }
}

/**
 * Fetches all selection boards across the tenant for the Studio Operations View.
 */
export async function listAllSelectionBoardsAction(params?: {
  take?: number;
  skip?: number;
  includeArchived?: boolean;
}) {
  try {
    const { tenantId } = await validateSession();
    const take = params?.take ?? 50;
    const skip = params?.skip ?? 0;

    const boards = await prisma.clientSelection.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(params?.includeArchived ? {} : { archivedAt: null }),
      },
      take,
      skip,
      include: {
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            customerCode: true,
            phone: true,
            email: true,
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
        items: {
          select: {
            id: true,
            status: true,
            isFavorite: true,
            folderPath: true,
            storageRecord: {
              select: {
                id: true,
                fileName: true,
                externalFileId: true,
                url: true,
                folderPath: true,
              },
            },
          },
        },
        galleryFolders: {
          select: {
            id: true,
            name: true,
            photos: {
              select: {
                id: true,
                filename: true,
                url: true,
                isSelected: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const enriched = boards.map((board) => {
      const stats = buildUnifiedBoardDeduplication(board);

      // Auto-check expiry if still in progress/shared
      const isExpired = board.selectionDeadline ? new Date() > new Date(board.selectionDeadline) : false;
      let effectiveStatus = board.status;
      if (isExpired && (board.status === SelectionStatus.SHARED || board.status === SelectionStatus.IN_PROGRESS)) {
        effectiveStatus = SelectionStatus.EXPIRED;
      }

      return {
        id: board.id,
        title: board.title,
        status: effectiveStatus,
        rawStatus: board.status,
        pinCode: board.pinCode,
        selectionDeadline: board.selectionDeadline,
        expiresAt: board.selectionDeadline,
        deadlinePolicyNote: board.deadlinePolicyNote,
        isSelectionLocked: board.isSelectionLocked || isExpired,
        isLocked: board.isSelectionLocked || isExpired,
        extensionRequested: board.extensionRequested,
        extensionReason: board.extensionReason,
        isStoragePurged: board.isStoragePurged,
        purgedAt: board.purgedAt,
        archivedAt: board.archivedAt,
        minSelections: board.minSelections,
        maxSelections: board.maxSelections,
        instructions: board.instructions,
        operatorNotes: board.operatorNotes,
        galleryMode: board.galleryMode || 'SELECTION',
        allowDownloads: Boolean(board.allowDownloads),
        applyWatermark: board.applyWatermark ?? true,
        driveOriginalsFolderId: board.driveOriginalsFolderId || null,
        drivePreviewFolderId: board.drivePreviewFolderId || null,
        driveOriginalsShared: Boolean(board.driveOriginalsShared),
        drivePreviewShared: Boolean(board.drivePreviewShared),
        customer: board.customer,
        eventBooking: board.eventBooking,
        stats: {
          totalItems: stats.totalItems,
          selectedCount: stats.selectedCount,
          rejectedCount: stats.rejectedCount,
          favoriteCount: stats.favoriteCount,
        },
        createdAt: board.createdAt,
        updatedAt: board.updatedAt,
      };
    });

    return {
      success: true,
      data: serializePrisma(enriched),
    };
  } catch (error: unknown) {
    console.error('[LIST_ALL_SELECTION_BOARDS_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to list selection boards.',
    };
  }
}

/**
 * Fetches a single selection board by ID for internal studio view.
 */
export async function getSelectionBoardAction(selectionId: string) {
  try {
    const { tenantId } = await validateSession();

    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, tenantId, deletedAt: null },
      include: {
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            customerCode: true,
            email: true,
            phone: true,
          },
        },
        eventBooking: {
          select: {
            id: true,
            bookingNumber: true,
            title: true,
            startDate: true,
            endDate: true,
          },
        },
        items: {
          include: {
            storageRecord: {
              select: {
                id: true,
                fileName: true,
                externalFileId: true,
                mimeType: true,
                sizeBytes: true,
                url: true,
                folderPath: true,
                status: true,
                createdAt: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        galleryFolders: {
          orderBy: { order: 'asc' },
          include: {
            photos: {
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    const metrics = buildUnifiedBoardDeduplication(board);
    const pendingCount = Math.max(0, metrics.totalItems - metrics.selectedCount - metrics.rejectedCount);

    return {
      success: true,
      data: serializePrisma({
        ...board,
        summary: {
          totalItems: metrics.totalItems,
          selectedCount: metrics.selectedCount,
          rejectedCount: metrics.rejectedCount,
          pendingCount,
          favoriteCount: metrics.favoriteCount,
        },
      }),
    };
  } catch (error: unknown) {
    console.error('[GET_SELECTION_BOARD_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to load selection board.',
    };
  }
}

/**
 * Fetches all selection boards belonging to a customer.
 */
export async function getSelectionsByCustomerAction(
  customerId: string,
  params?: { take?: number; skip?: number }
) {
  try {
    const { tenantId } = await validateSession();
    const take = params?.take ?? 20;
    const skip = params?.skip ?? 0;

    const boards = await prisma.clientSelection.findMany({
      where: {
        customerId,
        tenantId,
        deletedAt: null,
      },
      take,
      skip,
      include: {
        eventBooking: {
          select: {
            id: true,
            bookingNumber: true,
            title: true,
          },
        },
        _count: {
          select: {
            items: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      success: true,
      data: serializePrisma(boards),
    };
  } catch (error: unknown) {
    console.error('[GET_SELECTIONS_BY_CUSTOMER_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to load client selections.',
    };
  }
}

// ============================================================================
// PUBLIC CLIENT PORTAL ACTIONS (NO STUDIO AUTH REQUIRED)
// ============================================================================

/**
 * Public Client Action: Retrieves public selection board with PIN & Expiry verification.
 */
export async function getPublicSelectionBoardAction(selectionId: string, pinCode?: string) {
  try {
    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, deletedAt: null },
      include: {
        tenant: {
          select: {
            name: true,
            tradeName: true,
            logoUrl: true,
            phone: true,
            email: true,
          },
        },
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        eventBooking: {
          select: {
            id: true,
            title: true,
            bookingNumber: true,
            invoice: {
              select: {
                id: true,
                invoiceNumber: true,
                grandTotal: true,
                paidAmount: true,
                balanceDue: true,
                status: true,
              },
            },
          },
        },
        items: {
          include: {
            storageRecord: {
              select: {
                id: true,
                integrationId: true,
                externalFileId: true,
                fileName: true,
                mimeType: true,
                sizeBytes: true,
                url: true,
                folderPath: true,
                previewStorageKey: true,
                watermarkedStorageKey: true,
                derivativesVersion: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        galleryFolders: {
          orderBy: { order: 'asc' },
          include: {
            photos: {
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection gallery not found or link has expired.' };
    }

    // Check PIN requirement (via signed HttpOnly unlock cookie or rate-limited timing-safe PIN check)
    const pinCheck = await verifyPublicBoardPinAccess(board, pinCode, {
      setCookieOnSuccess: Boolean(pinCode && pinCode.trim() !== ''),
    });
    if (!pinCheck.ok) {
      if (pinCheck.missingPin) {
        return {
          success: true,
          requiresPin: true,
          boardTitle: 'Protected Gallery',
          studioName: board.tenant.tradeName || board.tenant.name,
        };
      }
      return {
        success: false,
        error: pinCheck.error || 'Incorrect PIN code entered.',
      };
    }

    // Check Expiry & Lock
    const isPastDeadline = board.selectionDeadline ? new Date() > new Date(board.selectionDeadline) : false;
    let currentStatus = board.status;

    if (
      isPastDeadline &&
      (board.status === SelectionStatus.SHARED || board.status === SelectionStatus.IN_PROGRESS)
    ) {
      currentStatus = SelectionStatus.EXPIRED;
      // Mark as EXPIRED in DB
      await prisma.clientSelection.update({
        where: { id: selectionId },
        data: { status: SelectionStatus.EXPIRED, isSelectionLocked: true },
      });
    }

    const metrics = buildUnifiedBoardDeduplication(board);
    const totalItems = metrics.totalItems;
    const selectedCount = metrics.selectedCount;
    const rejectedCount = metrics.rejectedCount;
    const favoriteCount = metrics.favoriteCount;

    const isLockedEffective = Boolean(
      board.isSelectionLocked ||
      isPastDeadline ||
      currentStatus === SelectionStatus.EXPIRED ||
      currentStatus === SelectionStatus.SUBMITTED ||
      currentStatus === SelectionStatus.COMPLETED
    );

    // Strict Payment Gatekeeper: If linked booking invoice has balanceDue > 0, suppress download capability
    const invoice = board.eventBooking?.invoice;
    const balanceDue = invoice?.balanceDue ? Number(invoice.balanceDue) : 0;
    const isPaymentPending = balanceDue > 0;
    const allowDownloadsEffective = (board.allowDownloads ?? false) && !isPaymentPending;
    const applyWatermarkEffective = board.applyWatermark ?? true;

    const viewerS3Cache = new Map<
      string,
      { bucket: string; credentials: Record<string, any>; client: S3Client } | null
    >();

    const getViewerS3Storage = async (integrationId?: string | null) => {
      const cacheKey = integrationId || '__DEFAULT__';
      if (viewerS3Cache.has(cacheKey)) {
        return viewerS3Cache.get(cacheKey)!;
      }
      const config = await getDecryptedStorageCredentialsInternal(board.tenantId, integrationId || undefined);
      if (
        !config ||
        (config.provider !== StorageProvider.AWS_S3 && config.provider !== StorageProvider.CLOUDFLARE_R2)
      ) {
        viewerS3Cache.set(cacheKey, null);
        return null;
      }
      const isR2 = config.provider === StorageProvider.CLOUDFLARE_R2;
      const endpoint = isR2
        ? `https://${config.credentials.accountId}.r2.cloudflarestorage.com`
        : config.credentials.endpoint || undefined;
      const region = isR2 ? 'auto' : config.credentials.region || 'ap-south-1';
      const entry = {
        bucket: config.credentials.bucket as string,
        credentials: config.credentials,
        client: new S3Client({
          region,
          endpoint,
          credentials: {
            accessKeyId: config.credentials.accessKeyId,
            secretAccessKey: config.credentials.secretAccessKey,
          },
        }),
      };
      viewerS3Cache.set(cacheKey, entry);
      return entry;
    };

    const resolveSafeViewerUrl = async (params: {
      url: string | null;
      externalFileId?: string | null;
      integrationId?: string | null;
      previewStorageKey?: string | null;
      watermarkedStorageKey?: string | null;
    }): Promise<string | null> => {
      const hasPreview = Boolean(params.previewStorageKey);
      const hasWatermarked = Boolean(params.watermarkedStorageKey);
      const showClean = canExposeCleanPreview({
        applyWatermark: applyWatermarkEffective,
        balanceDue,
        hasPreviewDerivative: hasPreview,
      });

      const isDriveCandidate =
        Boolean(params.url && (params.url.includes('drive.google.com') || params.url.includes('googleusercontent.com'))) ||
        isValidDriveFileId(params.externalFileId) ||
        Boolean(extractDriveFileIdPure(params.url));

      if (!isDriveCandidate) {
        const storage = await getViewerS3Storage(params.integrationId);
        if (storage) {
          let targetKey: string | null = null;
          if (hasPreview || hasWatermarked) {
            targetKey = showClean
              ? params.previewStorageKey || params.watermarkedStorageKey!
              : params.watermarkedStorageKey || params.previewStorageKey || null;
          } else {
            targetKey =
              params.externalFileId && !/^gdrive-/i.test(params.externalFileId) && !/^https?:\/\//i.test(params.externalFileId)
                ? params.externalFileId
                : params.url
                ? extractS3OrR2KeyFromUrl(params.url, storage.credentials, board.tenantId)
                : null;
          }

          if (targetKey) {
            return getSignedUrl(
              storage.client,
              new GetObjectCommand({
                Bucket: storage.bucket,
                Key: targetKey.replace(/^\/+/, ''),
              }),
              { expiresIn: 3600 }
            );
          }
        }
      }

      if (hasPreview || hasWatermarked) {
        if (showClean && params.previewStorageKey) {
          if (!board.drivePreviewFolderId || board.drivePreviewShared) {
            return `https://drive.google.com/thumbnail?id=${encodeURIComponent(params.previewStorageKey)}&sz=w2500`;
          }
        }
        if (params.watermarkedStorageKey) {
          return `https://drive.google.com/thumbnail?id=${encodeURIComponent(params.watermarkedStorageKey)}&sz=w2500`;
        }
        // Stage 4A gated board without public watermarked copy must never fall back to private originals
        return null;
      }

      if (!showClean && params.url && !isDriveCandidate) {
        return null;
      }

      return params.url;
    };

    const resolvedItems = await Promise.all(
      board.items.map(async (item) => {
        const safeUrl = await resolveSafeViewerUrl({
          url: item.storageRecord.url,
          externalFileId: item.storageRecord.externalFileId,
          integrationId: item.storageRecord.integrationId,
          previewStorageKey: item.storageRecord.previewStorageKey,
          watermarkedStorageKey: item.storageRecord.watermarkedStorageKey,
        });
        const resolvedFolderName = item.folderPath || (item.storageRecord as any)?.folderPath || null;
        return {
          id: item.id,
          storageRecordId: item.storageRecordId,
          fileName: item.storageRecord.fileName,
          url: safeUrl,
          mimeType: item.storageRecord.mimeType,
          sizeBytes: item.storageRecord.sizeBytes,
          status: item.status,
          isFavorite: item.isFavorite,
          clientNote: item.clientNote,
          folderName: resolvedFolderName,
          folderPath: resolvedFolderName,
          hasSelectionItem: true,
        };
      })
    );

    const unmatchedByFolderId = new Map<string, typeof metrics.unmatchedGalleryPhotos>();
    for (const gp of metrics.unmatchedGalleryPhotos) {
      const list = unmatchedByFolderId.get(gp.folderId) || [];
      list.push(gp);
      unmatchedByFolderId.set(gp.folderId, list);
    }

    const resolvedGalleryFolders = await Promise.all(
      (board.galleryFolders || []).map(async (f) => {
        const unmatchedInFolder = unmatchedByFolderId.get(f.id) || [];
        const unmatchedIds = new Set(unmatchedInFolder.map((u) => u.id));
        const filteredPhotos = f.photos.filter((p) => unmatchedIds.has(p.id));
        return {
          id: f.id,
          name: f.name,
          order: f.order,
          photos: await Promise.all(
            filteredPhotos.map(async (p) => {
              const safeUrl = await resolveSafeViewerUrl({
                url: p.url,
                previewStorageKey: p.previewStorageKey,
                watermarkedStorageKey: p.watermarkedStorageKey,
              });
              return {
                id: p.id,
                url: safeUrl,
                filename: p.filename,
                isSelected: p.isSelected,
                clientNote: p.clientNote,
                aspectRatio: p.aspectRatio,
                width: p.width,
                height: p.height,
              };
            })
          ),
        };
      })
    );

    const exposeOriginalsFolder = canExposeOriginalDriveFolder({
      balanceDue,
      allowDownloads: allowDownloadsEffective,
      driveOriginalsShared: Boolean(board.driveOriginalsShared),
      hasOriginalsFolderId: Boolean(board.driveOriginalsFolderId),
    });

    const exposedDriveFolderUrl = exposeOriginalsFolder
      ? board.driveFolderUrl ||
        (board.driveOriginalsFolderId
          ? `https://drive.google.com/drive/folders/${encodeURIComponent(board.driveOriginalsFolderId)}`
          : null)
      : null;

    const sanitizedData = {
      id: board.id,
      title: board.title,
      status: currentStatus,
      instructions: board.instructions,
      operatorNotes: board.operatorNotes,
      selectionDeadline: board.selectionDeadline,
      deadlinePolicyNote: board.deadlinePolicyNote,
      isExpired: isPastDeadline && currentStatus !== SelectionStatus.SUBMITTED && currentStatus !== SelectionStatus.COMPLETED,
      isSelectionLocked: isLockedEffective,
      extensionRequested: board.extensionRequested,
      extensionReason: board.extensionReason,
      isStoragePurged: board.isStoragePurged,
      purgedAt: board.purgedAt,
      minSelections: board.minSelections,
      maxSelections: board.maxSelections,
      galleryMode: board.galleryMode || 'SELECTION',
      allowDownloads: allowDownloadsEffective,
      driveStreamGatewayAvailable: isDriveStreamGatewayConfigured(process.env),
      driveFolderUrl: exposedDriveFolderUrl,
      applyWatermark: applyWatermarkEffective,
      paymentRequired: isPaymentPending,
      balanceDue: balanceDue,
      invoiceNumber: invoice?.invoiceNumber || null,
      paymentGateReason: isPaymentPending
        ? `Full payment of invoice balance (₹${balanceDue.toLocaleString('en-IN')}) is required before high-resolution downloads are released.`
        : null,
      customer: {
        firstName: board.customer.firstName,
        lastName: board.customer.lastName,
      },
      studio: {
        name: board.tenant.tradeName || board.tenant.name,
        logoUrl: board.tenant.logoUrl,
        phone: board.tenant.phone,
        email: board.tenant.email,
      },
      eventBooking: board.eventBooking,
      stats: {
        totalItems,
        selectedCount,
        rejectedCount,
        favoriteCount,
      },
      items: resolvedItems,
      galleryFolders: resolvedGalleryFolders,
    };

    return {
      success: true,
      requiresPin: false,
      data: serializePrisma(sanitizedData),
    };
  } catch (error: unknown) {
    console.error('[GET_PUBLIC_SELECTION_BOARD_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to load public selection gallery.',
    };
  }
}

/**
 * Public Client Action: Auto-saves item selection/favorite/note in real-time.
 */
export async function updatePublicSelectionItemStatusAction(
  selectionId: string,
  itemId: string,
  update: {
    status?: SelectionItemStatus;
    isFavorite?: boolean;
    clientNote?: string | null;
  },
  pinCode?: string
) {
  try {
    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, deletedAt: null },
      include: {
        items: {
          select: {
            id: true,
            status: true,
            folderPath: true,
            storageRecord: {
              select: { id: true, fileName: true, externalFileId: true, url: true, folderPath: true },
            },
          },
        },
        galleryFolders: {
          select: {
            id: true,
            name: true,
            photos: { select: { id: true, filename: true, url: true, isSelected: true } },
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found.' };
    }

    // Verify PIN / signed unlock cookie
    const pinCheck = await verifyPublicBoardPinAccess(board, pinCode);
    if (!pinCheck.ok) {
      return { success: false, error: pinCheck.error || 'Invalid PIN code.' };
    }

    // Guard: changes cannot be made if expired or already submitted or locked
    const isPastDeadline = board.selectionDeadline ? new Date() > new Date(board.selectionDeadline) : false;
    if (
      board.isSelectionLocked ||
      board.status === SelectionStatus.EXPIRED ||
      board.status === SelectionStatus.EXTENSION_REQUESTED ||
      (isPastDeadline && board.status !== SelectionStatus.SUBMITTED && board.status !== SelectionStatus.COMPLETED)
    ) {
      return { success: false, error: 'Selection window has expired or is locked. Please request an extension.' };
    }

    if (board.status === SelectionStatus.SUBMITTED || board.status === SelectionStatus.COMPLETED) {
      return { success: false, error: 'Selection has already been finalized and locked.' };
    }

    // Verify item belongs to this selection board
    const item = await prisma.selectionItem.findFirst({
      where: { id: itemId, selectionId },
    });

    if (!item) {
      return { success: false, error: 'Item not found on this board.' };
    }

    if (update.status === SelectionItemStatus.SELECTED && item.status !== SelectionItemStatus.SELECTED) {
      const metrics = buildUnifiedBoardDeduplication(board);
      const limitCheck = canSelectMorePhotos({
        currentSelectedCount: metrics.selectedCount,
        maxSelections: board.maxSelections,
        targetIsSelected: true,
      });
      if (!limitCheck.allowed) {
        return { success: false, error: limitCheck.reason || 'Maximum selection limit reached.' };
      }
    }

    const updateData: Prisma.SelectionItemUpdateInput = {};
    if (update.status !== undefined) updateData.status = update.status;
    if (update.isFavorite !== undefined) updateData.isFavorite = update.isFavorite;
    if (update.clientNote !== undefined) updateData.clientNote = update.clientNote ? update.clientNote.trim() : null;

    const updated = await prisma.selectionItem.update({
      where: { id: itemId },
      data: updateData,
    });

    // Auto transition to IN_PROGRESS if first selection occurs
    if (board.status === SelectionStatus.SHARED && update.status === SelectionItemStatus.SELECTED) {
      await prisma.clientSelection.update({
        where: { id: selectionId },
        data: { status: SelectionStatus.IN_PROGRESS },
      });
    }

    return {
      success: true,
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[UPDATE_PUBLIC_SELECTION_ITEM_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to auto-save item update.',
    };
  }
}

/**
 * Public Client Action: Toggles selection on a legacy GalleryPhoto (fail-closed IDOR + PIN + maxSelections check).
 */
export async function toggleGalleryPhotoSelectionAction(
  selectionId: string,
  photoId: string,
  isSelected: boolean,
  pinCode?: string
) {
  try {
    if (!selectionId || !photoId) {
      return { success: false, error: 'Selection board ID and photo ID are required.' };
    }

    const photo = await prisma.galleryPhoto.findUnique({
      where: { id: photoId },
      include: {
        folder: {
          include: {
            selection: {
              include: {
                items: {
                  select: {
                    id: true,
                    status: true,
                    folderPath: true,
                    storageRecord: {
                      select: { id: true, fileName: true, externalFileId: true, url: true, folderPath: true },
                    },
                  },
                },
                galleryFolders: {
                  select: {
                    id: true,
                    name: true,
                    photos: { select: { id: true, filename: true, url: true, isSelected: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!photo) {
      return { success: false, error: 'Photo not found.' };
    }

    const board = photo.folder?.selection;
    if (!board || board.deletedAt || board.id !== selectionId) {
      return { success: false, error: 'Selection photo does not belong to this gallery.' };
    }

    const pinCheck = await verifyPublicBoardPinAccess(board, pinCode);
    if (!pinCheck.ok) {
      return { success: false, error: pinCheck.error || 'Invalid PIN code.' };
    }

    const isPastDeadline = board.selectionDeadline ? new Date() > new Date(board.selectionDeadline) : false;
    const isLocked = Boolean(
      board.isSelectionLocked ||
      isPastDeadline ||
      board.status === SelectionStatus.EXPIRED ||
      board.status === SelectionStatus.EXTENSION_REQUESTED ||
      board.status === SelectionStatus.SUBMITTED ||
      board.status === SelectionStatus.COMPLETED
    );

    if (isLocked) {
      if (isPastDeadline && board.status !== SelectionStatus.EXPIRED && board.status !== SelectionStatus.SUBMITTED && board.status !== SelectionStatus.COMPLETED) {
        await prisma.clientSelection.update({
          where: { id: board.id },
          data: { status: SelectionStatus.EXPIRED, isSelectionLocked: true },
        }).catch((e) => console.warn('[AUTO_EXPIRE_BOARD_WARN]', e));
      }

      return {
        success: false,
        error: 'Selection locked: The deadline has expired or the gallery has been locked by the studio.',
      };
    }

    if (isSelected && !photo.isSelected) {
      const metrics = buildUnifiedBoardDeduplication(board);
      const limitCheck = canSelectMorePhotos({
        currentSelectedCount: metrics.selectedCount,
        maxSelections: board.maxSelections,
        targetIsSelected: true,
      });
      if (!limitCheck.allowed) {
        return { success: false, error: limitCheck.reason || 'Maximum selection limit reached.' };
      }
    }

    const updated = await prisma.galleryPhoto.update({
      where: { id: photoId },
      data: { isSelected },
    });

    if (board.status === SelectionStatus.SHARED && isSelected) {
      await prisma.clientSelection.update({
        where: { id: board.id },
        data: { status: SelectionStatus.IN_PROGRESS },
      });
    }

    return {
      success: true,
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[TOGGLE_GALLERY_PHOTO_SELECTION_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to toggle photo selection.',
    };
  }
}

/**
 * Public Client Action: Requests an expiry extension from the studio with a mandatory reason.
 */
export async function requestSelectionExtensionAction(
  selectionId: string,
  reason: string,
  pinCode?: string
) {
  try {
    if (!reason || reason.trim().length < 5) {
      return { success: false, error: 'Please provide a valid reason for the extension request (minimum 5 characters).' };
    }

    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, deletedAt: null },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found.' };
    }

    const pinCheck = await verifyPublicBoardPinAccess(board, pinCode);
    if (!pinCheck.ok) {
      return { success: false, error: pinCheck.error || 'Invalid PIN code.' };
    }

    if (board.status === SelectionStatus.SUBMITTED || board.status === SelectionStatus.COMPLETED) {
      return { success: false, error: 'Selection has already been finalized and locked.' };
    }

    const updated = await prisma.clientSelection.update({
      where: { id: selectionId },
      data: {
        status: SelectionStatus.EXTENSION_REQUESTED,
        extensionRequested: true,
        extensionReason: reason.trim(),
      },
    });

    revalidatePath(`/customers/${board.customerId}`);
    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    revalidatePath(`/gallery/selection/${selectionId}`);

    return {
      success: true,
      message: 'Extension request submitted. Pending studio approval.',
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[REQUEST_SELECTION_EXTENSION_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to request extension.',
    };
  }
}

/**
 * Public Client Action: Submits and locks the photo selection.
 * Triggers the automatic operational handoff:
 * - Transitions linked PostProductionJob to EDITING
 * - Transitions ALBUM_DESIGN workflow task to READY
 * - Transitions EventBooking journeyStatus to EDITING_IN_PROGRESS
 * - Logs milestone to ActivityTimeline
 */
export async function submitClientSelectionAction(selectionId: string, pinCode?: string) {
  try {
    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, deletedAt: null },
      include: {
        customer: true,
        eventBooking: true,
        items: {
          include: {
            storageRecord: {
              select: {
                id: true,
                fileName: true,
                externalFileId: true,
                url: true,
                folderPath: true,
              },
            },
          },
        },
        galleryFolders: {
          include: {
            photos: {
              select: {
                id: true,
                filename: true,
                url: true,
                isSelected: true,
                clientNote: true,
              },
            },
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found.' };
    }

    const pinCheck = await verifyPublicBoardPinAccess(board, pinCode);
    if (!pinCheck.ok) {
      return { success: false, error: pinCheck.error || 'Invalid PIN code.' };
    }

    const isPastDeadline = board.selectionDeadline ? new Date() > new Date(board.selectionDeadline) : false;
    if (board.isSelectionLocked || isPastDeadline || board.status === SelectionStatus.EXPIRED) {
      return { success: false, error: 'Selection locked: The deadline has expired.' };
    }

    const metrics = buildUnifiedBoardDeduplication(board);
    const selectedCount = metrics.selectedCount;
    const selectedFilenames = [
      ...board.items
        .filter((i) => i.status === SelectionItemStatus.SELECTED && i.storageRecord?.fileName)
        .map((i) => i.storageRecord.fileName),
      ...metrics.unmatchedGalleryPhotos
        .filter((p) => p.isSelected)
        .map((p) => p.filename),
    ];

    if (board.minSelections && selectedCount < board.minSelections) {
      return {
        success: false,
        error: `Minimum requirement not met: please select at least ${board.minSelections} photos (currently selected: ${selectedCount}).`,
      };
    }

    if (board.maxSelections && selectedCount > board.maxSelections) {
      return {
        success: false,
        error: `Maximum selections exceeded: please select at most ${board.maxSelections} photos (currently selected: ${selectedCount}).`,
      };
    }

    // Execute handoff across Post-Production and Journey pipelines in a single atomic transaction
    const updated = await prisma.$transaction(async (tx) => {
      const updatedBoard = await tx.clientSelection.update({
        where: { id: selectionId },
        data: {
          status: SelectionStatus.SUBMITTED,
          isSelectionLocked: true,
          submittedAt: new Date(),
          selectedPhotoNames: selectedFilenames.join(', '),
        },
      });

      // 1. Resolve and transition linked PostProductionJob
      let targetJobId = board.jobId;
      if (!targetJobId && board.eventBookingId) {
        const foundJob = await tx.postProductionJob.findUnique({
          where: { bookingId: board.eventBookingId },
          select: { id: true },
        });
        if (foundJob) targetJobId = foundJob.id;
      }

      if (targetJobId) {
        await tx.postProductionJob.update({
          where: { id: targetJobId },
          data: {
            status: PostProductionStatus.EDITING,
            notes: `Client submitted selection of ${selectedCount} photos. Pipeline automatically advanced to EDITING.`,
          },
        });

        // 2. Transition ALBUM_DESIGN task in WorkflowTask to READY
        await tx.workflowTask.updateMany({
          where: {
            jobId: targetJobId,
            OR: [
              { taskType: 'ALBUM_DESIGN' },
              { type: WorkflowType.ALBUM_DESIGN },
            ],
            status: { in: [TaskStatus.PENDING, TaskStatus.TODO] },
          },
          data: {
            status: TaskStatus.READY,
            notes: `Client selection finalized (${selectedCount} photos). Ready for album design layout.`,
          },
        });
      }

      // 3. Update EventBooking journeyStatus to EDITING_IN_PROGRESS
      if (board.eventBookingId) {
        await tx.eventBooking.update({
          where: { id: board.eventBookingId },
          data: {
            journeyStatus: JourneyStatus.EDITING_IN_PROGRESS,
          },
        });

        // Also transition any tasks directly attached to eventBookingId
        await tx.workflowTask.updateMany({
          where: {
            eventBookingId: board.eventBookingId,
            OR: [
              { taskType: 'ALBUM_DESIGN' },
              { type: WorkflowType.ALBUM_DESIGN },
            ],
            status: { in: [TaskStatus.PENDING, TaskStatus.TODO] },
          },
          data: {
            status: TaskStatus.READY,
            notes: `Client selection finalized (${selectedCount} photos). Ready for album design layout.`,
          },
        });
      }

      // 4. Log Milestone to ActivityTimeline
      await tx.activityTimeline.create({
        data: {
          tenantId: board.tenantId,
          entityType: 'CUSTOMER',
          entityId: board.customerId,
          action: 'CLIENT_SELECTION_SUBMITTED',
          notes: `Client submitted ${selectedCount} selected photos for "${board.title}". Project moved to Editing & Album Design.`,
          metadata: {
            selectionId: board.id,
            boardTitle: board.title,
            selectedCount,
            eventBookingId: board.eventBookingId,
            jobId: targetJobId,
          },
        },
      });

      return updatedBoard;
    });

    revalidatePath(`/customers/${board.customerId}`);
    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    revalidatePath('/operations/post-production');
    revalidatePath(`/gallery/selection/${selectionId}`);

    return {
      success: true,
      message: 'Selection submitted successfully. Your album design layout has been queued with our studio team.',
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[SUBMIT_CLIENT_SELECTION_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to submit selection.',
    };
  }
}

export interface ResolvedSelectionDownloadAsset {
  id: string;
  fileName: string;
  folderName: string | null;
  provider: 'AWS_S3' | 'CLOUDFLARE_R2' | 'GOOGLE_DRIVE' | 'EXTERNAL';
  downloadUrl: string | null;
  signed: boolean;
  error?: string;
}

/**
 * Extracts an S3/R2 object key from a stored URL when externalFileId is missing.
 */
function extractS3OrR2KeyFromUrl(
  url: string,
  credentials: Record<string, any>,
  tenantId: string
): string | null {
  try {
    const parsed = new URL(url);
    const pathname = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
    if (!pathname) return null;

    const bucket = (credentials.bucket || '').trim();
    if (bucket && pathname.startsWith(`${bucket}/`)) {
      return pathname.slice(bucket.length + 1);
    }

    const customBase = (credentials.publicUrl || credentials.cdnUrl || '').trim();
    if (customBase && url.toLowerCase().startsWith(customBase.toLowerCase())) {
      const basePath = new URL(customBase).pathname.replace(/^\/+|\/+$/g, '');
      if (basePath && pathname.startsWith(`${basePath}/`)) {
        return pathname.slice(basePath.length + 1);
      }
      return pathname;
    }

    if (pathname.startsWith(`${tenantId}/`)) {
      return pathname;
    }

    return pathname;
  } catch {
    return null;
  }
}

/**
 * Resolves fresh, gated download URLs for Client Selection / Delivery Vault assets.
 * Enforces PIN + invoice balanceDue === 0 + allowDownloads, then generates
 * 15-minute presigned GetObjectCommand URLs for AWS S3 / Cloudflare R2 or
 * direct Drive download URLs for Google Drive (zero Vercel byte proxying).
 */
export async function resolveSelectionAssetDownloadUrlsAction(
  selectionId: string,
  pinCode?: string | null,
  targetIds?: string[]
): Promise<{
  success: boolean;
  error?: string;
  paymentRequired?: boolean;
  balanceDue?: number;
  assets?: ResolvedSelectionDownloadAsset[];
}> {
  try {
    if (!selectionId) {
      return { success: false, error: 'Selection gallery ID is required.' };
    }

    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, deletedAt: null },
      include: {
        eventBooking: {
          include: {
            invoice: {
              select: {
                id: true,
                invoiceNumber: true,
                balanceDue: true,
                grandTotal: true,
                status: true,
              },
            },
          },
        },
        items: {
          orderBy: { createdAt: 'asc' },
          include: {
            storageRecord: true,
          },
        },
        galleryFolders: {
          orderBy: { order: 'asc' },
          include: {
            photos: {
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection gallery not found.' };
    }

    const pinCheck = await verifyPublicBoardPinAccess(board, pinCode);
    if (!pinCheck.ok) {
      return { success: false, error: pinCheck.error || 'Invalid PIN code entered.' };
    }

    const invoice = board.eventBooking?.invoice;
    const balanceDue = invoice?.balanceDue ? Number(invoice.balanceDue) : 0;

    if (balanceDue > 0) {
      return {
        success: false,
        error: `Full payment of invoice balance (₹${balanceDue.toLocaleString('en-IN')}) is required before high-resolution downloads can be released.`,
        paymentRequired: true,
        balanceDue,
      };
    }

    if (!board.allowDownloads) {
      return {
        success: false,
        error: 'High-resolution downloads are not enabled for this gallery by the studio.',
      };
    }

    const targetIdSet = targetIds && targetIds.length > 0 ? new Set(targetIds) : null;

    // Cache decrypted credentials and S3 clients per integrationId
    const s3Cache = new Map<
      string,
      {
        provider: StorageProvider;
        bucket: string;
        credentials: Record<string, any>;
        client: S3Client;
      } | null
    >();

    const getCachedStorage = async (integrationId?: string) => {
      const cacheKey = integrationId || '__DEFAULT__';
      if (s3Cache.has(cacheKey)) {
        return s3Cache.get(cacheKey)!;
      }

      const config = await getDecryptedStorageCredentialsInternal(board.tenantId, integrationId);
      if (
        !config ||
        (config.provider !== StorageProvider.AWS_S3 && config.provider !== StorageProvider.CLOUDFLARE_R2)
      ) {
        s3Cache.set(cacheKey, null);
        return null;
      }

      const { provider, credentials } = config;
      const isR2 = provider === StorageProvider.CLOUDFLARE_R2;
      const endpoint = isR2
        ? `https://${credentials.accountId}.r2.cloudflarestorage.com`
        : credentials.endpoint || undefined;
      const region = isR2 ? 'auto' : credentials.region || 'ap-south-1';

      const client = new S3Client({
        region,
        endpoint,
        credentials: {
          accessKeyId: credentials.accessKeyId,
          secretAccessKey: credentials.secretAccessKey,
        },
      });

      const entry = {
        provider,
        bucket: credentials.bucket as string,
        credentials,
        client,
      };
      s3Cache.set(cacheKey, entry);
      return entry;
    };

    const signS3OrR2Key = async (
      storage: NonNullable<Awaited<ReturnType<typeof getCachedStorage>>>,
      objectKey: string,
      fileName: string
    ): Promise<string> => {
      const safeName = sanitizeDownloadFilename(fileName).replace(/"/g, '');
      const getCmd = new GetObjectCommand({
        Bucket: storage.bucket,
        Key: objectKey.replace(/^\/+/, ''),
        ResponseContentDisposition: `attachment; filename="${safeName}"`,
      });
      return getSignedUrl(storage.client, getCmd, { expiresIn: 900 });
    };

    const resolvedAssets: ResolvedSelectionDownloadAsset[] = [];

    // 1. Resolve SelectionItem rows backed by StorageRecord
    for (const item of board.items) {
      if (targetIdSet && !targetIdSet.has(item.id)) continue;

      const sr = item.storageRecord;
      if (!sr) {
        resolvedAssets.push({
          id: item.id,
          fileName: 'photo.jpg',
          folderName: null,
          provider: 'EXTERNAL',
          downloadUrl: null,
          signed: false,
          error: 'Missing storage record reference.',
        });
        continue;
      }

      const storage = await getCachedStorage(sr.integrationId);
      if (storage) {
        const rawKey =
          sr.externalFileId &&
          !/^gdrive-/i.test(sr.externalFileId) &&
          !/^https?:\/\//i.test(sr.externalFileId)
            ? sr.externalFileId
            : sr.url
            ? extractS3OrR2KeyFromUrl(sr.url, storage.credentials, board.tenantId)
            : null;

        if (!rawKey) {
          resolvedAssets.push({
            id: item.id,
            fileName: sr.fileName,
            folderName: sr.folderPath || null,
            provider: storage.provider === StorageProvider.CLOUDFLARE_R2 ? 'CLOUDFLARE_R2' : 'AWS_S3',
            downloadUrl: null,
            signed: false,
            error: 'Missing cloud object key for this asset.',
          });
          continue;
        }

        const signedUrl = await signS3OrR2Key(storage, rawKey, sr.fileName);
        resolvedAssets.push({
          id: item.id,
          fileName: sr.fileName,
          folderName: sr.folderPath || null,
          provider: storage.provider === StorageProvider.CLOUDFLARE_R2 ? 'CLOUDFLARE_R2' : 'AWS_S3',
          downloadUrl: signedUrl,
          signed: true,
        });
        continue;
      }

      const driveId = isValidDriveFileId(sr.externalFileId)
        ? sr.externalFileId.trim()
        : extractDriveFileIdPure(sr.url);
      if (driveId) {
        resolvedAssets.push({
          id: item.id,
          fileName: sr.fileName,
          folderName: sr.folderPath || null,
          provider: 'GOOGLE_DRIVE',
          downloadUrl: buildDriveDirectDownloadUrl(driveId),
          signed: false,
        });
        continue;
      }

      if (isLegacyPlaceholderOrBrokenUrl(sr.url)) {
        resolvedAssets.push({
          id: item.id,
          fileName: sr.fileName,
          folderName: sr.folderPath || null,
          provider: 'EXTERNAL',
          downloadUrl: null,
          signed: false,
          error: 'Legacy broken/simulated URL cannot be downloaded without cloud object key.',
        });
        continue;
      }

      resolvedAssets.push({
        id: item.id,
        fileName: sr.fileName,
        folderName: sr.folderPath || null,
        provider: 'EXTERNAL',
        downloadUrl: sr.url || null,
        signed: false,
      });
    }

    const metrics = buildUnifiedBoardDeduplication(board);
    const unmatchedSet = new Set(metrics.unmatchedGalleryPhotos.map((u) => u.id));

    // 2. Resolve BYOS Folder Synced GalleryPhoto rows (legacy un-backfilled items only; deduped against SelectionItem)
    for (const folder of board.galleryFolders) {
      for (const photo of folder.photos) {
        if (!unmatchedSet.has(photo.id)) continue;
        if (targetIdSet && !targetIdSet.has(photo.id)) continue;

        const driveId = extractDriveFileIdPure(photo.url);
        if (driveId) {
          resolvedAssets.push({
            id: photo.id,
            fileName: photo.filename,
            folderName: folder.name,
            provider: 'GOOGLE_DRIVE',
            downloadUrl: buildDriveDirectDownloadUrl(driveId),
            signed: false,
          });
          continue;
        }

        const defaultStorage = await getCachedStorage(undefined);
        if (defaultStorage && photo.url) {
          const objectKey = extractS3OrR2KeyFromUrl(
            photo.url,
            defaultStorage.credentials,
            board.tenantId
          );
          if (objectKey && objectKey.includes(board.tenantId)) {
            const signedUrl = await signS3OrR2Key(defaultStorage, objectKey, photo.filename);
            resolvedAssets.push({
              id: photo.id,
              fileName: photo.filename,
              folderName: folder.name,
              provider:
                defaultStorage.provider === StorageProvider.CLOUDFLARE_R2
                  ? 'CLOUDFLARE_R2'
                  : 'AWS_S3',
              downloadUrl: signedUrl,
              signed: true,
            });
            continue;
          }
        }

        if (isLegacyPlaceholderOrBrokenUrl(photo.url)) {
          resolvedAssets.push({
            id: photo.id,
            fileName: photo.filename,
            folderName: folder.name,
            provider: 'EXTERNAL',
            downloadUrl: null,
            signed: false,
            error: 'Legacy broken/simulated URL cannot be downloaded.',
          });
          continue;
        }

        resolvedAssets.push({
          id: photo.id,
          fileName: photo.filename,
          folderName: folder.name,
          provider: 'EXTERNAL',
          downloadUrl: photo.url || null,
          signed: false,
        });
      }
    }

    return {
      success: true,
      assets: resolvedAssets,
    };
  } catch (error: unknown) {
    console.error('[RESOLVE_SELECTION_DOWNLOAD_URLS_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to resolve download links.',
    };
  }
}

/**
 * Public Client Action: Mints a short-lived signed stream gateway ticket for Google Drive
 * single-file or part-wise ZIP downloads without proxying media bytes through Vercel.
 */
export async function createDriveStreamTicketAction(
  selectionId: string,
  options: {
    mode: 'single' | 'zip';
    itemId?: string;
    part?: number;
    batchSize?: number;
    pinCode?: string;
  }
): Promise<{
  success: boolean;
  url?: string;
  fileName?: string;
  error?: string;
  paymentRequired?: boolean;
  balanceDue?: number;
}> {
  try {
    const gatewayBaseUrl = normalizeStreamGatewayUrl(process.env.STREAM_GATEWAY_URL);
    const gatewaySecret = resolveStreamGatewaySecret(process.env);

    if (!gatewayBaseUrl || !gatewaySecret) {
      return {
        success: false,
        error: 'Google Drive streaming gateway is not configured on the server.',
      };
    }

    const pinBoard = await prisma.clientSelection.findFirst({
      where: { id: selectionId, deletedAt: null },
      select: {
        id: true,
        tenantId: true,
        pinCode: true,
        pinFailedAttempts: true,
        pinLockedUntil: true,
      },
    });
    if (!pinBoard) {
      return { success: false, error: 'Selection gallery not found.' };
    }

    const pinCheck = await verifyPublicBoardPinAccess(pinBoard, options.pinCode);
    if (!pinCheck.ok) {
      return { success: false, error: pinCheck.error || 'Invalid PIN code entered.' };
    }

    const gate = await loadDriveSelectionGateAndAssets({
      selectionId,
      pinCode: options.pinCode,
      skipPinCheck: true,
    });

    if (!gate.ok || !gate.board) {
      return {
        success: false,
        error: gate.error || 'Download is not authorized for this gallery.',
        paymentRequired: gate.paymentRequired,
        balanceDue: gate.balanceDue,
      };
    }

    if (gate.driveFiles.length === 0) {
      return {
        success: false,
        error: 'No Google Drive files found in this gallery.',
      };
    }

    if (options.mode === 'single') {
      const targetItemId = (options.itemId || '').trim();
      const match = gate.driveFiles.find((f) => f.id === targetItemId);
      if (!match) {
        return {
          success: false,
          error: 'Requested Google Drive file was not found in this gallery.',
        };
      }

      const ticket = signStreamTicket(
        {
          selectionId: gate.board.id,
          tenantId: gate.board.tenantId,
          mode: 'single',
          itemId: match.id,
          ttlSeconds: 600,
        },
        gatewaySecret
      );

      return {
        success: true,
        url: buildStreamGatewayDownloadUrl({
          gatewayBaseUrl,
          mode: 'single',
          ticket,
        }),
        fileName: match.fileName,
      };
    }

    const requestedBatchSize =
      typeof options.batchSize === 'number' &&
      Number.isInteger(options.batchSize) &&
      options.batchSize >= 1
        ? Math.min(200, options.batchSize)
        : 50;
    const requestedPart =
      typeof options.part === 'number' && Number.isInteger(options.part) && options.part >= 1
        ? options.part
        : 1;

    const sliced = sliceDriveBatch(
      gate.driveFiles,
      gate.board.title,
      requestedPart,
      requestedBatchSize
    );

    if (!sliced || sliced.files.length === 0) {
      return {
        success: false,
        error: 'Requested download part has no Google Drive files.',
      };
    }

    const ticket = signStreamTicket(
      {
        selectionId: gate.board.id,
        tenantId: gate.board.tenantId,
        mode: 'zip',
        part: sliced.partNumber,
        batchSize: requestedBatchSize,
        ttlSeconds: 600,
      },
      gatewaySecret
    );

    return {
      success: true,
      url: buildStreamGatewayDownloadUrl({
        gatewayBaseUrl,
        mode: 'zip',
        ticket,
      }),
      fileName: sliced.zipFilename,
    };
  } catch (error: unknown) {
    console.error('[CREATE_DRIVE_STREAM_TICKET_ERROR]', (error as Error)?.message || 'Internal error');
    return {
      success: false,
      error: (error as Error)?.message || 'Failed to issue streaming download ticket.',
    };
  }
}

/**
 * High-Resolution Master Download Gatekeeper:
 * Strictly enforces finance verification before releasing high-resolution master archives.
 * If the linked EventBooking has an Invoice with balanceDue > 0, halts delivery with PaymentRequiredError.
 */
export async function downloadMasterZipAction(selectionId: string, pinCode?: string) {
  try {
    if (!selectionId) {
      return { success: false, error: 'Selection gallery ID is required.' };
    }

    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, deletedAt: null },
      include: {
        eventBooking: {
          include: {
            invoice: {
              select: {
                id: true,
                invoiceNumber: true,
                balanceDue: true,
                grandTotal: true,
                status: true,
              },
            },
          },
        },
        items: {
          include: {
            storageRecord: true,
          },
        },
        galleryFolders: {
          include: {
            photos: true,
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection gallery not found.' };
    }

    // Verify PIN / signed unlock cookie
    const pinCheck = await verifyPublicBoardPinAccess(board, pinCode);
    if (!pinCheck.ok) {
      return { success: false, error: pinCheck.error || 'Invalid PIN code entered.' };
    }

    // Strict Payment Gatekeeper Check
    const invoice = board.eventBooking?.invoice;
    const balanceDue = invoice?.balanceDue ? Number(invoice.balanceDue) : 0;

    if (balanceDue > 0) {
      return {
        success: false,
        error: `PaymentRequiredError: Full payment of invoice balance (₹${balanceDue.toLocaleString('en-IN')}) is required before high-resolution master downloads can be released.`,
        paymentRequired: true,
        balanceDue,
        invoiceNumber: invoice?.invoiceNumber,
      };
    }

    if (!board.allowDownloads) {
      return {
        success: false,
        error: 'High-resolution downloads are not enabled for this gallery by the studio.',
      };
    }

    const metrics = buildUnifiedBoardDeduplication(board);
    const downloadAssets = [
      ...board.items
        .filter((i) => i.status === SelectionItemStatus.SELECTED)
        .map((i) => ({
          id: i.id,
          fileName: i.storageRecord.fileName,
          url: i.storageRecord.url,
          sizeBytes: i.storageRecord.sizeBytes,
          mimeType: i.storageRecord.mimeType,
        })),
      ...metrics.unmatchedGalleryPhotos
        .filter((p) => p.isSelected)
        .map((p) => ({
          id: p.id,
          fileName: p.filename,
          url: p.url,
          sizeBytes: 0,
          mimeType: 'image/jpeg',
        })),
    ];

    return {
      success: true,
      data: {
        selectionId: board.id,
        title: board.title,
        totalPhotos: downloadAssets.length,
        assets: downloadAssets,
      },
    };
  } catch (error: unknown) {
    console.error('[DOWNLOAD_MASTER_ZIP_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to process master download request.',
    };
  }
}

/**
 * One-Click Storage Purge Action.
 * Studio Admin: Permanently purges large cloud storage assets (Google Drive folder, S3/R2 objects)
 * after album delivery to eliminate ongoing cloud storage costs, while keeping all database records
 * (customer details, event bookings, selection decisions, notes, Lightroom metadata, and accounting) 100% intact.
 */
export async function purgeSelectionStorageAction(selectionId: string) {
  try {
    const { tenantId, userId } = await authorizeSelectionAdmin({ requireStorageAdmin: true });

    if (!selectionId) {
      return { success: false, error: 'Selection board ID is required.' };
    }

    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, tenantId, deletedAt: null },
      include: {
        customer: true,
        galleryFolders: {
          include: {
            photos: true,
          },
        },
        items: {
          include: {
            storageRecord: true,
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    if (board.isStoragePurged) {
      return {
        success: false,
        error: `Cloud storage for "${board.title}" has already been purged.`,
      };
    }

    // 1. Collect ALL cloud asset references: originals + Stage 4A preview/watermarked derivatives
    const allRefs: string[] = [];

    board.galleryFolders.forEach((folder) => {
      folder.photos.forEach((photo) => {
        if (photo.url) allRefs.push(photo.url);
        if (photo.previewStorageKey) allRefs.push(photo.previewStorageKey);
        if (photo.watermarkedStorageKey) allRefs.push(photo.watermarkedStorageKey);
      });
    });

    board.items.forEach((item) => {
      const sr = item.storageRecord;
      if (!sr) return;
      if (sr.externalFileId) allRefs.push(sr.externalFileId);
      if (sr.url) allRefs.push(sr.url);
      if (sr.previewStorageKey) allRefs.push(sr.previewStorageKey);
      if (sr.watermarkedStorageKey) allRefs.push(sr.watermarkedStorageKey);
    });

    const uniqueRefs = Array.from(new Set(allRefs.map((u) => u.trim()).filter(Boolean)));

    // 2. Resolve tenant storage integration credentials
    const integration = await getDecryptedStorageCredentialsInternal(tenantId);
    let deletedFilesCount = 0;
    let failedDeletesCount = 0;

    if (integration) {
      // Google Drive BYOS
      if (integration.provider === StorageProvider.GOOGLE_DRIVE && integration.credentials) {
        let folderDeleted = false;

        // 1a. Delete isolated Stage 4A folder tree IDs if tracked
        const trackedFolderIds = Array.from(
          new Set(
            [
              board.driveOriginalsFolderId,
              board.drivePreviewFolderId,
              board.driveWatermarkedFolderId,
            ]
              .map((id) => (id ? extractGoogleDriveId(id) || id.trim() : null))
              .filter((id): id is string => Boolean(id))
          )
        );
        for (const fId of trackedFolderIds) {
          try {
            const ok = await deleteDriveFolder(fId, integration.credentials);
            if (ok) folderDeleted = true;
          } catch (folderErr: unknown) {
            console.warn('[PURGE_GDRIVE_STAGE4A_FOLDER_WARN]', (folderErr as Error)?.message || folderErr);
          }
        }

        // 1b. Locate and permanently delete the dedicated project folder from Google Drive
        try {
          const driveClient = getGoogleDriveClient(integration.credentials);
          const customerName = board.customer
            ? [board.customer.firstName, board.customer.lastName].filter(Boolean).join(' ').trim() || 'Customer'
            : 'Customer';
          const selectionTitle = board.title?.trim() || 'Selection Gallery';
          const customerFolderName = `${customerName} - ${selectionTitle}`;
          const cleanParentId = integration.credentials.folderId
            ? extractGoogleDriveId(integration.credentials.folderId) || integration.credentials.folderId.trim()
            : null;

          const escapedName = customerFolderName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
          let query = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and name = '${escapedName}'`;
          if (cleanParentId) {
            query += ` and '${cleanParentId}' in parents`;
          }

          const listRes = await driveClient.files.list({
            q: query,
            fields: 'files(id, name)',
            spaces: 'drive',
            supportsAllDrives: true,
            includeItemsFromAllDrives: true,
            pageSize: 5,
          });

          if (listRes.data.files && listRes.data.files.length > 0) {
            for (const folder of listRes.data.files) {
              if (folder.id) {
                const ok = await deleteDriveFolder(folder.id, integration.credentials);
                if (ok) folderDeleted = true;
              }
            }
          }
        } catch (folderDelErr: unknown) {
          console.warn('[PURGE_GDRIVE_PROJECT_FOLDER_WARN]', (folderDelErr as Error)?.message || folderDelErr);
        }

        // 2. Batch-delete individual Drive file IDs (originals + preview/watermarked derivatives)
        const driveFileIds = Array.from(
          new Set(
            uniqueRefs
              .map((ref) => (isValidDriveFileId(ref) ? ref : extractGoogleDriveId(ref)))
              .filter((id): id is string => Boolean(id))
          )
        );

        if (driveFileIds.length > 0) {
          const result = await batchDeleteDriveAssets(driveFileIds, integration.credentials);
          deletedFilesCount += result.successCount;
          if (!folderDeleted && result.failureCount > 0) {
            failedDeletesCount += result.failureCount;
          }
        }

        if (folderDeleted && deletedFilesCount === 0) {
          deletedFilesCount = uniqueRefs.length;
        }
      } else if (
        (integration.provider === StorageProvider.AWS_S3 || integration.provider === StorageProvider.CLOUDFLARE_R2) &&
        integration.credentials
      ) {
        // S3 or Cloudflare R2
        const { credentials, provider } = integration;
        const isR2 = provider === StorageProvider.CLOUDFLARE_R2;
        const endpoint = isR2
          ? `https://${credentials.accountId}.r2.cloudflarestorage.com`
          : credentials.endpoint || undefined;
        const region = isR2 ? 'auto' : credentials.region || 'ap-south-1';

        const s3Client = new S3Client({
          region,
          endpoint,
          credentials: {
            accessKeyId: credentials.accessKeyId,
            secretAccessKey: credentials.secretAccessKey,
          },
        });

        // Extract and deduplicate tenant-scoped object keys (originals + preview + watermarked)
        const objectKeys = Array.from(
          new Set(
            uniqueRefs
              .map((ref) => {
                try {
                  if (ref.startsWith('http')) {
                    const extracted = extractS3OrR2KeyFromUrl(ref, credentials, tenantId);
                    if (extracted) return extracted.replace(/^\/+/, '');
                    const parsed = new URL(ref);
                    return parsed.pathname.replace(/^\/+/, '');
                  }
                  return ref.replace(/^\/+/, '');
                } catch {
                  return null;
                }
              })
              .filter((key): key is string => Boolean(key && key.includes(tenantId)))
          )
        );

        if (objectKeys.length > 0) {
          const chunks = chunkArray(objectKeys, 1000);
          for (const keyChunk of chunks) {
            try {
              const deleteResult = await s3Client.send(
                new DeleteObjectsCommand({
                  Bucket: credentials.bucket,
                  Delete: {
                    Objects: keyChunk.map((Key) => ({ Key })),
                    Quiet: true,
                  },
                })
              );
              const errCount = deleteResult.Errors?.length || 0;
              failedDeletesCount += errCount;
              deletedFilesCount += keyChunk.length - errCount;
            } catch (s3Err: unknown) {
              console.error('[PURGE_S3_STORAGE_CHUNK_ERROR]', (s3Err as Error)?.message || s3Err);
              failedDeletesCount += keyChunk.length;
            }
          }
        }
      }
    }

    if (failedDeletesCount > 0) {
      return {
        success: false,
        error: `Cloud purge incomplete: ${failedDeletesCount} object(s) could not be deleted (${deletedFilesCount} deleted). Please verify cloud credentials and retry.`,
      };
    }

    // 3. Mark the selection board as storage purged in DB only once all batches succeed
    const now = new Date();
    const updated = await prisma.clientSelection.update({
      where: { id: selectionId },
      data: {
        isStoragePurged: true,
        purgedAt: now,
      },
    });

    await prisma.activityTimeline
      .create({
        data: {
          tenantId,
          entityType: 'CUSTOMER',
          entityId: board.customerId,
          action: 'SELECTION_STORAGE_PURGED',
          notes: `Purged cloud storage (${deletedFilesCount} tracked object(s)) for "${board.title}".`,
          metadata: { actorUserId: userId, selectionId: board.id, deletedFilesCount, totalTracked: uniqueRefs.length },
        },
      })
      .catch((err) => console.warn('[SELECTION_PURGE_AUDIT_WARN]', err));

    // 4. Revalidate paths
    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    revalidatePath(`/gallery/selection/${selectionId}`);
    revalidatePath(`/customers/${board.customerId}`);

    return {
      success: true,
      data: serializePrisma({
        id: updated.id,
        title: updated.title,
        isStoragePurged: updated.isStoragePurged,
        purgedAt: updated.purgedAt,
        deletedFilesCount,
        totalTracked: uniqueRefs.length,
      }),
    };
  } catch (error: unknown) {
    console.error('[PURGE_SELECTION_STORAGE_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to purge cloud storage for this selection board.',
    };
  }
}

const unlockClientSelectionSchema = z.object({
  selectionId: z.string().uuid('Invalid selection ID'),
  operatorNotes: z.string().min(1, 'Please provide notes/instructions for the client explaining what needs to be changed.'),
});

/**
 * Studio Operator Action: Unlocks a submitted or locked client selection board,
 * reverting status to IN_PROGRESS and setting operator notes so the client can modify selections.
 */
export async function unlockClientSelectionAction(selectionId: string, operatorNotes: string) {
  try {
    const { tenantId, userId } = await authorizeSelectionAdmin();
    const validated = unlockClientSelectionSchema.parse({ selectionId, operatorNotes });

    const board = await prisma.clientSelection.findFirst({
      where: { id: validated.selectionId, tenantId, deletedAt: null },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    const updated = await prisma.clientSelection.update({
      where: { id: validated.selectionId },
      data: {
        isSelectionLocked: false,
        status: SelectionStatus.IN_PROGRESS,
        operatorNotes: validated.operatorNotes.trim(),
      },
    });

    await prisma.activityTimeline
      .create({
        data: {
          tenantId,
          entityType: 'CUSTOMER',
          entityId: board.customerId,
          action: 'SELECTION_UNLOCKED',
          notes: `Unlocked "${board.title}" for client revisions. Studio Note: ${validated.operatorNotes.trim()}`,
          metadata: { actorUserId: userId, selectionId: board.id },
        },
      })
      .catch((err) => console.warn('[SELECTION_UNLOCK_AUDIT_WARN]', err));

    revalidatePath('/operations');
    revalidatePath('/operations/selections');
    revalidatePath(`/gallery/selection/${validated.selectionId}`);
    revalidatePath(`/customers/${board.customerId}`);

    return {
      success: true,
      message: 'Selection board has been unlocked and sent back to the client for revisions.',
      data: serializePrisma(updated),
    };
  } catch (error: unknown) {
    console.error('[UNLOCK_CLIENT_SELECTION_ERROR]', error);
    return {
      success: false,
      error: (error as Error).message || 'Failed to unlock selection board.',
    };
  }
}

const driveFolderAccessSchema = z.object({
  selectionId: z.string().uuid('Invalid selection board ID'),
  target: z.enum(['preview', 'originals']),
  action: z.enum(['unlock', 'revoke']),
});

/**
 * Studio Owner/Admin Action: Unlocks or revokes folder-level Google Drive `anyone/reader`
 * permissions on isolated `preview/` or `originals/` folders in a single Drive API flow.
 */
export async function unlockOrRevokeDriveAccessAction(
  input: z.infer<typeof driveFolderAccessSchema>
) {
  try {
    const { tenantId } = await authorizeBoardDriveManager();
    const validated = driveFolderAccessSchema.parse(input);

    const board = await prisma.clientSelection.findFirst({
      where: { id: validated.selectionId, tenantId, deletedAt: null },
      include: {
        eventBooking: {
          select: {
            id: true,
            invoice: {
              select: { balanceDue: true },
            },
          },
        },
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    const balanceDue = board.eventBooking?.invoice?.balanceDue
      ? Number(board.eventBooking.invoice.balanceDue)
      : 0;

    const targetFolderId =
      validated.target === 'originals' ? board.driveOriginalsFolderId : board.drivePreviewFolderId;

    if (!targetFolderId) {
      return {
        success: false,
        error:
          validated.target === 'originals'
            ? 'This gallery does not have an isolated Google Drive originals folder.'
            : 'This gallery does not have an isolated Google Drive preview folder.',
      };
    }

    if (validated.action === 'unlock') {
      if (balanceDue > 0) {
        return {
          success: false,
          error: `Invoice balance of ₹${balanceDue.toLocaleString('en-IN')} is still unpaid. Clear balance to ₹0 before unlocking Google Drive folders.`,
        };
      }
      if (validated.target === 'originals' && !board.allowDownloads) {
        return {
          success: false,
          error: 'Enable downloads on this board before unlocking the original Google Drive folder.',
        };
      }
    }

    const credentials = await getDecryptedTenantDriveCredentials(tenantId);
    if (!credentials) {
      return {
        success: false,
        error: 'Active Google Drive BYOS connection not found. Please reconnect Google Drive in Settings -> Cloud Storage.',
      };
    }

    const enableAccess = validated.action === 'unlock';
    const driveRes = await setDriveFolderAnyoneAccess(credentials, targetFolderId, enableAccess);

    const updated = await prisma.clientSelection.update({
      where: { id: board.id },
      data:
        validated.target === 'originals'
          ? {
              driveOriginalsShared: enableAccess,
              driveOriginalsSharedAt: enableAccess ? new Date() : null,
              driveFolderUrl: enableAccess
                ? driveRes.webViewLink ||
                  board.driveFolderUrl ||
                  `https://drive.google.com/drive/folders/${encodeURIComponent(targetFolderId)}`
                : null,
            }
          : {
              drivePreviewShared: enableAccess,
            },
    });

    revalidatePath(`/gallery/selection/${board.id}`);
    revalidatePath('/operations/selections');
    if (board.eventBooking?.id) {
      revalidatePath(`/operations/bookings/${board.eventBooking.id}`);
    }

    return {
      success: true,
      data: serializePrisma({
        id: updated.id,
        driveOriginalsShared: updated.driveOriginalsShared,
        drivePreviewShared: updated.drivePreviewShared,
        driveFolderUrl: updated.driveFolderUrl,
      }),
    };
  } catch (error: unknown) {
    console.error('[DRIVE_FOLDER_ACCESS_ERROR]', (error as Error)?.message);
    return {
      success: false,
      error: (error as Error)?.message || 'Failed to update Google Drive folder access.',
    };
  }
}

/**
 * Toggles `allowDownloads` on a selection/delivery board.
 * If turned OFF while an isolated Drive `originals/` folder is shared, revokes Drive access atomically first.
 */
export async function toggleSelectionAllowDownloadsAction(
  selectionId: string,
  allowDownloads: boolean
) {
  try {
    const { tenantId } = await authorizeBoardDriveManager();
    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, tenantId, deletedAt: null },
      select: {
        id: true,
        eventBookingId: true,
        driveOriginalsFolderId: true,
        driveOriginalsShared: true,
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    let revokeUpdate: {
      driveOriginalsShared?: boolean;
      driveOriginalsSharedAt?: Date | null;
      driveFolderUrl?: string | null;
    } = {};

    if (!allowDownloads && board.driveOriginalsShared && board.driveOriginalsFolderId) {
      const credentials = await getDecryptedTenantDriveCredentials(tenantId);
      if (!credentials) {
        return {
          success: false,
          error: 'Could not revoke Google Drive originals access because Google Drive BYOS connection is inactive.',
        };
      }
      await setDriveFolderAnyoneAccess(credentials, board.driveOriginalsFolderId, false);
      revokeUpdate = {
        driveOriginalsShared: false,
        driveOriginalsSharedAt: null,
        driveFolderUrl: null,
      };
    }

    const updated = await prisma.clientSelection.update({
      where: { id: board.id },
      data: {
        allowDownloads,
        ...revokeUpdate,
      },
    });

    revalidatePath(`/gallery/selection/${board.id}`);
    revalidatePath('/operations/selections');
    if (board.eventBookingId) {
      revalidatePath(`/operations/bookings/${board.eventBookingId}`);
    }

    return {
      success: true,
      data: serializePrisma({
        id: updated.id,
        allowDownloads: updated.allowDownloads,
        driveOriginalsShared: updated.driveOriginalsShared,
        driveFolderUrl: updated.driveFolderUrl,
      }),
    };
  } catch (error: unknown) {
    console.error('[TOGGLE_ALLOW_DOWNLOADS_ERROR]', (error as Error)?.message);
    return {
      success: false,
      error: (error as Error)?.message || 'Failed to update download permissions.',
    };
  }
}
