import { drive_v3, drive, auth } from 'googleapis/build/src/apis/drive';

/**
 * Creates an authorized OAuth2 client using googleapis native OAuth2.
 */
function getGoogleOAuth2(refreshToken: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_DRIVE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      'FATAL: GOOGLE_CLIENT_ID (or GOOGLE_DRIVE_CLIENT_ID) or GOOGLE_CLIENT_SECRET (or GOOGLE_DRIVE_CLIENT_SECRET) is not configured in environment variables.'
    );
  }

  const oauth2Client = new auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({
    refresh_token: refreshToken,
  });

  return oauth2Client;
}

/**
 * Exchanges stored Google Drive OAuth refresh token for a short-lived Bearer access token.
 * Never logs or persists the returned access token.
 */
export async function getFreshGoogleDriveAccessToken(
  credentials: Record<string, any> | null | undefined
): Promise<string> {
  const refreshToken = String(
    credentials?.refreshToken || credentials?.refresh_token || ''
  ).trim();
  if (!refreshToken) {
    throw new Error('Google Drive refresh token is missing from tenant storage credentials.');
  }

  const oauth2Client = getGoogleOAuth2(refreshToken);
  const tokenResponse = await oauth2Client.getAccessToken();
  const accessToken =
    typeof tokenResponse === 'string' ? tokenResponse : tokenResponse?.token || '';

  if (!accessToken) {
    throw new Error('Unable to obtain a fresh Google Drive access token.');
  }

  return accessToken;
}

/**
 * Extracts a Google Drive file or folder ID from various Google Drive URL formats or a raw ID string.
 * Supports:
 * - Direct ID: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OIvE2up08"
 * - File link: "https://drive.google.com/file/d/FILE_ID/view"
 * - Folder link: "https://drive.google.com/drive/folders/FOLDER_ID"
 * - Open link: "https://drive.google.com/open?id=FILE_ID"
 * - Usercontent link: "https://lh3.googleusercontent.com/d/FILE_ID"
 * - Query param link: "https://drive.google.com/uc?id=FILE_ID&export=download"
 */
export function extractGoogleDriveId(urlOrId: string | null | undefined): string | null {
  if (!urlOrId || typeof urlOrId !== 'string') return null;
  const trimmed = urlOrId.trim();

  // If already a raw Drive ID (typically 20-60 alphanumeric, dashes, underscores)
  if (
    /^[a-zA-Z0-9_-]{20,60}$/.test(trimmed) &&
    !trimmed.includes('/') &&
    !trimmed.includes(':') &&
    !trimmed.includes('.')
  ) {
    return trimmed;
  }

  // /file/d/ID or /folders/ID or /open/ID
  const fileDMatch = trimmed.match(/\/(?:file\/d|folders|open)\/([a-zA-Z0-9_-]+)/);
  if (fileDMatch && fileDMatch[1]) {
    return fileDMatch[1];
  }

  // ?id=ID or &id=ID
  const idQueryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idQueryMatch && idQueryMatch[1]) {
    return idQueryMatch[1];
  }

  // googleusercontent.com/d/ID
  const userContentMatch = trimmed.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
  if (userContentMatch && userContentMatch[1]) {
    return userContentMatch[1];
  }

  return null;
}

/**
 * Converts a Google Drive URL or ID into a direct image rendering link using the
 * Google Drive Thumbnail API: https://drive.google.com/thumbnail?id=FILE_ID&sz=w2500
 *
 * This endpoint consistently returns raw image bytes without Google's virus-scan 302
 * redirects or HTML interstitial wrappers, completely bypassing CORS and redirect blocks
 * with zero server load.
 *
 * If the input is not a Google Drive link, returns the original URL untouched.
 */
export function convertToDirectDriveLink(originalUrlOrId: string | null | undefined): string {
  if (!originalUrlOrId || typeof originalUrlOrId !== 'string') return '';
  const trimmed = originalUrlOrId.trim();

  const id = extractGoogleDriveId(trimmed);
  if (id) {
    return `https://drive.google.com/thumbnail?id=${id}&sz=w2500`;
  }

  // Not a Google Drive URL/ID, return original (e.g. AWS S3, Cloudflare R2, Unsplash)
  return trimmed;
}

