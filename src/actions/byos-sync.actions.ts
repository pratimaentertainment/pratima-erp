'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { serializePrisma } from '@/lib/serialize';
import { getDecryptedStorageCredentialsInternal } from '@/actions/storage.actions';
import { StorageProvider, SelectionItemStatus } from '@prisma/client';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { headers } from 'next/headers';
import {
  convertToDirectDriveLink,
  makeFolderPublic,
  batchMakeDriveAssetsPublic,
  extractGoogleDriveId,
  ensureBoardDerivativeSubfolders,
  getFreshGoogleDriveAccessToken,
  getOrCreatePrivateDriveFolder,
  getOrCreateSubfolderInContainer,
  createDriveResumableUploadSession,
} from '@/services/storage/google-drive.service';
import { buildR2StorageUrl, buildS3StorageUrl } from '@/lib/storage/download-utils';
import { buildDerivativeObjectKey } from '@/lib/storage/derivative-utils';

/**
 * Validates active tenant user session.
 */
async function validateSession() {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.tenantId) {
    throw new Error('Unauthorized: No active tenant session found.');
  }
  return {
    tenantId: user.tenantId as string,
    userId: user.id as string,
  };
}

/**
 * Sanitizes filename to prevent cloud storage key anomalies.
 */
function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

// ============================================================================
// SCHEMAS
// ============================================================================

const derivativeRequestSchema = z.object({
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().nonnegative().optional(),
});

const generatePresignedUrlSchema = z.object({
  selectionId: z.string().uuid('Invalid selection board ID'),
  filename: z.string().min(1, 'Filename is required'),
  mimeType: z.string().optional().default('image/jpeg'),
  folderName: z.string().optional().default('General'),
  fileSize: z.number().nonnegative().optional(),
  preview: derivativeRequestSchema.optional(),
  watermarked: derivativeRequestSchema.optional(),
});

const byosPhotoSchema = z.object({
  filename: z.string().min(1, 'Filename is required'),
  byosUrl: z.string().min(1, 'BYOS Cloud URL is required'),
  externalFileId: z.string().optional().nullable(),
  previewStorageKey: z.string().optional().nullable(),
  watermarkedStorageKey: z.string().optional().nullable(),
  derivativesVersion: z.number().int().positive().optional().nullable(),
  mimeType: z.string().optional().nullable(),
  sizeBytes: z.number().nonnegative().optional().nullable(),
  integrationId: z.string().uuid().optional().nullable(),
  aspectRatio: z.number().optional().nullable(),
  width: z.number().optional().nullable(),
  height: z.number().optional().nullable(),
});

const byosFolderSchema = z.object({
  folderName: z.string().min(1, 'Folder name is required'),
  externalFolderId: z.string().optional().nullable(),
  photos: z.array(byosPhotoSchema),
});

const syncByosGalleryMetadataSchema = z.object({
  selectionId: z.string().uuid('Invalid selection board ID'),
  foldersData: z.array(byosFolderSchema).min(1, 'At least one folder must be provided'),
});

export type ByosPhotoInput = z.infer<typeof byosPhotoSchema>;
export type ByosFolderInput = z.infer<typeof byosFolderSchema>;

// ============================================================================
// SERVER ACTIONS
// ============================================================================

async function resolveCallerOrigin(): Promise<string> {
  let callerOrigin = '';
  try {
    const reqHeaders = await headers();
    callerOrigin = reqHeaders.get('origin') || '';
    if (!callerOrigin) {
      const referer = reqHeaders.get('referer');
      if (referer) {
        callerOrigin = new URL(referer).origin;
      }
    }
    if (!callerOrigin) {
      const host = reqHeaders.get('host');
      if (host) {
        const proto = reqHeaders.get('x-forwarded-proto') || 'https';
        callerOrigin = `${proto}://${host}`;
      }
    }
  } catch {
    // ignore outside HTTP request
  }

  return (
    callerOrigin ||
    (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '') ||
    (process.env.NEXTAUTH_URL || '').trim().replace(/\/+$/, '') ||
    'http://localhost:3000'
  );
}

/**
 * Generates a direct-to-cloud BYOS Pre-signed PUT URL (plus optional Stage 4A
 * `preview/` and `watermarked/` upload URLs).
 * STRICT BYOS RULE: Image binaries are uploaded directly from the browser to cloud storage.
 * Zero bytes touch the Next.js API or Server Action runtime.
 */
