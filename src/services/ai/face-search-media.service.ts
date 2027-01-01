import { StorageProvider } from '@prisma/client';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { prisma } from '@/lib/prisma';
import { getDecryptedStorageCredentialsInternal } from '@/actions/storage.actions';
import { getFreshGoogleDriveAccessToken } from '@/services/storage/google-drive.service';
import {
  buildDriveDirectDownloadUrl,
  extractDriveFileIdPure,
  isValidDriveFileId,
  sanitizeDownloadFilename,
} from '@/lib/storage/download-utils';
import {
  MAX_REKOGNITION_IMAGE_BYTES,
  hashMatchToken,
  intersectMatchedPhotoIdsForGuest,
  timingSafeMatchTokenEquals,
} from '@/lib/ai/face-search-utils';
import { getFaceSearchProvider } from '@/lib/ai/face-search-provider';
import { normalizePaymentDetails } from '@/lib/validations/payment-details.schema';
import {
  GUEST_ORDER_SCOPE,
  canDeliverGuestAssetVariant,
  resolveAuthorizedGuestPhotoIds,
  resolveEffectiveGuestDeliverySettings,
  type GuestAssetVariant,
  type GuestDeliveryMode,
} from '@/lib/payments/guest-payment-utils';

export type FaceMediaSource = 'STORAGE_RECORD' | 'GALLERY_PHOTO';

export interface SelectionMediaAsset {
  photoId: string;
  photoSource: FaceMediaSource;
  fileName: string;
  integrationId: string | null;
  externalFileId: string | null;
  url: string | null;
  previewStorageKey: string | null;
  watermarkedStorageKey: string | null;
}

interface CachedS3Storage {
  kind: 'S3_OR_R2';
  provider: StorageProvider;
  bucket: string;
  credentials: Record<string, any>;
  client: S3Client;
}

interface CachedDriveStorage {
  kind: 'GOOGLE_DRIVE';
  accessToken: string | null;
}

type CachedStorageEntry = CachedS3Storage | CachedDriveStorage | null;

export interface StorageAccessContext {
  tenantId: string;
  resolveStorage(integrationId?: string | null): Promise<CachedStorageEntry>;
  signR2S3GetUrl(
    storage: CachedS3Storage,
    objectKey: string,
    options?: { downloadFilename?: string; expiresIn?: number }
  ): Promise<string>;
}

function extractS3OrR2KeyFromUrl(
  url: string,
  credentials: Record<string, any>,
  tenantId: string
): string | null {
  try {
    const parsed = new URL(url);
    const pathname = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
    if (!pathname) return null;

    const bucket = String(credentials.bucket || '').trim();
    if (bucket && pathname.startsWith(`${bucket}/`)) {
      return pathname.slice(bucket.length + 1);
    }

    const customBase = String(credentials.publicUrl || credentials.cdnUrl || '').trim();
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

export async function loadSelectionMediaAssets(
  tenantId: string,
  selectionId: string
): Promise<{
  selection: { id: string; title: string; eventBookingId: string | null };
  assets: SelectionMediaAsset[];
} | null> {
  const board = await prisma.clientSelection.findFirst({
    where: {
      id: selectionId,
      tenantId,
      deletedAt: null,
    },
    select: {
      id: true,
      title: true,
      eventBookingId: true,
      items: {
        orderBy: { createdAt: 'asc' },
        select: {
          storageRecord: {
            select: {
              id: true,
              fileName: true,
              integrationId: true,
              externalFileId: true,
              url: true,
              previewStorageKey: true,
              watermarkedStorageKey: true,
              deletedAt: true,
            },
          },
        },
      },
      galleryFolders: {
        orderBy: { createdAt: 'asc' },
        select: {
          photos: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              filename: true,
              url: true,
              previewStorageKey: true,
              watermarkedStorageKey: true,
            },
          },
        },
      },
    },
  });

  if (!board) return null;

  const seen = new Set<string>();
  const assets: SelectionMediaAsset[] = [];

  for (const item of board.items) {
    const sr = item.storageRecord;
    if (!sr || sr.deletedAt || seen.has(sr.id)) continue;
    seen.add(sr.id);
    assets.push({
      photoId: sr.id,
      photoSource: 'STORAGE_RECORD',
      fileName: sr.fileName || 'photo.jpg',
      integrationId: sr.integrationId,
      externalFileId: sr.externalFileId,
      url: sr.url,
      previewStorageKey: sr.previewStorageKey,
      watermarkedStorageKey: sr.watermarkedStorageKey,
    });
  }

  for (const folder of board.galleryFolders) {
    for (const gp of folder.photos) {
      if (seen.has(gp.id)) continue;
      seen.add(gp.id);
      assets.push({
        photoId: gp.id,
        photoSource: 'GALLERY_PHOTO',
        fileName: gp.filename || 'photo.jpg',
        integrationId: null,
        externalFileId: extractDriveFileIdPure(gp.url),
        url: gp.url,
        previewStorageKey: gp.previewStorageKey,
        watermarkedStorageKey: gp.watermarkedStorageKey,
      });
    }
  }

  return {
    selection: {
      id: board.id,
      title: board.title,
      eventBookingId: board.eventBookingId,
    },
    assets,
  };
}

