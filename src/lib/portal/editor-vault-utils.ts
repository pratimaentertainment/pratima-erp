import crypto from 'crypto';
import { extractDriveFileIdPure } from '@/lib/storage/download-utils';

/**
 * Generates a high-entropy URL-safe CSPRNG token for Editor Magic Links.
 * 24 random bytes encoded as base64url produces a 32-character token (192 bits).
 */
export function generateEditorMagicToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

/**
 * Validates that an editor Magic Link token has a safe, non-empty format.
 * Accepts both legacy 36-char UUIDs and 32-char base64url CSPRNG tokens while
 * rejecting null, empty, whitespace, or malformed values.
 */
export function isValidEditorTokenFormat(token: unknown): token is string {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  if (!trimmed || trimmed !== token) return false;
  return /^[A-Za-z0-9_-]{20,128}$/.test(trimmed);
}

export interface VaultAssetOutput {
  id: string;
  fileName: string;
  url: string;
  sizeBytes: number;
  mimeType: string;
  isFavorite: boolean;
  clientNote?: string | null;
}

export interface VaultSelectionItemInput {
  status: string;
  isFavorite?: boolean | null;
  clientNote?: string | null;
  storageRecord?: {
    id: string;
    fileName: string;
    externalFileId?: string | null;
    url?: string | null;
    sizeBytes?: bigint | number | null;
    mimeType?: string | null;
  } | null;
}

export interface VaultStorageRecordInput {
  id: string;
  fileName: string;
  externalFileId?: string | null;
  url?: string | null;
  sizeBytes?: bigint | number | null;
  mimeType?: string | null;
}

export interface VaultLegacyFolderInput {
  photos?: Array<{
    id: string;
    filename: string;
    url?: string | null;
    isSelected?: boolean | null;
    clientNote?: string | null;
  }>;
}

/**
 * Deduplicates and merges StorageRecord vault assets with legacy GalleryFolder/GalleryPhoto rows.
 * Selected items populate `selectedAssets`; unselected StorageRecords and legacy GalleryPhotos
 * populate `unselectedAssets` (B-Roll) when `allowFullDataAccess === true`.
 */
export function mergeVaultAssetsWithLegacyPhotos(params: {
  selectionItems: VaultSelectionItemInput[];
  bookingStorageRecords: VaultStorageRecordInput[];
  legacyGalleryFolders: VaultLegacyFolderInput[];
  allowFullDataAccess: boolean;
}): {
  selectedAssets: VaultAssetOutput[];
  unselectedAssets: VaultAssetOutput[];
} {
  const { selectionItems, bookingStorageRecords, legacyGalleryFolders, allowFullDataAccess } = params;

  const selectedAssets: VaultAssetOutput[] = [];
  const unselectedAssets: VaultAssetOutput[] = [];

  const seenStorageIds = new Set<string>();
  const seenExternalKeys = new Set<string>();
  const seenUrls = new Set<string>();

  const getIdentityKeys = (asset: { externalFileId?: string | null; url?: string | null }) => {
    const cleanUrl = (asset.url || '').trim();
    const driveId = extractDriveFileIdPure(asset.externalFileId) || extractDriveFileIdPure(cleanUrl);
    const ext =
      driveId ||
      (asset.externalFileId && !/^gdrive-/i.test(asset.externalFileId.trim())
        ? asset.externalFileId.trim()
        : null);
    return { cleanUrl, ext };
  };

  const hasSeen = (id: string | null, asset: { externalFileId?: string | null; url?: string | null }) => {
    if (id && seenStorageIds.has(id)) return true;
    const { cleanUrl, ext } = getIdentityKeys(asset);
    if (ext && seenExternalKeys.has(ext)) return true;
    if (cleanUrl && seenUrls.has(cleanUrl)) return true;
    return false;
  };

  const markSeen = (id: string | null, asset: { externalFileId?: string | null; url?: string | null }) => {
    if (id) seenStorageIds.add(id);
    const { cleanUrl, ext } = getIdentityKeys(asset);
    if (ext) seenExternalKeys.add(ext);
    if (cleanUrl) seenUrls.add(cleanUrl);
  };

  // 1. Primary selection items backed by StorageRecord
  for (const item of selectionItems) {
    const sr = item.storageRecord;
    if (!sr) continue;
    markSeen(sr.id, sr);

    const out: VaultAssetOutput = {
      id: sr.id,
      fileName: sr.fileName,
      url: sr.url || '',
      sizeBytes: Number(sr.sizeBytes || 0),
      mimeType: sr.mimeType || 'image/jpeg',
      isFavorite: Boolean(item.isFavorite),
      clientNote: item.clientNote ?? null,
    };

    if (item.status === 'SELECTED') {
      selectedAssets.push(out);
    } else {
      unselectedAssets.push(out);
    }
  }

  // 2. Remaining booking StorageRecords (B-Roll) when full vault access is granted
  if (allowFullDataAccess) {
    for (const sr of bookingStorageRecords) {
      if (hasSeen(sr.id, sr)) continue;
      markSeen(sr.id, sr);
      unselectedAssets.push({
        id: sr.id,
        fileName: sr.fileName,
        url: sr.url || '',
        sizeBytes: Number(sr.sizeBytes || 0),
        mimeType: sr.mimeType || 'image/jpeg',
        isFavorite: false,
        clientNote: null,
      });
    }
  }

  // 3. Fallback / merge legacy GalleryFolder photos not already represented by StorageRecord
  for (const folder of legacyGalleryFolders) {
    for (const photo of folder.photos || []) {
      const cleanUrl = (photo.url || '').trim();
      if (!cleanUrl && !photo.filename) continue;
      if (hasSeen(null, { url: cleanUrl })) continue;

      const isSelected = Boolean(photo.isSelected);
      if (!isSelected && !allowFullDataAccess) continue;

      markSeen(null, { url: cleanUrl });
      const out: VaultAssetOutput = {
        id: photo.id,
        fileName: photo.filename,
        url: cleanUrl,
        sizeBytes: 0,
        mimeType: 'image/jpeg',
        isFavorite: false,
        clientNote: photo.clientNote ?? null,
      };

      if (isSelected) {
        selectedAssets.push(out);
      } else {
        unselectedAssets.push(out);
      }
    }
  }

  return { selectedAssets, unselectedAssets };
}