export async function generateByosPresignedUrlAction(input: z.infer<typeof generatePresignedUrlSchema>) {
  try {
    const { tenantId } = await validateSession();
    const validated = generatePresignedUrlSchema.parse(input);

    const safeName = sanitizeFileName(validated.filename);
    const cleanFolder = validated.folderName.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'General';
    const basePrefix = `${tenantId}/selections/${validated.selectionId}/${cleanFolder}`;
    const timestamp = Date.now();
    const hasDerivatives = Boolean(validated.preview || validated.watermarked);
    const objectKey = hasDerivatives
      ? buildDerivativeObjectKey(basePrefix, 'originals', `${timestamp}-${safeName}`)
      : `${basePrefix}/${timestamp}-${safeName}`;

    // Check if tenant has BYOS cloud storage configured
    const integration = await getDecryptedStorageCredentialsInternal(tenantId);

    if (integration && (integration.provider === StorageProvider.AWS_S3 || integration.provider === StorageProvider.CLOUDFLARE_R2)) {
      const { provider, credentials } = integration;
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

      const signS3Put = async (key: string, mimeType: string) => {
        const cmd = new PutObjectCommand({
          Bucket: credentials.bucket,
          Key: key,
          ContentType: mimeType,
        });
        return getSignedUrl(s3Client, cmd, { expiresIn: 3600 });
      };

      const uploadUrl = await signS3Put(objectKey, validated.mimeType);

      let previewTarget: { uploadUrl: string; objectKey: string; headers: Record<string, string> } | undefined;
      let watermarkedTarget: { uploadUrl: string; objectKey: string; headers: Record<string, string> } | undefined;

      if (validated.preview) {
        const previewKey = buildDerivativeObjectKey(
          basePrefix,
          'preview',
          `${timestamp}-${sanitizeFileName(validated.preview.filename)}`
        );
        const previewPutUrl = await signS3Put(previewKey, validated.preview.mimeType);
        previewTarget = {
          uploadUrl: previewPutUrl,
          objectKey: previewKey,
          headers: { 'Content-Type': validated.preview.mimeType },
        };
      }

      if (validated.watermarked) {
        const watermarkedKey = buildDerivativeObjectKey(
          basePrefix,
          'watermarked',
          `${timestamp}-${sanitizeFileName(validated.watermarked.filename)}`
        );
        const watermarkedPutUrl = await signS3Put(watermarkedKey, validated.watermarked.mimeType);
        watermarkedTarget = {
          uploadUrl: watermarkedPutUrl,
          objectKey: watermarkedKey,
          headers: { 'Content-Type': validated.watermarked.mimeType },
        };
      }

      const finalUrl = isR2
        ? buildR2StorageUrl(credentials, objectKey)
        : buildS3StorageUrl({ ...credentials, region }, objectKey);

      return {
        success: true,
        data: {
          provider,
          uploadUrl,
          finalUrl,
          objectKey,
          integrationId: integration.id,
          method: 'PUT' as const,
          headers: { 'Content-Type': validated.mimeType },
          ...(previewTarget || watermarkedTarget
            ? {
                derivatives: {
                  ...(previewTarget ? { preview: previewTarget } : {}),
                  ...(watermarkedTarget ? { watermarked: watermarkedTarget } : {}),
                },
              }
            : {}),
        },
      };
    }

    // Google Drive BYOS: Isolate into private originals/ & preview/ + public watermarked/
    if (integration && integration.provider === StorageProvider.GOOGLE_DRIVE) {
      const refreshToken = integration.credentials.refresh_token || integration.credentials.refreshToken;
      if (refreshToken) {
        try {
          const callerOrigin = await resolveCallerOrigin();
          const accessToken = await getFreshGoogleDriveAccessToken(integration.credentials);

          const board = await prisma.clientSelection.findFirst({
            where: { id: validated.selectionId, tenantId, deletedAt: null },
            select: {
              id: true,
              title: true,
              driveOriginalsFolderId: true,
              drivePreviewFolderId: true,
              driveWatermarkedFolderId: true,
              driveFolderUrl: true,
              customer: {
                select: { firstName: true, lastName: true },
              },
            },
          });

          let originalsParentId: string | null = board?.driveOriginalsFolderId || null;
          let previewParentId: string | null = board?.drivePreviewFolderId || null;
          let watermarkedParentId: string | null = board?.driveWatermarkedFolderId || null;

          if (!originalsParentId || !previewParentId || !watermarkedParentId) {
            let boardRootFolderId: string | null = integration.credentials.folderId || null;

            if (board) {
              const customerName = board.customer
                ? [board.customer.firstName, board.customer.lastName].filter(Boolean).join(' ').trim() || 'Customer'
                : 'Customer';
              const selectionTitle = board.title?.trim() || 'Selection Gallery';
              const customerFolderName = `${customerName} - ${selectionTitle}`;
              boardRootFolderId = await getOrCreatePrivateDriveFolder(
                integration.credentials.folderId || null,
                customerFolderName,
                integration.credentials
              );
            }

            const subfolders = await ensureBoardDerivativeSubfolders(
              integration.credentials,
              boardRootFolderId
            );
            originalsParentId = subfolders.originalsFolderId;
            previewParentId = subfolders.previewFolderId;
            watermarkedParentId = subfolders.watermarkedFolderId;

            if (board) {
              await prisma.clientSelection.update({
                where: { id: board.id },
                data: {
                  driveOriginalsFolderId: originalsParentId,
                  drivePreviewFolderId: previewParentId,
                  driveWatermarkedFolderId: watermarkedParentId,
                  driveFolderUrl: board.driveFolderUrl || subfolders.originalsWebViewLink,
                },
              });
            }
          }

          let targetOriginalFolderId = originalsParentId;
          let targetPreviewFolderId = previewParentId;
          let targetWatermarkedFolderId = watermarkedParentId;

          const subfolderName = validated.folderName?.trim();
          if (subfolderName && subfolderName.toLowerCase() !== 'general') {
            const [origSub, prevSub, wmSub] = await Promise.all([
              getOrCreateSubfolderInContainer(integration.credentials, originalsParentId, subfolderName),
              validated.preview
                ? getOrCreateSubfolderInContainer(integration.credentials, previewParentId, subfolderName)
                : Promise.resolve(previewParentId),
              validated.watermarked
                ? getOrCreateSubfolderInContainer(integration.credentials, watermarkedParentId, subfolderName)
                : Promise.resolve(watermarkedParentId),
            ]);
            targetOriginalFolderId = origSub;
            targetPreviewFolderId = prevSub;
            targetWatermarkedFolderId = wmSub;
          }

          const resumableSessionUrl = await createDriveResumableUploadSession({
            accessToken,
            filename: safeName,
            mimeType: validated.mimeType,
            parentFolderId: targetOriginalFolderId,
            origin: callerOrigin,
            fileSize: validated.fileSize,
          });

          let previewUploadUrl: string | undefined;
          let watermarkedUploadUrl: string | undefined;

          if (validated.preview) {
            previewUploadUrl = await createDriveResumableUploadSession({
              accessToken,
              filename: sanitizeFileName(validated.preview.filename),
              mimeType: validated.preview.mimeType,
              parentFolderId: targetPreviewFolderId,
              origin: callerOrigin,
              fileSize: validated.preview.sizeBytes,
            });
          }

          if (validated.watermarked) {
            watermarkedUploadUrl = await createDriveResumableUploadSession({
              accessToken,
              filename: sanitizeFileName(validated.watermarked.filename),
              mimeType: validated.watermarked.mimeType,
              parentFolderId: targetWatermarkedFolderId,
              origin: callerOrigin,
              fileSize: validated.watermarked.sizeBytes,
            });
          }

          return {
            success: true,
            data: {
              provider: integration.provider,
              uploadUrl: resumableSessionUrl,
              finalUrl: '',
              objectKey,
              integrationId: integration.id,
              method: 'PUT' as const,
              headers: {},
              destinationFolderId: targetOriginalFolderId || undefined,
              ...(previewUploadUrl || watermarkedUploadUrl
                ? {
                    derivatives: {
                      ...(previewUploadUrl
                        ? { preview: { uploadUrl: previewUploadUrl, headers: {} } }
                        : {}),
                      ...(watermarkedUploadUrl
                        ? { watermarked: { uploadUrl: watermarkedUploadUrl, headers: {} } }
                        : {}),
                    },
                  }
                : {}),
            },
          };
        } catch (gErr: any) {
          console.error('[BYOS_GDRIVE_SESSION_ERROR]', gErr?.message);
          return {
            success: false,
            error: gErr?.message?.includes('invalid_grant')
              ? 'Google Drive authorization expired or was revoked. Please reconnect Google Drive in Settings -> Cloud Storage (BYOS).'
              : (gErr?.message || 'Failed to initialize Google Drive upload session. Please reconnect Google Drive in Settings -> Cloud Storage (BYOS).'),
          };
        }
      }
      return {
        success: false,
        error: 'Google Drive refresh token is missing. Please reconnect Google Drive in Settings -> Cloud Storage (BYOS).',
      };
    }

    return {
      success: false,
      error:
        'No active Bring Your Own Storage (BYOS) provider is configured. Please connect Google Drive, Cloudflare R2, or AWS S3 in Settings -> Cloud Storage (BYOS) before uploading.',
    };
  } catch (error: any) {
    console.error('[GENERATE_BYOS_PRESIGNED_URL_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to generate BYOS upload authorization.',
    };
  }
}