export function createStorageAccessContext(tenantId: string): StorageAccessContext {
  const cache = new Map<string, CachedStorageEntry>();

  return {
    tenantId,
    async resolveStorage(integrationId?: string | null): Promise<CachedStorageEntry> {
      const cacheKey = integrationId || '__DEFAULT__';
      if (cache.has(cacheKey)) {
        return cache.get(cacheKey)!;
      }

      const config = await getDecryptedStorageCredentialsInternal(
        tenantId,
        integrationId || undefined
      );
      if (!config) {
        cache.set(cacheKey, null);
        return null;
      }

      if (
        config.provider === StorageProvider.AWS_S3 ||
        config.provider === StorageProvider.CLOUDFLARE_R2
      ) {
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

        const entry: CachedS3Storage = {
          kind: 'S3_OR_R2',
          provider,
          bucket: String(credentials.bucket || ''),
          credentials,
          client,
        };
        cache.set(cacheKey, entry);
        return entry;
      }

      if (config.provider === StorageProvider.GOOGLE_DRIVE) {
        let accessToken: string | null = null;
        try {
          accessToken = await getFreshGoogleDriveAccessToken(config.credentials);
        } catch {
          accessToken = null;
        }
        const entry: CachedDriveStorage = {
          kind: 'GOOGLE_DRIVE',
          accessToken,
        };
        cache.set(cacheKey, entry);
        return entry;
      }

      cache.set(cacheKey, null);
      return null;
    },

    async signR2S3GetUrl(
      storage: CachedS3Storage,
      objectKey: string,
      options?: { downloadFilename?: string; expiresIn?: number }
    ): Promise<string> {
      const cleanKey = objectKey.replace(/^\/+/, '');
      const safeName = options?.downloadFilename
        ? sanitizeDownloadFilename(options.downloadFilename).replace(/"/g, '')
        : undefined;

      const cmd = new GetObjectCommand({
        Bucket: storage.bucket,
        Key: cleanKey,
        ...(safeName ? { ResponseContentDisposition: `attachment; filename="${safeName}"` } : {}),
      });
      return getSignedUrl(storage.client, cmd, { expiresIn: options?.expiresIn ?? 300 });
    },
  };
}

async function fetchBufferWithLimit(
  url: string,
  headers?: Record<string, string>,
  maxBytes = MAX_REKOGNITION_IMAGE_BYTES + 256_000
): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;

    const declaredLen = Number(res.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      return null;
    }

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > maxBytes) {
      return null;
    }
    return Buffer.from(arrayBuf);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches preview bytes purely server-side from tenant S3/R2 presigned GET or private Drive OAuth
 * without modifying Drive sharing permissions or writing temp files.
 */