/**
 * Creates an authorized google.drive instance using tenant credentials.
 * Accepts:
 * - OAuth2Client instance
 * - Refresh token string
 * - Credentials object: { refresh_token: string } or { refreshToken: string }
 */
export function getGoogleDriveClient(tenantAuth: any): drive_v3.Drive {
  if (!tenantAuth) {
    throw new Error('Google Drive authorization credentials are required.');
  }

  // Already an OAuth2Client instance
  if (
    typeof tenantAuth === 'object' &&
    'credentials' in tenantAuth &&
    typeof tenantAuth.getRequestHeaders === 'function'
  ) {
    return drive({ version: 'v3', auth: tenantAuth as any });
  }

  // Refresh token string
  if (typeof tenantAuth === 'string') {
    const oauth2Client = getGoogleOAuth2(tenantAuth);
    return drive({ version: 'v3', auth: oauth2Client });
  }

  // Credentials object
  const refreshToken = tenantAuth.refresh_token || tenantAuth.refreshToken;
  if (refreshToken && typeof refreshToken === 'string') {
    const oauth2Client = getGoogleOAuth2(refreshToken);
    return drive({ version: 'v3', auth: oauth2Client });
  }

  throw new Error('Unable to construct Google Drive API client: refresh token is missing or invalid.');
}

/**
 * Automatically sets Google Drive folder permissions to public:
 * role: 'reader', type: 'anyone'
 * This completely eliminates the manual operator requirement to set "Anyone with the link" permissions.
 */
export async function makeFolderPublic(folderIdOrUrl: string, tenantAuth: any): Promise<boolean> {
  const folderId = extractGoogleDriveId(folderIdOrUrl) || folderIdOrUrl?.trim();
  if (!folderId) {
    console.warn('[GOOGLE_DRIVE_SERVICE] Cannot make folder public: Invalid or missing folder ID.');
    return false;
  }

  try {
    const drive = getGoogleDriveClient(tenantAuth);

    await drive.permissions.create({
      fileId: folderId,
      supportsAllDrives: true,
      requestBody: {
        role: 'reader',
        type: 'anyone',
      },
    });

    return true;
  } catch (error: any) {
    // If permission already exists (HTTP 409 or message), treat as successful idempotency
    const isAlreadyPublic =
      error?.status === 409 ||
      error?.code === 409 ||
      error?.message?.includes('already exists') ||
      error?.message?.includes('Duplicate');

    if (isAlreadyPublic) {
      return true;
    }

    console.error(
      `[GOOGLE_DRIVE_SERVICE] Failed to set public reader permission on folder ${folderId}:`,
      error?.message || error
    );
    return false;
  }
}

/**
 * In-memory concurrency locks to prevent race conditions when parallel uploads
 * check and create folders in Google Drive simultaneously.
 */
const folderCreationLocks = new Map<string, Promise<string>>();

/**
 * Resolves or creates a dedicated Google Drive folder for a customer project/selection board.
 * Searches for an existing folder with `name = folderName` under `parentFolderId`.
 * If it exists, returns its ID. If not, creates the folder under `parentFolderId`,
 * ensures public reader permissions, and returns the new folder's ID.
 * Thread-safe: utilizes an in-memory mutex to prevent duplicate folder creation from concurrent workers.
 */