/**
 * Bulk metadata synchronization action.
 * Receives ONLY structured metadata (folder names, filenames, cloud URLs, dimensions).
 * ZERO binary image data is received or processed here.
 * Executes within a high-performance Prisma transaction.
 */
export async function syncByosGalleryMetadataAction(
  selectionId: string,
  foldersData: ByosFolderInput[]
) {
  try {
    const { tenantId } = await validateSession();
    const validated = syncByosGalleryMetadataSchema.parse({ selectionId, foldersData });

    // Verify tenant ownership of this selection board
    const board = await prisma.clientSelection.findFirst({
      where: { id: validated.selectionId, tenantId, deletedAt: null },
      select: {
        id: true,
        customerId: true,
        eventBookingId: true,
        status: true,
        galleryMode: true,
        driveOriginalsFolderId: true,
        driveOriginalsShared: true,
      },
    });

    if (!board) {
      return { success: false, error: 'Selection board not found or access denied.' };
    }

    // Strict Sanitization: Reject temporary resumable session URLs
    for (const folder of validated.foldersData) {
      for (const photo of folder.photos) {
        if (photo.byosUrl.includes('googleapis.com/upload')) {
          return {
            success: false,
            error: `Corrupted upload URL rejected for "${photo.filename}": Temporary Google Drive resumable session URLs cannot be saved to the database. The client must extract the Drive file ID upon upload completion.`,
          };
        }
      }
    }

    // 1. Google Drive Automation: Intercept payload and check for Google Drive storage
    const integration = await getDecryptedStorageCredentialsInternal(tenantId);
    const isGoogleDrive =
      integration?.provider === StorageProvider.GOOGLE_DRIVE ||
      validated.foldersData.some((f) =>
        f.photos.some(
          (p) =>
            p.byosUrl.includes('drive.google.com') ||
            p.byosUrl.includes('googleusercontent.com')
        )
      );

    // 2. Automate Google Drive Permissions cleanly:
    // For Stage 4A isolated derivative boards, NEVER publicize originalsFolderId or parent folder!
    // Only publicize watermarked derivative IDs (or legacy flat photos without Stage 4A derivatives).
    const isIsolatedDriveBoard = Boolean(board.driveOriginalsFolderId) ||
      validated.foldersData.some((f) => f.photos.some((p) => Boolean(p.derivativesVersion)));

    if (isGoogleDrive && integration?.credentials) {
      if (!isIsolatedDriveBoard) {
        if (integration.credentials.folderId) {
          makeFolderPublic(integration.credentials.folderId, integration.credentials).catch((err) =>
            console.warn('[BYOS_SYNC_MAKE_PARENT_FOLDER_PUBLIC_WARN]', err?.message)
          );
        }

        for (const f of validated.foldersData) {
          if (f.externalFolderId) {
            makeFolderPublic(f.externalFolderId, integration.credentials).catch((err) =>
              console.warn('[BYOS_SYNC_MAKE_SUBFOLDER_PUBLIC_WARN]', err?.message)
            );
          }
        }

        const driveAssetIds = validated.foldersData
          .flatMap((f) => f.photos.map((p) => extractGoogleDriveId(p.byosUrl)))
          .filter((id): id is string => Boolean(id));

        if (driveAssetIds.length > 0) {
          batchMakeDriveAssetsPublic(driveAssetIds, integration.credentials).catch((err) =>
            console.warn('[BYOS_SYNC_BATCH_DRIVE_PUBLIC_WARN]', err?.message)
          );
        }
      } else {
        const legacyOnlyDriveIds = validated.foldersData
          .flatMap((f) =>
            f.photos
              .filter((p) => !p.derivativesVersion)
              .map((p) => extractGoogleDriveId(p.byosUrl))
          )
          .filter((id): id is string => Boolean(id));

        if (legacyOnlyDriveIds.length > 0) {
          batchMakeDriveAssetsPublic(legacyOnlyDriveIds, integration.credentials).catch((err) =>
            console.warn('[BYOS_SYNC_LEGACY_DRIVE_PUBLIC_WARN]', err?.message)
          );
        }
      }
    }

    const transactionResult = await prisma.$transaction(
      async (tx) => {
        let totalFoldersSynced = 0;
        let totalPhotosSynced = 0;

        // Fetch all existing folders for this selection board in a single query
        const existingFolders = await tx.galleryFolder.findMany({
          where: { selectionId: board.id },
          select: { id: true, name: true, externalFolderId: true },
        });

        const folderMap = new Map<
          string,
          { id: string; name: string; externalFolderId: string | null }
        >(existingFolders.map((f) => [f.name.toLowerCase().trim(), f]));

        // Fetch existing GalleryPhoto keys to prevent duplicate gallery tiles on retry/re-upload
        const existingFolderIds = existingFolders.map((f) => f.id);
        const existingGalleryPhotos = existingFolderIds.length > 0
          ? await tx.galleryPhoto.findMany({
              where: { folderId: { in: existingFolderIds } },
              select: { folderId: true, filename: true, url: true },
            })
          : [];
        const seenGalleryPhotoKeys = new Set<string>(
          existingGalleryPhotos.flatMap((gp) => [
            `${gp.folderId}::name::${gp.filename.toLowerCase()}`,
            `${gp.folderId}::url::${gp.url}`,
          ])
        );

        const allPhotosToInsert: Array<{
          tenantId: string;
          folderId: string;
          filename: string;
          url: string;
          previewStorageKey: string | null;
          watermarkedStorageKey: string | null;
          derivativesVersion: number | null;
          isSelected: boolean;
          aspectRatio: number;
          width: number | null;
          height: number | null;
        }> = [];

        const pendingStorageRecords: Array<{
          tenantId: string;
          integrationId: string;
          customerId: string | null;
          eventBookingId: string | null;
          fileName: string;
          externalFileId: string;
          mimeType: string;
          sizeBytes: bigint;
          url: string;
          folderPath: string;
          previewStorageKey: string | null;
          watermarkedStorageKey: string | null;
          derivativesVersion: number | null;
        }> = [];

        for (let folderIdx = 0; folderIdx < validated.foldersData.length; folderIdx++) {
          const folderData = validated.foldersData[folderIdx];
          const cleanFolderName = folderData.folderName.trim() || 'General';
          const key = cleanFolderName.toLowerCase();
          const s3OrR2FolderPrefix =
            integration &&
            (integration.provider === StorageProvider.AWS_S3 ||
              integration.provider === StorageProvider.CLOUDFLARE_R2)
              ? `${tenantId}/selections/${board.id}/${cleanFolderName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'General'}`
              : null;
          const resolvedExternalFolderId =
            (folderData.externalFolderId && folderData.externalFolderId.trim()) ||
            s3OrR2FolderPrefix ||
            null;

          // 1. Locate existing folder in memory or create new GalleryFolder
          let folder = folderMap.get(key);

          if (!folder) {
            const createdFolder = await tx.galleryFolder.create({
              data: {
                tenantId,
                selectionId: board.id,
                eventBookingId: board.eventBookingId,
                name: cleanFolderName,
                externalFolderId: resolvedExternalFolderId,
                order: folderIdx,
              },
              select: { id: true, name: true, externalFolderId: true },
            });
            folder = createdFolder;
            folderMap.set(key, folder);
            totalFoldersSynced++;
          } else if (!folder.externalFolderId && resolvedExternalFolderId) {
            await tx.galleryFolder.update({
              where: { id: folder.id },
              data: { externalFolderId: resolvedExternalFolderId },
            });
            folder = { ...folder, externalFolderId: resolvedExternalFolderId };
            folderMap.set(key, folder);
          }

          // 2. Accumulate photos & matching unified StorageRecord rows (deduped on retry/re-upload)
          if (folderData.photos.length > 0) {
            for (const photo of folderData.photos) {
              const directUrl = convertToDirectDriveLink(photo.byosUrl);
              const nameKey = `${folder.id}::name::${photo.filename.toLowerCase()}`;
              const urlKey = `${folder.id}::url::${directUrl}`;
              if (!seenGalleryPhotoKeys.has(nameKey) && !seenGalleryPhotoKeys.has(urlKey)) {
                seenGalleryPhotoKeys.add(nameKey);
                seenGalleryPhotoKeys.add(urlKey);
                allPhotosToInsert.push({
                  tenantId,
                  folderId: folder.id,
                  filename: photo.filename,
                  url: directUrl,
                  previewStorageKey: photo.previewStorageKey || null,
                  watermarkedStorageKey: photo.watermarkedStorageKey || null,
                  derivativesVersion: photo.derivativesVersion ?? null,
                  isSelected: false,
                  aspectRatio: photo.aspectRatio || 1.0,
                  width: photo.width ? Math.round(photo.width) : null,
                  height: photo.height ? Math.round(photo.height) : null,
                });
              }

              const resolvedIntegrationId = photo.integrationId || integration?.id;
              if (resolvedIntegrationId) {
                const resolvedExternalId =
                  (photo.externalFileId && photo.externalFileId.trim()) ||
                  extractGoogleDriveId(photo.byosUrl) ||
                  directUrl;

                pendingStorageRecords.push({
                  tenantId,
                  integrationId: resolvedIntegrationId,
                  customerId: board.customerId || null,
                  eventBookingId: board.eventBookingId || null,
                  fileName: photo.filename,
                  externalFileId: resolvedExternalId,
                  mimeType: (photo.mimeType || 'image/jpeg').trim() || 'image/jpeg',
                  sizeBytes: BigInt(Math.max(0, Math.round(photo.sizeBytes || 0))),
                  url: directUrl,
                  folderPath: cleanFolderName,
                  previewStorageKey: photo.previewStorageKey || null,
                  watermarkedStorageKey: photo.watermarkedStorageKey || null,
                  derivativesVersion: photo.derivativesVersion ?? null,
                });
              }
            }
          }
        }

        // 3. Bulk insert all photos across folders in a single operation
        if (allPhotosToInsert.length > 0) {
          const res = await tx.galleryPhoto.createMany({
            data: allPhotosToInsert,
          });
          totalPhotosSynced = res.count;
        }

        // 3b. Unify Upload-Once StorageRecord rows (duplicate-safe within tenant) & link SelectionItem rows
        let totalStorageRecordsSynced = 0;
        let totalSelectionItemsSynced = 0;
        if (pendingStorageRecords.length > 0) {
          const candidateExternalIds = Array.from(
            new Set(pendingStorageRecords.map((r) => r.externalFileId))
          );
          const candidateUrls = Array.from(new Set(pendingStorageRecords.map((r) => r.url)));

          const existingRecords = await tx.storageRecord.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { externalFileId: { in: candidateExternalIds } },
                { url: { in: candidateUrls } },
              ],
            },
            select: {
              id: true,
              externalFileId: true,
              url: true,
            },
          });

          const existingExternalIds = new Set(existingRecords.map((r) => r.externalFileId));
          const existingUrls = new Set(
            existingRecords.map((r) => r.url).filter((u): u is string => Boolean(u))
          );

          const deduplicatedRecords = pendingStorageRecords.filter((rec) => {
            if (existingExternalIds.has(rec.externalFileId) || existingUrls.has(rec.url)) {
              return false;
            }
            existingExternalIds.add(rec.externalFileId);
            existingUrls.add(rec.url);
            return true;
          });

          if (deduplicatedRecords.length > 0) {
            const srRes = await tx.storageRecord.createMany({
              data: deduplicatedRecords,
            });
            totalStorageRecordsSynced = srRes.count;
          }

          // Re-query all matching StorageRecord IDs (existing + newly created) and unify into SelectionItem
          const allMatchedRecords = await tx.storageRecord.findMany({
            where: {
              tenantId,
              deletedAt: null,
              OR: [
                { externalFileId: { in: candidateExternalIds } },
                { url: { in: candidateUrls } },
              ],
            },
            select: {
              id: true,
              externalFileId: true,
              url: true,
              folderPath: true,
            },
          });

          const recordByExtId = new Map<string, string>();
          const recordByUrl = new Map<string, string>();
          for (const rec of allMatchedRecords) {
            if (rec.externalFileId) recordByExtId.set(rec.externalFileId, rec.id);
            if (rec.url) recordByUrl.set(rec.url, rec.id);
          }

          const selectionItemMap = new Map<
            string,
            {
              tenantId: string;
              selectionId: string;
              storageRecordId: string;
              folderPath: string | null;
              status: SelectionItemStatus;
              isFavorite: boolean;
            }
          >();

          for (const pending of pendingStorageRecords) {
            const storageRecordId =
              recordByExtId.get(pending.externalFileId) || recordByUrl.get(pending.url);
            if (!storageRecordId || selectionItemMap.has(storageRecordId)) continue;
            selectionItemMap.set(storageRecordId, {
              tenantId,
              selectionId: board.id,
              storageRecordId,
              folderPath: pending.folderPath || 'General',
              status: SelectionItemStatus.PENDING,
              isFavorite: false,
            });
          }

          if (selectionItemMap.size > 0) {
            const itemRes = await tx.selectionItem.createMany({
              data: Array.from(selectionItemMap.values()),
              skipDuplicates: true,
            });
            totalSelectionItemsSynced = itemRes.count;
          }
        }

        // 4. Transition board status if in DRAFT (covers both SELECTION and DELIVERY)
        if (board.status === 'DRAFT') {
          await tx.clientSelection.update({
            where: { id: board.id },
            data: { status: 'SHARED', updatedAt: new Date() },
          });
        } else {
          await tx.clientSelection.update({
            where: { id: board.id },
            data: { updatedAt: new Date() },
          });
        }

        return {
          totalFoldersSynced,
          totalPhotosSynced,
          totalStorageRecordsSynced,
          totalSelectionItemsSynced,
        };
      },
      { timeout: 15000 }
    );

    revalidatePath(`/gallery/selection/${validated.selectionId}`);
    revalidatePath(`/operations/selections`);
    if (board.eventBookingId) {
      revalidatePath(`/operations/bookings/${board.eventBookingId}`);
    }

    return {
      success: true,
      data: serializePrisma(transactionResult),
    };
  } catch (error: any) {
    console.error('[SYNC_BYOS_GALLERY_METADATA_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to synchronize BYOS gallery metadata.',
    };
  }
}