export async function fetchAssetBytesForIndexing(
  ctx: StorageAccessContext,
  asset: SelectionMediaAsset
): Promise<Buffer | null> {
  const storage = await ctx.resolveStorage(asset.integrationId);

  if (storage?.kind === 'S3_OR_R2') {
    const key =
      asset.previewStorageKey ||
      (asset.externalFileId &&
      !/^gdrive-/i.test(asset.externalFileId) &&
      !/^https?:\/\//i.test(asset.externalFileId)
        ? asset.externalFileId
        : null) ||
      (asset.url ? extractS3OrR2KeyFromUrl(asset.url, storage.credentials, ctx.tenantId) : null);

    if (!key) return null;
    const signedUrl = await ctx.signR2S3GetUrl(storage, key, { expiresIn: 120 });
    return fetchBufferWithLimit(signedUrl);
  }

  if (storage?.kind === 'GOOGLE_DRIVE' && storage.accessToken) {
    const candidateId = isValidDriveFileId(asset.previewStorageKey)
      ? asset.previewStorageKey!.trim()
      : isValidDriveFileId(asset.externalFileId)
      ? asset.externalFileId!.trim()
      : extractDriveFileIdPure(asset.url);

    if (!candidateId) return null;

    const directMediaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      candidateId
    )}?alt=media&supportsAllDrives=true`;
    const directBytes = await fetchBufferWithLimit(directMediaUrl, {
      Authorization: `Bearer ${storage.accessToken}`,
    });
    if (directBytes) return directBytes;

    // Fallback for oversized legacy originals: ask Drive v3 metadata for thumbnailLink under OAuth
    const metaController = new AbortController();
    const metaTimer = setTimeout(() => metaController.abort(), 8_000);
    try {
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          candidateId
        )}?fields=thumbnailLink&supportsAllDrives=true`,
        {
          headers: { Authorization: `Bearer ${storage.accessToken}` },
          signal: metaController.signal,
        }
      );
      if (metaRes.ok) {
        const meta = (await metaRes.json().catch(() => null)) as { thumbnailLink?: string } | null;
        if (meta?.thumbnailLink) {
          const sizedLink = meta.thumbnailLink.replace(/=s\d+$/, '=s1600');
          return fetchBufferWithLimit(sizedLink, {
            Authorization: `Bearer ${storage.accessToken}`,
          });
        }
      }
    } catch {
      return null;
    } finally {
      clearTimeout(metaTimer);
    }
  }

  return null;
}

export async function resolveGuestMatchDisplayInfo(
  ctx: StorageAccessContext,
  asset: SelectionMediaAsset,
  allowCleanPreview: boolean
): Promise<{
  displayUrl: string | null;
  lockedLegacy: boolean;
  providerKind: 'S3_OR_R2' | 'GOOGLE_DRIVE' | 'UNKNOWN';
  hasWatermarkedDownload: boolean;
  hasCleanDownload: boolean;
}> {
  const storage = await ctx.resolveStorage(asset.integrationId);

  if (storage?.kind === 'S3_OR_R2') {
    const originalKey =
      asset.externalFileId &&
      !/^gdrive-/i.test(asset.externalFileId) &&
      !/^https?:\/\//i.test(asset.externalFileId)
        ? asset.externalFileId
        : asset.url
        ? extractS3OrR2KeyFromUrl(asset.url, storage.credentials, ctx.tenantId)
        : null;

    const cleanKey = asset.previewStorageKey || originalKey;
    const watermarkedKey = asset.watermarkedStorageKey || null;

    if (!allowCleanPreview) {
      if (!watermarkedKey) {
        return {
          displayUrl: null,
          lockedLegacy: true,
          providerKind: 'S3_OR_R2',
          hasWatermarkedDownload: false,
          hasCleanDownload: false,
        };
      }
      const displayUrl = await ctx.signR2S3GetUrl(storage, watermarkedKey, { expiresIn: 600 });
      return {
        displayUrl,
        lockedLegacy: false,
        providerKind: 'S3_OR_R2',
        hasWatermarkedDownload: true,
        hasCleanDownload: false,
      };
    }

    const displayUrl = cleanKey
      ? await ctx.signR2S3GetUrl(storage, cleanKey, { expiresIn: 600 })
      : null;

    return {
      displayUrl,
      lockedLegacy: !displayUrl,
      providerKind: 'S3_OR_R2',
      hasWatermarkedDownload: Boolean(watermarkedKey),
      hasCleanDownload: Boolean(cleanKey || originalKey),
    };
  }

  // Google Drive: NEVER expose unwatermarked private original links to guests!
  const watermarkedDriveId = isValidDriveFileId(asset.watermarkedStorageKey)
    ? asset.watermarkedStorageKey!.trim()
    : null;
  const previewDriveId = isValidDriveFileId(asset.previewStorageKey)
    ? asset.previewStorageKey!.trim()
    : null;

  if (!allowCleanPreview) {
    if (!watermarkedDriveId) {
      return {
        displayUrl: null,
        lockedLegacy: true,
        providerKind: 'GOOGLE_DRIVE',
        hasWatermarkedDownload: false,
        hasCleanDownload: false,
      };
    }
    return {
      displayUrl: `https://drive.google.com/thumbnail?id=${encodeURIComponent(
        watermarkedDriveId
      )}&sz=w1600`,
      lockedLegacy: false,
      providerKind: 'GOOGLE_DRIVE',
      hasWatermarkedDownload: true,
      hasCleanDownload: false,
    };
  }

  const displayUrl = previewDriveId
    ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(previewDriveId)}&sz=w2500`
    : watermarkedDriveId
    ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(watermarkedDriveId)}&sz=w1600`
    : null;

  return {
    displayUrl,
    lockedLegacy: !displayUrl,
    providerKind: 'GOOGLE_DRIVE',
    hasWatermarkedDownload: Boolean(watermarkedDriveId),
    // Google Drive private HD downloads require the Drive Streaming Gateway (handled cleanly on download)
    hasCleanDownload: false,
  };
}