export async function getOrCreateCustomerFolder(
  parentFolderId: string | null | undefined,
  folderName: string,
  tenantAuth: any
): Promise<string> {
  if (!folderName || !folderName.trim()) {
    throw new Error('Folder name is required for dynamic Google Drive folder creation.');
  }

  const cleanFolderName = folderName.trim().replace(/\s+/g, ' ');
  const cleanParentId = parentFolderId
    ? extractGoogleDriveId(parentFolderId) || parentFolderId.trim()
    : null;

  const lockKey = `${cleanParentId || 'root'}:${cleanFolderName.toLowerCase()}`;
  const existingLock = folderCreationLocks.get(lockKey);
  if (existingLock) {
    return existingLock;
  }

  const creationPromise = (async () => {
    const driveClient = getGoogleDriveClient(tenantAuth);
    // Escape single quotes and backslashes for Google Drive search query
    const escapedName = cleanFolderName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

    let query = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and name = '${escapedName}'`;
    if (cleanParentId) {
      query += ` and '${cleanParentId}' in parents`;
    }

    try {
      const listResponse = await driveClient.files.list({
        q: query,
        fields: 'files(id, name)',
        spaces: 'drive',
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
        pageSize: 1,
      });

      const existingFolder = listResponse.data.files?.[0];
      if (existingFolder?.id) {
        // Ensure the existing folder has public reader permissions
        makeFolderPublic(existingFolder.id, tenantAuth).catch((err) =>
          console.warn('[GOOGLE_DRIVE_SERVICE] Failed to ensure public permissions on existing folder:', err?.message)
        );
        return existingFolder.id;
      }

      // Folder does not exist, create it
      const fileMetadata: drive_v3.Schema$File = {
        name: cleanFolderName,
        mimeType: 'application/vnd.google-apps.folder',
      };

      if (cleanParentId) {
        fileMetadata.parents = [cleanParentId];
      }

      const createResponse = await driveClient.files.create({
        requestBody: fileMetadata,
        fields: 'id, name',
        supportsAllDrives: true,
      });

      const newFolderId = createResponse.data.id;
      if (!newFolderId) {
        throw new Error(`Google Drive API did not return an ID for created folder "${cleanFolderName}".`);
      }

      // Automatically set public reader permissions on the newly created folder
      await makeFolderPublic(newFolderId, tenantAuth).catch((err) =>
        console.warn('[GOOGLE_DRIVE_SERVICE] Failed to set public permission on new customer folder:', err?.message)
      );

      return newFolderId;
    } catch (error: any) {
      console.error(
        `[GOOGLE_DRIVE_SERVICE] Failed in getOrCreateCustomerFolder for "${cleanFolderName}":`,
        error?.message || error
      );
      throw error;
    }
  })();

  folderCreationLocks.set(lockKey, creationPromise);

  try {
    return await creationPromise;
  } finally {
    // Retain lock briefly to let near-simultaneous batch uploads reuse the resolved ID
    setTimeout(() => {
      folderCreationLocks.delete(lockKey);
    }, 15000);
  }
}

/**
 * Resolves or creates a nested sub-folder hierarchy on Google Drive.
 * Sequentially walks an array of folder segment names (e.g. ['03_Wedding', 'Candid'])
 * under rootParentId, guaranteeing each parent folder exists before creating its child.
 * Completely immune to parallel upload race conditions.
 */
export async function getOrCreateNestedFolderPath(
  rootParentId: string | null | undefined,
  folderSegments: string[],
  tenantAuth: any
): Promise<string | null> {
  if (!folderSegments || folderSegments.length === 0) {
    return rootParentId ? (extractGoogleDriveId(rootParentId) || rootParentId.trim()) : null;
  }

  let currentParentId: string | null = rootParentId
    ? (extractGoogleDriveId(rootParentId) || rootParentId.trim())
    : null;

  for (const rawSegment of folderSegments) {
    const cleanSegment = rawSegment.trim();
    if (!cleanSegment) continue;

    currentParentId = await getOrCreateCustomerFolder(currentParentId, cleanSegment, tenantAuth);
  }

  return currentParentId;
}

/**
 * Automatically sets Google Drive file permissions to public:
 * role: 'reader', type: 'anyone'
 */
export async function makeFilePublic(fileIdOrUrl: string, tenantAuth: any): Promise<boolean> {
  const fileId = extractGoogleDriveId(fileIdOrUrl) || fileIdOrUrl?.trim();
  if (!fileId) {
    console.warn('[GOOGLE_DRIVE_SERVICE] Cannot make file public: Invalid or missing file ID.');
    return false;
  }

  try {
    const drive = getGoogleDriveClient(tenantAuth);

    await drive.permissions.create({
      fileId,
      supportsAllDrives: true,
      requestBody: {
        role: 'reader',
        type: 'anyone',
      },
    });

    return true;
  } catch (error: any) {
    const isAlreadyPublic =
      error?.status === 409 ||
      error?.code === 409 ||
      error?.message?.includes('already exists') ||
      error?.message?.includes('Duplicate');

    if (isAlreadyPublic) {
      return true;
    }

    console.error(
      `[GOOGLE_DRIVE_SERVICE] Failed to set public reader permission on file ${fileId}:`,
      error?.message || error
    );
    return false;
  }
}

/**
 * Batch-updates public reader permissions for a list of Google Drive file or folder IDs.
 * Uses controlled concurrency to prevent hitting Google Drive API rate limits.
 */
export async function batchMakeDriveAssetsPublic(
  assetIdsOrUrls: string[],
  tenantAuth: any,
  concurrency = 4
): Promise<{ successCount: number; failureCount: number }> {
  const uniqueIds = Array.from(
    new Set(
      assetIdsOrUrls
        .map((item) => extractGoogleDriveId(item) || item?.trim())
        .filter((id): id is string => Boolean(id && id.length > 0))
    )
  );

  let successCount = 0;
  let failureCount = 0;

  for (let i = 0; i < uniqueIds.length; i += concurrency) {
    const chunk = uniqueIds.slice(i, i + concurrency);
    const results = await Promise.all(
      chunk.map((id) => makeFolderPublic(id, tenantAuth))
    );

    for (const res of results) {
      if (res) successCount++;
      else failureCount++;
    }
  }

  return { successCount, failureCount };
}

/**
 * Permanently deletes a Google Drive folder and all of its contents to free cloud storage.
 * Handles 404 (already deleted / not found) idempotently.
 */
export async function deleteDriveFolder(folderIdOrUrl: string, tenantAuth: any): Promise<boolean> {
  const folderId = extractGoogleDriveId(folderIdOrUrl) || folderIdOrUrl?.trim();
  if (!folderId) {
    console.warn('[GOOGLE_DRIVE_SERVICE] Cannot delete folder: Invalid or missing folder ID.');
    return false;
  }

  try {
    const driveClient = getGoogleDriveClient(tenantAuth);

    await driveClient.files.delete({
      fileId: folderId,
      supportsAllDrives: true,
    });

    return true;
  } catch (error: any) {
    // If file/folder is already deleted or not found (HTTP 404), treat as idempotent success
    if (error?.status === 404 || error?.code === 404 || error?.message?.includes('File not found')) {
      return true;
    }

    console.error(
      `[GOOGLE_DRIVE_SERVICE] Failed to delete Google Drive folder ${folderId}:`,
      error?.message || error
    );
    throw new Error(`Google Drive API error while deleting folder: ${error?.message || error}`);
  }
}

/**
 * Batch deletes Google Drive files or folders by ID or URL.
 */
export async function batchDeleteDriveAssets(
  assetIdsOrUrls: string[],
  tenantAuth: any,
  concurrency = 4
): Promise<{ successCount: number; failureCount: number }> {
  const uniqueIds = Array.from(
    new Set(
      assetIdsOrUrls
        .map((item) => extractGoogleDriveId(item) || item?.trim())
        .filter((id): id is string => Boolean(id && id.length > 0))
    )
  );

  let successCount = 0;
  let failureCount = 0;

  for (let i = 0; i < uniqueIds.length; i += concurrency) {
    const chunk = uniqueIds.slice(i, i + concurrency);
    const results = await Promise.allSettled(
      chunk.map((id) => deleteDriveFolder(id, tenantAuth))
    );

    for (const res of results) {
      if (res.status === 'fulfilled' && res.value) successCount++;
      else failureCount++;
    }
  }

  return { successCount, failureCount };
}

/**
 * Finds or creates a Google Drive folder without implicitly granting anyone/reader access
 * unless `makePublic === true`.
 */
async function findOrCreateDriveFolder(
  driveClient: drive_v3.Drive,
  parentFolderId: string | null | undefined,
  folderName: string,
  makePublic: boolean,
  tenantAuthForPublic?: any
): Promise<{ id: string; webViewLink: string | null }> {
  const cleanName = folderName.trim().replace(/\s+/g, ' ');
  if (!cleanName) {
    throw new Error('Folder name is required.');
  }

  const cleanParentId = parentFolderId
    ? extractGoogleDriveId(parentFolderId) || parentFolderId.trim()
    : null;

  const lockKey = `s4:${makePublic ? 'pub' : 'priv'}:${cleanParentId || 'root'}:${cleanName.toLowerCase()}`;
  const existingLock = folderCreationLocks.get(lockKey);
  if (existingLock) {
    const id = await existingLock;
    return {
      id,
      webViewLink: `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`,
    };
  }

  const creationPromise = (async () => {
    const escapedName = cleanName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    let query = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and name = '${escapedName}'`;
    if (cleanParentId) {
      query += ` and '${cleanParentId}' in parents`;
    }

    const listResponse = await driveClient.files.list({
      q: query,
      fields: 'files(id, name, webViewLink)',
      spaces: 'drive',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      pageSize: 1,
    });

    const existing = listResponse.data.files?.[0];
    if (existing?.id) {
      if (makePublic && tenantAuthForPublic) {
        await makeFolderPublic(existing.id, tenantAuthForPublic);
      }
      return existing.id;
    }

    const requestBody: drive_v3.Schema$File = {
      name: cleanName,
      mimeType: 'application/vnd.google-apps.folder',
      ...(cleanParentId ? { parents: [cleanParentId] } : {}),
    };

    const created = await driveClient.files.create({
      requestBody,
      fields: 'id, name, webViewLink',
      supportsAllDrives: true,
    });

    const newId = created.data.id;
    if (!newId) {
      throw new Error(`Google Drive did not return an ID for folder "${cleanName}".`);
    }

    if (makePublic && tenantAuthForPublic) {
      await makeFolderPublic(newId, tenantAuthForPublic);
    }

    return newId;
  })();

  folderCreationLocks.set(lockKey, creationPromise);

  try {
    const id = await creationPromise;
    return {
      id,
      webViewLink: `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`,
    };
  } finally {
    setTimeout(() => {
      folderCreationLocks.delete(lockKey);
    }, 15000);
  }
}

