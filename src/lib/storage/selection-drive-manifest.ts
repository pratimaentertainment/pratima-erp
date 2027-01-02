import { prisma } from '@/lib/prisma';
import { StorageProvider } from '@prisma/client';
import { decryptData } from '@/lib/security/encryption';
import {
  deduplicateFilename,
  extractDriveFileIdPure,
  formatZipPartFilename,
  isValidDriveFileId,
  sanitizeDownloadFilename,
  splitIntoDownloadBatches,
} from '@/lib/storage/download-utils';
import { getFreshGoogleDriveAccessToken } from '@/services/storage/google-drive.service';

export interface ResolvedDriveStreamAsset {
  id: string;
  driveFileId: string;
  fileName: string;
  zipPath: string;
  integrationId: string | null;
}

export interface SelectionDriveGateResult {
  ok: boolean;
  status: number;
  error?: string;
  paymentRequired?: boolean;
  balanceDue?: number;
  board?: {
    id: string;
    tenantId: string;
    title: string;
    pinCode: string | null;
    allowDownloads: boolean;
  };
  driveFiles: ResolvedDriveStreamAsset[];
}

/**
 * Loads a ClientSelection board with items, gallery folders, and invoice balance,
 * enforcing live download & payment gates and extracting Google Drive assets in
 * deterministic client gallery order.
 */