export async function resolveGuestDownloadDelivery(
  ctx: StorageAccessContext,
  asset: SelectionMediaAsset,
  variant: GuestAssetVariant,
  policyCheck?: {
    selectionId?: string | null;
    isPaidAndEntitledForThisPhoto?: boolean;
  }
): Promise<
  | { ok: true; downloadUrl: string; fileName: string; providerKind: 'S3_OR_R2' | 'GOOGLE_DRIVE' }
  | { ok: false; status: number; code: string; error: string }
> {
  if (policyCheck?.selectionId) {
    const [gateway, selectionOverride] = await Promise.all([
      prisma.tenantPaymentGateway.findUnique({
        where: { tenantId: ctx.tenantId },
        select: { guestDeliveryMode: true, defaultPhotoPricePaise: true },
      }),
      prisma.clientSelection.findFirst({
        where: { id: policyCheck.selectionId, tenantId: ctx.tenantId, deletedAt: null },
        select: { guestDeliveryModeOverride: true, guestPhotoPricePaiseOverride: true },
      }),
    ]);

    const effective = resolveEffectiveGuestDeliverySettings({
      studioGateway: gateway,
      selectionOverride,
    });

    if (
      !canDeliverGuestAssetVariant({
        guestDeliveryMode: effective.effectiveDeliveryMode,
        isPaidAndEntitledForThisPhoto: Boolean(policyCheck.isPaidAndEntitledForThisPhoto),
        variant,
      })
    ) {
      return {
        ok: false,
        status: 403,
        code:
          effective.effectiveDeliveryMode === 'FREE_WATERMARKED'
            ? 'WATERMARK_ONLY'
            : 'FORBIDDEN_DOWNLOAD',
        error: 'Download denied by effective event delivery settings.',
      };
    }
  }

  const storage = await ctx.resolveStorage(asset.integrationId);

  if (storage?.kind === 'S3_OR_R2') {
    const originalKey =
      asset.externalFileId &&
      !/^gdrive-/i.test(asset.externalFileId) &&
      !/^https?:\/\//i.test(asset.externalFileId)
        ? asset.externalFileId
        : asset.url
        ? extractS3OrR2KeyFromUrl(asset.url, storage.credentials, ctx.tenantId)
        : null;

    let targetKey: string | null = null;
    if (variant === 'watermarked') {
      targetKey = asset.watermarkedStorageKey || null;
    } else if (variant === 'preview') {
      targetKey = asset.previewStorageKey || originalKey;
    } else {
      targetKey = originalKey || asset.previewStorageKey || null;
    }

    if (!targetKey) {
      return {
        ok: false,
        status: 404,
        code: 'ASSET_KEY_MISSING',
        error: `Requested ${variant} copy is unavailable for this photo.`,
      };
    }

    const downloadUrl = await ctx.signR2S3GetUrl(storage, targetKey, {
      downloadFilename: asset.fileName || 'photo.jpg',
      expiresIn: 120,
    });

    return {
      ok: true,
      downloadUrl,
      fileName: asset.fileName || 'photo.jpg',
      providerKind: 'S3_OR_R2',
    };
  }

  // Google Drive: strictly keep folders private (never alter sharing permissions)
  if (variant === 'watermarked') {
    const watermarkedDriveId = isValidDriveFileId(asset.watermarkedStorageKey)
      ? asset.watermarkedStorageKey!.trim()
      : null;
    if (!watermarkedDriveId) {
      return {
        ok: false,
        status: 404,
        code: 'WATERMARKED_MISSING',
        error: 'Watermarked download copy is not available for this legacy Drive photo.',
      };
    }
    return {
      ok: true,
      downloadUrl: buildDriveDirectDownloadUrl(watermarkedDriveId),
      fileName: asset.fileName || 'watermarked.jpg',
      providerKind: 'GOOGLE_DRIVE',
    };
  }

  return {
    ok: false,
    status: 422,
    code: 'GATEWAY_REQUIRED',
    error:
      'Private Google Drive streaming gateway is not configured yet for direct guest HD downloads. Please contact the studio for your HD copy.',
  };
}