/**
 * Resolves/creates a private board root folder under parentFolderId without setting public access.
 */
export async function getOrCreatePrivateDriveFolder(
  parentFolderId: string | null | undefined,
  folderName: string,
  tenantAuth: any
): Promise<string> {
  const driveClient = getGoogleDriveClient(tenantAuth);
  const res = await findOrCreateDriveFolder(driveClient, parentFolderId, folderName, false);
  return res.id;
}

/**
 * Idempotently creates/finds `originals`, `preview`, and `watermarked` subfolders inside
 * a board's Drive folder. Sets `anyone/reader` ONLY on `watermarked`; `originals` and
 * `preview` stay strictly private on creation.
 */
export async function ensureBoardDerivativeSubfolders(
  tenantAuth: any,
  boardFolderId: string | null | undefined
): Promise<{
  originalsFolderId: string;
  previewFolderId: string;
  watermarkedFolderId: string;
  originalsWebViewLink: string;
}> {
  const driveClient = getGoogleDriveClient(tenantAuth);
  const [originals, preview, watermarked] = await Promise.all([
    findOrCreateDriveFolder(driveClient, boardFolderId, 'originals', false),
    findOrCreateDriveFolder(driveClient, boardFolderId, 'preview', false),
    findOrCreateDriveFolder(driveClient, boardFolderId, 'watermarked', true, tenantAuth),
  ]);

  return {
    originalsFolderId: originals.id,
    previewFolderId: preview.id,
    watermarkedFolderId: watermarked.id,
    originalsWebViewLink:
      originals.webViewLink ||
      `https://drive.google.com/drive/folders/${encodeURIComponent(originals.id)}`,
  };
}