/**
 * Automatically repairs and patches any legacy Google Drive URLs in the database
 * from 'uc?export=view&id=FILE_ID' to the reliable Google Drive Thumbnail API format:
 * 'https://drive.google.com/thumbnail?id=FILE_ID&sz=w2500'.
 */
export async function patchLegacyGoogleDriveUrlsAction() {
  try {
    const { tenantId } = await validateSession();

    const legacyPhotos = await prisma.galleryPhoto.findMany({
      where: {
        tenantId,
        OR: [
          { url: { contains: 'uc?export=view' } },
          { url: { contains: 'drive.google.com/uc' } },
        ],
      },
      select: {
        id: true,
        url: true,
      },
    });

    let patchedCount = 0;
    const CHUNK_SIZE = 50;

    const photoUpdates: Array<{ id: string; url: string }> = [];
    for (const photo of legacyPhotos) {
      const newUrl = convertToDirectDriveLink(photo.url);
      if (newUrl && newUrl !== photo.url) {
        photoUpdates.push({ id: photo.id, url: newUrl });
      }
    }

    for (let i = 0; i < photoUpdates.length; i += CHUNK_SIZE) {
      const chunk = photoUpdates.slice(i, i + CHUNK_SIZE);
      await prisma.$transaction(
        chunk.map((item) =>
          prisma.galleryPhoto.update({
            where: { id: item.id },
            data: { url: item.url },
          })
        )
      );
    }
    patchedCount += photoUpdates.length;

    // Also patch StorageRecord records if any
    const legacyStorageRecords = await prisma.storageRecord.findMany({
      where: {
        tenantId,
        OR: [
          { url: { contains: 'uc?export=view' } },
          { url: { contains: 'drive.google.com/uc' } },
        ],
      },
      select: {
        id: true,
        url: true,
      },
    });

    const recordUpdates: Array<{ id: string; url: string }> = [];
    for (const record of legacyStorageRecords) {
      const newUrl = convertToDirectDriveLink(record.url);
      if (newUrl && newUrl !== record.url) {
        recordUpdates.push({ id: record.id, url: newUrl });
      }
    }

    for (let i = 0; i < recordUpdates.length; i += CHUNK_SIZE) {
      const chunk = recordUpdates.slice(i, i + CHUNK_SIZE);
      await prisma.$transaction(
        chunk.map((item) =>
          prisma.storageRecord.update({
            where: { id: item.id },
            data: { url: item.url },
          })
        )
      );
    }
    patchedCount += recordUpdates.length;

    if (patchedCount > 0) {
      revalidatePath('/operations/selections');
    }

    return {
      success: true,
      data: {
        patchedCount,
      },
    };
  } catch (error: any) {
    console.error('[PATCH_LEGACY_DRIVE_URLS_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to patch legacy Google Drive URLs.',
    };
  }
}