export async function authenticateGuestByMatchToken(rawToken: string | null | undefined) {
  const token = String(rawToken || '').trim();
  if (!token || token.length < 16 || token.length > 256) {
    return { ok: false as const, status: 401, error: 'Invalid guest gallery access token.' };
  }

  const tokenHash = hashMatchToken(token);
  const lead = await prisma.guestLead.findFirst({
    where: {
      matchTokenHash: tokenHash,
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
      matchTokenHash: true,
      matchTokenExpiresAt: true,
      lastMatchAttemptAt: true,
      matchAttemptCount: true,
      matchAttemptWindowStart: true,
      tenant: {
        select: {
          id: true,
          name: true,
          tradeName: true,
          companyLegalName: true,
          logoUrl: true,
          phone: true,
          contactPhone: true,
          isAIGuestPortalEnabled: true,
          bankDetails: true,
        },
      },
    },
  });

  if (!lead || !timingSafeMatchTokenEquals(token, lead.matchTokenHash)) {
    return { ok: false as const, status: 401, error: 'Invalid or revoked guest gallery link.' };
  }

  if (!lead.matchTokenExpiresAt || lead.matchTokenExpiresAt.getTime() <= Date.now()) {
    return {
      ok: false as const,
      status: 401,
      error: 'This guest gallery link has expired. Please request a fresh link from the studio.',
    };
  }

  if (!lead.tenant.isAIGuestPortalEnabled) {
    return {
      ok: false as const,
      status: 403,
      error: 'Guest Photo Portal is currently paused by this studio.',
    };
  }

  return { ok: true as const, lead };
}

export async function resolveSelectionCollectionForGuestLead(lead: {
  tenantId: string;
  selectionId: string | null;
  bookingId: string | null;
}) {
  if (lead.selectionId) {
    return prisma.clientSelection.findFirst({
      where: {
        id: lead.selectionId,
        tenantId: lead.tenantId,
        deletedAt: null,
      },
      select: {
        id: true,
        title: true,
        eventBookingId: true,
        guestDeliveryModeOverride: true,
        guestPhotoPricePaiseOverride: true,
        faceSearchCollection: {
          select: {
            id: true,
            collectionId: true,
            status: true,
            provider: true,
            region: true,
            deletedAt: true,
          },
        },
      },
    });
  }

  if (lead.bookingId) {
    const candidates = await prisma.clientSelection.findMany({
      where: {
        tenantId: lead.tenantId,
        eventBookingId: lead.bookingId,
        deletedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        title: true,
        eventBookingId: true,
        guestDeliveryModeOverride: true,
        guestPhotoPricePaiseOverride: true,
        faceSearchCollection: {
          select: {
            id: true,
            collectionId: true,
            status: true,
            provider: true,
            region: true,
            deletedAt: true,
          },
        },
      },
    });
    return (
      candidates.find((c) => c.faceSearchCollection?.status === 'READY') ||
      candidates.find((c) => Boolean(c.faceSearchCollection)) ||
      candidates[0] ||
      null
    );
  }

  return null;
}