export async function loadDriveSelectionGateAndAssets(params: {
  selectionId: string;
  expectedTenantId?: string;
  pinCode?: string | null;
  skipPinCheck?: boolean;
}): Promise<SelectionDriveGateResult> {
  const board = await prisma.clientSelection.findFirst({
    where: {
      id: params.selectionId,
      ...(params.expectedTenantId ? { tenantId: params.expectedTenantId } : {}),
      deletedAt: null,
    },
    include: {
      eventBooking: {
        include: {
          invoice: {
            select: {
              id: true,
              balanceDue: true,
            },
          },
        },
      },
      items: {
        orderBy: { createdAt: 'asc' },
        include: {
          storageRecord: {
            include: {
              integration: {
                select: {
                  id: true,
                  provider: true,
                },
              },
            },
          },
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
    return { ok: false, status: 404, error: 'Selection gallery not found.', driveFiles: [] };
  }

  if (!params.skipPinCheck && board.pinCode && board.pinCode.trim() !== '') {
    if (!params.pinCode || params.pinCode.trim() !== board.pinCode.trim()) {
      return { ok: false, status: 403, error: 'Invalid PIN code entered.', driveFiles: [] };
    }
  }

  const invoice = board.eventBooking?.invoice;
  const balanceDue = invoice?.balanceDue ? Number(invoice.balanceDue) : 0;

  if (balanceDue > 0) {
    return {
      ok: false,
      status: 402,
      error: `Full payment of invoice balance (₹${balanceDue.toLocaleString('en-IN')}) is required before high-resolution downloads can be released.`,
      paymentRequired: true,
      balanceDue,
      driveFiles: [],
    };
  }

  if (!board.allowDownloads) {
    return {
      ok: false,
      status: 403,
      error: 'High-resolution downloads are not enabled for this gallery by the studio.',
      driveFiles: [],
    };
  }

  const seenIds = new Set<string>();
  const seenDriveFileIds = new Set<string>();
  const seenFolderFileKeys = new Set<string>();
  const rawDriveAssets: Array<{
    id: string;
    driveFileId: string;
    fileName: string;
    folderName: string | null;
    integrationId: string | null;
  }> = [];

  // 1. SelectionItem rows (StorageRecord)
  for (const item of board.items) {
    seenIds.add(item.id);
    const sr = item.storageRecord;
    if (!sr) continue;

    const folderKey = `${(item.folderPath || sr.folderPath || 'General').trim().toLowerCase()}::${sr.fileName.trim().toLowerCase()}`;
    seenFolderFileKeys.add(folderKey);

    const provider = sr.integration?.provider;
    if (provider === StorageProvider.AWS_S3 || provider === StorageProvider.CLOUDFLARE_R2) {
      continue;
    }

    const driveId = isValidDriveFileId(sr.externalFileId)
      ? sr.externalFileId!.trim()
      : extractDriveFileIdPure(sr.url);
    if (!driveId) continue;

    seenDriveFileIds.add(driveId);
    rawDriveAssets.push({
      id: item.id,
      driveFileId: driveId,
      fileName: sr.fileName,
      folderName: item.folderPath || sr.folderPath || null,
      integrationId: sr.integrationId || null,
    });
  }

  // 2. Synced GalleryFolder -> GalleryPhoto rows (deduped against SelectionItem rows)
  for (const folder of board.galleryFolders) {
    for (const photo of folder.photos) {
      if (seenIds.has(photo.id)) continue;
      seenIds.add(photo.id);

      const driveId = extractDriveFileIdPure(photo.url);
      if (!driveId) continue;

      const folderKey = `${(folder.name || 'General').trim().toLowerCase()}::${photo.filename.trim().toLowerCase()}`;
      if (seenDriveFileIds.has(driveId) || seenFolderFileKeys.has(folderKey)) {
        continue;
      }

      seenDriveFileIds.add(driveId);
      seenFolderFileKeys.add(folderKey);
      rawDriveAssets.push({
        id: photo.id,
        driveFileId: driveId,
        fileName: photo.filename,
        folderName: folder.name || null,
        integrationId: null,
      });
    }
  }

  // Deduplicate ZIP archive paths per folder identically to client-selection-gallery
  const folderUsedNames = new Map<string, Set<string>>();
  const driveFiles: ResolvedDriveStreamAsset[] = rawDriveAssets.map((asset, index) => {
    const cleanFolder = (asset.folderName || '')
      .split(/[/\\]/)
      .map((seg) => seg.replace(/[^a-zA-Z0-9._ -]/g, '_').trim())
      .filter(Boolean)
      .join('/');

    let usedSet = folderUsedNames.get(cleanFolder);
    if (!usedSet) {
      usedSet = new Set<string>();
      folderUsedNames.set(cleanFolder, usedSet);
    }

    const safeFileName = sanitizeDownloadFilename(asset.fileName, index + 1);
    const uniqueName = deduplicateFilename(safeFileName, usedSet);
    const zipPath = cleanFolder ? `${cleanFolder}/${uniqueName}` : uniqueName;

    return {
      id: asset.id,
      driveFileId: asset.driveFileId,
      fileName: safeFileName,
      zipPath,
      integrationId: asset.integrationId,
    };
  });

  return {
    ok: true,
    status: 200,
    board: {
      id: board.id,
      tenantId: board.tenantId,
      title: board.title,
      pinCode: board.pinCode,
      allowDownloads: board.allowDownloads,
    },
    driveFiles,
  };
}

/**
 * Slices Drive files identically to the client 50-photo batch picker.
 */
export function sliceDriveBatch(
  driveFiles: ResolvedDriveStreamAsset[],
  boardTitle: string,
  part?: number,
  batchSize = 50
): {
  files: ResolvedDriveStreamAsset[];
  zipFilename: string;
  partNumber: number;
  totalParts: number;
} | null {
  if (driveFiles.length === 0) return null;
  const normalizedBatchSize = Math.max(1, Math.min(200, Math.floor(batchSize || 50)));
  const batches = splitIntoDownloadBatches(driveFiles, normalizedBatchSize);
  const requestedPart = part && Number.isInteger(part) && part >= 1 ? part : 1;
  const slice = batches.find((b) => b.part === requestedPart);
  if (!slice) return null;

  return {
    files: slice.items,
    zipFilename: formatZipPartFilename(boardTitle, slice.part, slice.totalParts),
    partNumber: slice.part,
    totalParts: slice.totalParts,
  };
}

/**
 * Resolves fresh short-lived Google Drive OAuth access token for a tenant's Google Drive BYOS integration.
 */
export async function resolveTenantDriveAccessToken(
  tenantId: string,
  preferredIntegrationId?: string | null
): Promise<string | null> {
  let integration = preferredIntegrationId
    ? await prisma.storageIntegration.findFirst({
        where: {
          id: preferredIntegrationId,
          tenantId,
          provider: StorageProvider.GOOGLE_DRIVE,
          isActive: true,
          deletedAt: null,
        },
        select: { id: true, encryptedCredentials: true },
      })
    : null;

  if (!integration) {
    integration = await prisma.storageIntegration.findFirst({
      where: {
        tenantId,
        provider: StorageProvider.GOOGLE_DRIVE,
        isActive: true,
        deletedAt: null,
      },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
      select: { id: true, encryptedCredentials: true },
    });
  }

  if (!integration) {
    return null;
  }

  const decryptedJson = decryptData(integration.encryptedCredentials);
  const credentials = JSON.parse(decryptedJson) as Record<string, any>;
  return getFreshGoogleDriveAccessToken(credentials);
}