/**
 * Strictly audits and force-publicizes Google Drive permissions for all folders and photos
 * associated with a specific ClientSelection gallery.
 * Guarantees that any legacy upload or skipped folder/file permission is converted to
 * public ('anyone with the link' reader) and URLs are normalized to the Thumbnail API.
 */
export async function forcePublicizeGalleryAction(selectionId: string) {
  try {
    const { tenantId } = await validateSession();

    if (!selectionId) {
      return { success: false, error: 'Selection ID is required.' };
    }

    // 1. Fetch selection board with its folders and photos
    const board = await prisma.clientSelection.findFirst({
      where: { id: selectionId, tenantId, deletedAt: null },
      include: {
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

    // 2. Resolve Google Drive credentials
    const integration = await getDecryptedStorageCredentialsInternal(tenantId);
    if (!integration || integration.provider !== StorageProvider.GOOGLE_DRIVE || !integration.credentials) {
      return {
        success: true,
        data: {
          message: 'Tenant storage is not Google Drive (or BYOS credentials not configured). No Drive permissions to update.',
          foldersProcessed: 0,
          photosAudited: 0,
          permissionsGranted: 0,
        },
      };
    }

    let foldersProcessed = 0;
    let permissionsGranted = 0;

    // 3. Make parent storage folder public if configured
    if (integration.credentials.folderId) {
      const parentOk = await makeFolderPublic(integration.credentials.folderId, integration.credentials);
      if (parentOk) foldersProcessed++;
    }

    // 4. Collect all photo URLs from GalleryPhotos and SelectionItems
    const allUrls: string[] = [];

    // GalleryPhoto records
    board.galleryFolders.forEach((folder) => {
      folder.photos.forEach((photo) => {
        if (photo.url) allUrls.push(photo.url);
      });
    });

    // SelectionItem -> StorageRecord
    board.items.forEach((item) => {
      if (item.storageRecord?.url) allUrls.push(item.storageRecord.url);
    });

    const uniqueUrls = Array.from(new Set(allUrls.map((u) => u.trim()).filter(Boolean)));

    // 5. Extract Google Drive file IDs
    const driveAssetIds = uniqueUrls
      .map((url) => extractGoogleDriveId(url))
      .filter((id): id is string => Boolean(id));

    // 6. Batch update permissions to public reader
    if (driveAssetIds.length > 0) {
      const batchResult = await batchMakeDriveAssetsPublic(driveAssetIds, integration.credentials, 5);
      permissionsGranted = batchResult.successCount;
    }

    // 7. Normalize any legacy URLs to Thumbnail API format in database using batched updates
    const photoUpdates: Array<{ id: string; url: string }> = [];
    for (const folder of board.galleryFolders) {
      for (const photo of folder.photos) {
        const normalized = convertToDirectDriveLink(photo.url);
        if (normalized && normalized !== photo.url) {
          photoUpdates.push({ id: photo.id, url: normalized });
        }
      }
    }

    for (let i = 0; i < photoUpdates.length; i += 50) {
      const chunk = photoUpdates.slice(i, i + 50);
      await prisma.$transaction(
        chunk.map((p) =>
          prisma.galleryPhoto.update({
            where: { id: p.id },
            data: { url: p.url },
          })
        )
      );
    }

    revalidatePath(`/gallery/selection/${selectionId}`);
    revalidatePath('/operations/selections');

    return {
      success: true,
      data: {
        message: 'Gallery permissions successfully verified and publicized.',
        foldersProcessed,
        photosAudited: driveAssetIds.length,
        permissionsGranted,
      },
    };
  } catch (error: any) {
    console.error('[FORCE_PUBLICIZE_GALLERY_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to force public permissions for gallery assets.',
    };
  }
}

/**
 * Self-healing action to identify and purge corrupted Google Drive resumable session URLs
 * from GalleryPhoto and StorageRecord tables.
 */
export async function cleanupCorruptedUploadUrlsAction() {
  try {
    const { tenantId } = await validateSession();

    // 1. Identify corrupted GalleryPhoto records
    const corruptedPhotos = await prisma.galleryPhoto.findMany({
      where: {
        tenantId,
        url: { contains: 'googleapis.com/upload' },
      },
      select: { id: true, filename: true },
    });

    const deletedPhotoCount = corruptedPhotos.length;
    if (deletedPhotoCount > 0) {
      await prisma.galleryPhoto.deleteMany({
        where: {
          id: { in: corruptedPhotos.map((p) => p.id) },
        },
      });
    }

    // 2. Identify corrupted StorageRecord records
    const corruptedRecords = await prisma.storageRecord.findMany({
      where: {
        tenantId,
        url: { contains: 'googleapis.com/upload' },
      },
      select: { id: true },
    });

    const deletedRecordCount = corruptedRecords.length;
    if (deletedRecordCount > 0) {
      // First delete associated SelectionItem records to preserve referential integrity
      await prisma.selectionItem.deleteMany({
        where: {
          storageRecordId: { in: corruptedRecords.map((r) => r.id) },
        },
      });

      await prisma.storageRecord.deleteMany({
        where: {
          id: { in: corruptedRecords.map((r) => r.id) },
        },
      });
    }

    return {
      success: true,
      data: {
        deletedPhotos: deletedPhotoCount,
        deletedRecords: deletedRecordCount,
      },
    };
  } catch (error: any) {
    console.error('[CLEANUP_CORRUPTED_UPLOAD_URLS_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to clean up corrupted upload URLs.',
    };
  }
}