export interface GuestMatchGalleryPhotoDTO {
  photoId: string;
  selectionId: string;
  fileName: string;
  similarity: number;
  displayUrl: string | null;
  lockedLegacy: boolean;
  providerKind: 'S3_OR_R2' | 'GOOGLE_DRIVE' | 'UNKNOWN';
  isUnlocked: boolean;
  paidOrderId: string | null;
  hasWatermarkedDownload: boolean;
  hasCleanDownload: boolean;
}

export interface GuestMatchGalleryOrderDTO {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  amountPaise: number;
  itemCount: number;
  itemRefs: string[];
  upiUtrNumber: string | null;
  rejectionReason: string | null;
  downloadCount: number;
  maxDownloads: number;
  accessExpiresAt: string | null;
  createdAt: string;
}

export interface GuestMatchGalleryPayload {
  success: true;
  galleryState: 'NOT_CONFIGURED' | 'INDEXING_PENDING' | 'READY' | 'NO_MATCHES';
  providerConfigured: boolean;
  studio: {
    tenantId: string;
    name: string;
    logoUrl: string | null;
    phone: string | null;
  };
  guest: {
    guestLeadId: string;
    guestName: string;
    whatsappNumber: string;
    hasSelfie: boolean;
    eventBookingId: string | null;
    selectionId: string | null;
    selectionTitle: string | null;
    collectionStatus: string;
  };
  checkout: {
    guestDeliveryMode: GuestDeliveryMode;
    defaultPhotoPricePaise: number;
    isEventOverrideActive?: boolean;
    maxDownloadsPerOrder: number;
    manualUpiEnabled: boolean;
    studioUpiId: string | null;
    studioUpiQrImageUrl: string | null;
    studioPaymentInstructions: string | null;
    razorpayEnabled: boolean;
    razorpayKeyId: string | null;
    razorpayMode: string;
  };
  photos: GuestMatchGalleryPhotoDTO[];
  orders: GuestMatchGalleryOrderDTO[];
}

export async function buildGuestMatchGalleryPayload(
  rawToken: string | null | undefined
): Promise<
  | { ok: true; data: GuestMatchGalleryPayload }
  | { ok: false; status: number; error: string }