/**
 * Resolves or creates a private named subfolder inside a Drive derivative container
 * (used for Haldi/Reception subfolders inside `originals/`, `preview/`, or `watermarked/`).
 */
export async function getOrCreateSubfolderInContainer(
  tenantAuth: any,
  containerFolderId: string,
  subfolderName: string
): Promise<string> {
  const driveClient = getGoogleDriveClient(tenantAuth);
  const res = await findOrCreateDriveFolder(driveClient, containerFolderId, subfolderName, false);
  return res.id;
}

/**
 * Enables or revokes folder-level `anyone/reader` permission on Google Drive in a single
 * idempotent API flow.
 */
export async function setDriveFolderAnyoneAccess(
  tenantAuth: any,
  folderIdOrUrl: string,
  enabled: boolean
): Promise<{ ok: boolean; webViewLink: string | null }> {
  const folderId = extractGoogleDriveId(folderIdOrUrl) || folderIdOrUrl?.trim();
  if (!folderId) {
    throw new Error('Invalid Google Drive folder ID.');
  }

  const driveClient = getGoogleDriveClient(tenantAuth);
  const fileMeta = await driveClient.files.get({
    fileId: folderId,
    fields: 'id, webViewLink',
    supportsAllDrives: true,
  });

  const permsRes = await driveClient.permissions.list({
    fileId: folderId,
    fields: 'permissions(id, type, role)',
    supportsAllDrives: true,
  });

  const anyonePerms = (permsRes.data.permissions || []).filter((p) => p.type === 'anyone');

  if (enabled) {
    const alreadyHasReader = anyonePerms.some(
      (p) => p.role === 'reader' || p.role === 'commenter' || p.role === 'writer'
    );
    if (!alreadyHasReader) {
      await driveClient.permissions.create({
        fileId: folderId,
        supportsAllDrives: true,
        requestBody: {
          role: 'reader',
          type: 'anyone',
        },
      });
    }

    return {
      ok: true,
      webViewLink:
        fileMeta.data.webViewLink ||
        `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`,
    };
  }

  for (const perm of anyonePerms) {
    if (perm.id) {
      await driveClient.permissions.delete({
        fileId: folderId,
        permissionId: perm.id,
        supportsAllDrives: true,
      });
    }
  }

  return { ok: true, webViewLink: null };
}