> {
  const authRes = await authenticateGuestByMatchToken(rawToken);
  if (!authRes.ok) {
    return authRes;
  }

  const { lead } = authRes;
  const providerConfigured = getFaceSearchProvider().isConfigured();
  const [selection, gateway, matches, orders] = await Promise.all([
    resolveSelectionCollectionForGuestLead({
      tenantId: lead.tenantId,
      selectionId: lead.selectionId,
      bookingId: lead.bookingId,
    }),
    prisma.tenantPaymentGateway.findUnique({
      where: { tenantId: lead.tenantId },
      select: {
        guestDeliveryMode: true,
        manualUpiEnabled: true,
        razorpayEnabled: true,
        razorpayMode: true,
        razorpayKeyId: true,
        defaultPhotoPricePaise: true,
        maxDownloadsPerOrder: true,
        accessExpiryDays: true,
      },
    }),
    prisma.guestPhotoMatch.findMany({
      where: {
        tenantId: lead.tenantId,
        guestLeadId: lead.id,
      },
      orderBy: [{ similarity: 'desc' }, { matchedAt: 'desc' }],
      select: {
        photoId: true,
        selectionId: true,
        similarity: true,
        matchedAt: true,
      },
    }),
    prisma.guestPhotoOrder.findMany({
      where: {
        tenantId: lead.tenantId,
        guestLeadId: lead.id,
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        orderNumber: true,
        scopeType: true,
        status: true,
        paymentMethod: true,
        amountPaise: true,
        itemCount: true,
        itemRefs: true,
        upiUtrNumber: true,
        rejectionReason: true,
        downloadCount: true,
        maxDownloads: true,
        accessExpiresAt: true,
        createdAt: true,
      },
    }),
  ]);

  const matchedSelectionIds = Array.from(
    new Set([
      ...(selection ? [selection.id] : []),
      ...matches.map((m) => m.selectionId),
    ])
  );

  const selectionOverrides =
    matchedSelectionIds.length > 0
      ? await prisma.clientSelection.findMany({
          where: {
            id: { in: matchedSelectionIds },
            tenantId: lead.tenantId,
            deletedAt: null,
          },
          select: {
            id: true,
            guestDeliveryModeOverride: true,
            guestPhotoPricePaiseOverride: true,
          },
        })
      : [];

  const selectionOverrideMap = new Map(selectionOverrides.map((s) => [s.id, s]));

  const primaryOverride =
    (selection?.id ? selectionOverrideMap.get(selection.id) : null) ??
    selection ??
    (matches[0]?.selectionId ? selectionOverrideMap.get(matches[0].selectionId) : null) ??
    null;

  const effectiveCheckoutSettings = resolveEffectiveGuestDeliverySettings({
    studioGateway: gateway,
    selectionOverride: primaryOverride,
  });
  const deliveryMode = effectiveCheckoutSettings.effectiveDeliveryMode;

  const assetMap = new Map<string, SelectionMediaAsset>();
  await Promise.all(
    matchedSelectionIds.map(async (selId) => {
      const loaded = await loadSelectionMediaAssets(lead.tenantId, selId);
      if (!loaded) return;
      for (const asset of loaded.assets) {
        if (!assetMap.has(asset.photoId)) {
          assetMap.set(asset.photoId, asset);
        }
      }
    })
  );

  const matchedPhotoIdSet = new Set(matches.map((m) => m.photoId));
  const authorizedOrderedIds = new Map<string, { orderId: string; orderNumber: string }>();
  const nowMs = Date.now();

  for (const order of orders) {
    if (order.status !== 'PAID' || order.scopeType !== GUEST_ORDER_SCOPE) continue;
    const refs = Array.isArray(order.itemRefs) ? order.itemRefs.map(String) : [];
    const scopedRefs = intersectMatchedPhotoIdsForGuest(refs, matchedPhotoIdSet);
    if (scopedRefs.length === 0) continue;

    const check = resolveAuthorizedGuestPhotoIds({
      orderTenantId: lead.tenantId,
      requestTenantId: lead.tenantId,
      orderGuestLeadId: lead.id,
      requestGuestLeadId: lead.id,
      orderStatus: order.status,
      scopeType: order.scopeType,
      accessExpiresAt: order.accessExpiresAt,
      downloadCount: order.downloadCount,
      maxDownloads: order.maxDownloads,
      orderItemRefs: refs,
      requestedPhotoIds: scopedRefs,
      verifiedMatchedPhotoIds: Array.from(matchedPhotoIdSet),
      now: nowMs,
    });

    if (check.allowed) {
      for (const pid of check.photoIds) {
        if (!authorizedOrderedIds.has(pid)) {
          authorizedOrderedIds.set(pid, {
            orderId: order.id,
            orderNumber: order.orderNumber,
          });
        }
      }
    }
  }

  const storageCtx = createStorageAccessContext(lead.tenantId);

  const photos = (
    await Promise.all(
      matches.map(async (match) => {
        const asset = assetMap.get(match.photoId);
        if (!asset) return null;

        const paidGrant = authorizedOrderedIds.get(match.photoId) || null;
        const matchEffective = resolveEffectiveGuestDeliverySettings({
          studioGateway: gateway,
          selectionOverride: selectionOverrideMap.get(match.selectionId) ?? primaryOverride,
        });
        const allowCleanPreview = canDeliverGuestAssetVariant({
          guestDeliveryMode: matchEffective.effectiveDeliveryMode,
          isPaidAndEntitledForThisPhoto: Boolean(paidGrant),
          variant: 'preview',
        });

        const display = await resolveGuestMatchDisplayInfo(
          storageCtx,
          asset,
          allowCleanPreview
        );

        return {
          photoId: match.photoId,
          selectionId: match.selectionId,
          fileName: asset.fileName,
          similarity: Number(match.similarity.toFixed(1)),
          displayUrl: display.displayUrl,
          lockedLegacy: display.lockedLegacy,
          providerKind: display.providerKind,
          isUnlocked: allowCleanPreview,
          paidOrderId: paidGrant?.orderId || null,
          hasWatermarkedDownload: display.hasWatermarkedDownload,
          hasCleanDownload: allowCleanPreview && display.hasCleanDownload,
        };
      })
    )
  ).filter((item): item is GuestMatchGalleryPhotoDTO => item !== null);

  let galleryState: 'NOT_CONFIGURED' | 'INDEXING_PENDING' | 'READY' | 'NO_MATCHES' =
    'INDEXING_PENDING';
  if (!providerConfigured) {
    galleryState = 'NOT_CONFIGURED';
  } else if (photos.length > 0) {
    galleryState = 'READY';
  } else if (selection?.faceSearchCollection?.status === 'READY') {
    galleryState = lead.lastMatchAttemptAt ? 'NO_MATCHES' : 'READY';
  }

  const studioName =
    lead.tenant.tradeName || lead.tenant.companyLegalName || lead.tenant.name;
  const bankDetails = normalizePaymentDetails(lead.tenant.bankDetails);
  const manualUpiReady = Boolean(gateway?.manualUpiEnabled && bankDetails.upiId);
  const razorpayReady = Boolean(
    gateway?.razorpayEnabled &&
      gateway?.razorpayKeyId &&
      effectiveCheckoutSettings.canStartPaidCheckout
  );

  return {
    ok: true,
    data: {
      success: true,
      galleryState,
      providerConfigured,
      studio: {
        tenantId: lead.tenant.id,
        name: studioName,
        logoUrl: lead.tenant.logoUrl,
        phone: lead.tenant.contactPhone || lead.tenant.phone,
      },
      guest: {
        guestLeadId: lead.id,
        guestName: lead.guestName,
        whatsappNumber: lead.whatsappNumber,
        hasSelfie: Boolean(lead.selfieImageUrl),
        eventBookingId: lead.bookingId,
        selectionId: selection?.id || lead.selectionId || null,
        selectionTitle: selection?.title || null,
        collectionStatus: selection?.faceSearchCollection?.status || 'NOT_STARTED',
      },
      checkout: {
        guestDeliveryMode: deliveryMode,
        defaultPhotoPricePaise: effectiveCheckoutSettings.effectivePhotoPricePaise,
        isEventOverrideActive:
          effectiveCheckoutSettings.isModeOverridden ||
          effectiveCheckoutSettings.isPriceOverridden,
        maxDownloadsPerOrder: gateway?.maxDownloadsPerOrder ?? 5,
        manualUpiEnabled: manualUpiReady,
        studioUpiId: manualUpiReady ? bankDetails.upiId : null,
        studioUpiQrImageUrl: manualUpiReady ? bankDetails.upiQrImageUrl : null,
        studioPaymentInstructions: manualUpiReady ? bankDetails.paymentInstructions : null,
        razorpayEnabled: razorpayReady,
        razorpayKeyId: razorpayReady ? gateway?.razorpayKeyId || null : null,
        razorpayMode: gateway?.razorpayMode || 'TEST',
      },
      photos,
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        paymentMethod: o.paymentMethod,
        amountPaise: o.amountPaise,
        itemCount: o.itemCount,
        itemRefs: Array.isArray(o.itemRefs) ? o.itemRefs.map(String) : [],
        upiUtrNumber: o.upiUtrNumber,
        rejectionReason: o.rejectionReason,
        downloadCount: o.downloadCount,
        maxDownloads: o.maxDownloads,
        accessExpiresAt: o.accessExpiresAt ? o.accessExpiresAt.toISOString() : null,
        createdAt: o.createdAt.toISOString(),
      })),
    },
  };
}