/**
 * Initiates a Google Drive Resumable Upload session URI bound to the caller's Origin header
 * so browsers can PUT directly to Google Drive with zero Vercel byte proxy.
 */
export async function createDriveResumableUploadSession(params: {
  accessToken: string;
  filename: string;
  mimeType: string;
  parentFolderId?: string | null;
  origin: string;
  fileSize?: number;
}): Promise<string> {
  let cleanOrigin = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  try {
    if (params.origin) {
      cleanOrigin = new URL(params.origin).origin;
    }
  } catch {
    // keep fallback origin
  }
  if (!cleanOrigin) {
    cleanOrigin = 'http://localhost:3000';
  }

  const metadata: Record<string, any> = {
    name: params.filename,
    ...(params.parentFolderId ? { parents: [params.parentFolderId] } : {}),
  };

  const reqHeaders: Record<string, string> = {
    Authorization: `Bearer ${params.accessToken}`,
    'Content-Type': 'application/json; charset=UTF-8',
    Origin: cleanOrigin,
    'X-Upload-Content-Type': params.mimeType || 'application/octet-stream',
  };

  if (typeof params.fileSize === 'number' && Number.isFinite(params.fileSize) && params.fileSize > 0) {
    reqHeaders['X-Upload-Content-Length'] = String(Math.round(params.fileSize));
  }

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,webViewLink,thumbnailLink',
    {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify(metadata),
    }
  );

  const location = response.headers.get('location');
  if (!response.ok || !location) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Google Drive resumable upload session failed (${response.status}): ${errText}`);
  }

  return location;
}
