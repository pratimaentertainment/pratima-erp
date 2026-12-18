'use server';

import { prisma } from '@/lib/prisma';
import { buildContextAndAuthorize } from '@/lib/application/utils/context';
import { getDecryptedStorageCredentialsInternal } from '@/actions/storage.actions';
import { StorageProvider, StorageRecordStatus } from '@prisma/client';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { OAuth2Client } from 'google-auth-library';
import { headers } from 'next/headers';
import { z } from 'zod';
import {
  extractGoogleDriveId,
  getOrCreateCustomerFolder,
  getOrCreateNestedFolderPath,
  makeFolderPublic,
  deleteDriveFolder,
} from '@/services/storage/google-drive.service';
import { isSafeStorefrontImageUrl } from '@/lib/validations/storefront-config.schema';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const MAX_STOREFRONT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export interface StorefrontByosCapability {
  configured: boolean;
  provider: 'AWS_S3' | 'CLOUDFLARE_R2' | 'GOOGLE_DRIVE' | null;
  providerLabel: string;
  canDirectUpload: boolean;
  isPubliclyAccessible: boolean;
  isPermanentOgSafe: boolean;
  statusReason: string;
}

function buildS3Client(provider: StorageProvider, credentials: Record<string, any>) {
  const isR2 = provider === StorageProvider.CLOUDFLARE_R2;
  const endpoint = isR2
    ? `https://${credentials.accountId}.r2.cloudflarestorage.com`
    : credentials.endpoint || undefined;
  const region = isR2 ? 'auto' : credentials.region || 'ap-south-1';

  return {
    isR2,
    region,
    client: new S3Client({
      region,
      endpoint,
      credentials: {
        accessKeyId: credentials.accessKeyId,
        secretAccessKey: credentials.secretAccessKey,
      },
    }),
  };
}

export async function getStorefrontByosCapabilityInternal(
  tenantId: string
): Promise<StorefrontByosCapability> {
  const integration = await getDecryptedStorageCredentialsInternal(tenantId);

  if (!integration) {
    return {
      configured: false,
      provider: null,
      providerLabel: 'Not Connected',
      canDirectUpload: false,
      isPubliclyAccessible: false,
      isPermanentOgSafe: false,
      statusReason:
        'No BYOS cloud storage connected yet. Connect Cloudflare R2, AWS S3, or Google Drive in Storage Settings to upload custom storefront banners.',
    };
  }

  const { provider, credentials } = integration;

  if (provider === StorageProvider.CLOUDFLARE_R2) {
    const hasPublicUrl = Boolean(credentials.publicUrl && String(credentials.publicUrl).trim());
    if (!hasPublicUrl) {
      return {
        configured: true,
        provider: 'CLOUDFLARE_R2',
        providerLabel: 'Cloudflare R2',
        canDirectUpload: false,
        isPubliclyAccessible: false,
        isPermanentOgSafe: false,
        statusReason:
          'Cloudflare R2 is connected without a Public URL (r2.dev or custom domain). Configure Public URL in Storage Settings so public storefront visitors & WhatsApp OG crawlers can load uploaded images.',
      };
    }

    return {
      configured: true,
      provider: 'CLOUDFLARE_R2',
      providerLabel: 'Cloudflare R2',
      canDirectUpload: true,
      isPubliclyAccessible: true,
      isPermanentOgSafe: true,
      statusReason:
        'Direct browser upload enabled to your Cloudflare R2 Public URL. Permanent public HTTPS URLs work cleanly for both Hero slides and WhatsApp OG previews.',
    };
  }

  if (provider === StorageProvider.AWS_S3) {
    return {
      configured: true,
      provider: 'AWS_S3',
      providerLabel: 'AWS S3',
      canDirectUpload: true,
      isPubliclyAccessible: true,
      isPermanentOgSafe: true,
      statusReason:
        'Direct browser upload enabled to your AWS S3 bucket. Ensure your bucket policy allows public s3:GetObject read access for storefront/* objects.',
    };
  }

  if (provider === StorageProvider.GOOGLE_DRIVE) {
    const hasRefreshToken = Boolean(credentials.refresh_token || credentials.refreshToken);
    if (!hasRefreshToken) {
      return {
        configured: true,
        provider: 'GOOGLE_DRIVE',
        providerLabel: 'Google Drive',
        canDirectUpload: false,
        isPubliclyAccessible: false,
        isPermanentOgSafe: false,
        statusReason:
          'Google Drive token is missing or expired. Reconnect Google Drive in Storage Settings before uploading.',
      };
    }

    return {
      configured: true,
      provider: 'GOOGLE_DRIVE',
      providerLabel: 'Google Drive',
      canDirectUpload: true,
      isPubliclyAccessible: true,
      isPermanentOgSafe: true,
      statusReason:
        'Direct browser upload enabled to your Google Drive with automatic public reader permissions. Note: for fastest WhatsApp og:image link crawling, Cloudflare R2 / direct HTTPS URLs are recommended.',
    };
  }

  return {
    configured: false,
    provider: null,
    providerLabel: 'Unsupported Provider',
    canDirectUpload: false,
    isPubliclyAccessible: false,
    isPermanentOgSafe: false,
    statusReason: 'Unsupported storage provider configured.',
  };
}

export async function getStorefrontByosCapabilityAction() {
  try {
    const ctx = await buildContextAndAuthorize('Tenants:View');
    const data = await getStorefrontByosCapabilityInternal(ctx.tenantId);
    return { success: true, data };
  } catch (error: any) {
    return {
      success: false,
      error: error?.message || 'Failed to inspect BYOS storage capabilities.',
    };
  }
}

const initiateStorefrontUploadSchema = z.object({
  fileName: z.string().trim().min(1, 'Filename is required').max(180),
  mimeType: z
    .string()
    .trim()
    .refine((val) => ALLOWED_IMAGE_MIME_TYPES.has(val), {
      message: 'Only JPEG, PNG, WebP, and AVIF images are allowed.',
    }),
  sizeBytes: z
    .number()
    .positive('File size must be greater than 0')
    .max(MAX_STOREFRONT_IMAGE_BYTES, 'Maximum image size is 5 MB.'),
  slot: z.enum(['hero', 'og']).default('hero'),
});

export async function initiateStorefrontByosUploadAction(
  input: z.infer<typeof initiateStorefrontUploadSchema>
) {
  try {
    const ctx = await buildContextAndAuthorize('Tenants:Update');
    const validated = initiateStorefrontUploadSchema.parse(input);

    const capability = await getStorefrontByosCapabilityInternal(ctx.tenantId);
    if (!capability.configured || !capability.canDirectUpload) {
      return {
        success: false,
        error: capability.statusReason,
      };
    }

    const integration = await getDecryptedStorageCredentialsInternal(ctx.tenantId);
    if (!integration) {
      return {
        success: false,
        error: 'No active BYOS storage provider found for this studio.',
      };
    }

    const { provider, credentials, id: integrationId } = integration;
    const safeName = sanitizeFileName(validated.fileName);
    const objectKey = `storefront/${ctx.tenantId}/${validated.slot}/${Date.now()}-${safeName}`;

    // 1. AWS S3 or Cloudflare R2 (presigned PUT directly from browser)
    if (provider === StorageProvider.AWS_S3 || provider === StorageProvider.CLOUDFLARE_R2) {
      const { isR2, region, client } = buildS3Client(provider, credentials);

      if (isR2 && !credentials.publicUrl?.trim()) {
        return {
          success: false,
          error:
            'Cloudflare R2 Public URL is required for public storefront & OG preview images. Configure it in Settings -> Storage.',
        };
      }

      const putCommand = new PutObjectCommand({
        Bucket: credentials.bucket,
        Key: objectKey,
        ContentType: validated.mimeType,
      });

      const uploadUrl = await getSignedUrl(client, putCommand, { expiresIn: 900 });

      let finalUrl = '';
      if (isR2 && credentials.publicUrl) {
        finalUrl = `${String(credentials.publicUrl).trim().replace(/\/$/, '')}/${objectKey}`;
      } else if (credentials.endpoint) {
        finalUrl = `${String(credentials.endpoint).trim().replace(/\/$/, '')}/${credentials.bucket}/${objectKey}`;
      } else {
        finalUrl = `https://${credentials.bucket}.s3.${region}.amazonaws.com/${objectKey}`;
      }

      return {
        success: true,
        data: {
          provider,
          integrationId,
          uploadUrl,
          method: 'PUT' as const,
          headers: {
            'Content-Type': validated.mimeType,
          },
          storageKey: objectKey,
          finalUrl,
        },
      };
    }

    // 2. Google Drive Resumable Direct Upload
    if (provider === StorageProvider.GOOGLE_DRIVE) {
      const refreshToken = credentials.refresh_token || credentials.refreshToken;
      if (!refreshToken) {
        return {
          success: false,
          error: 'Google Drive refresh token is missing. Please reconnect in Settings -> Storage.',
        };
      }

      const clientId = process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_DRIVE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_DRIVE_CLIENT_SECRET;
      if (!clientId || !clientSecret) {
        return {
          success: false,
          error: 'Google OAuth credentials are missing in server environment configuration.',
        };
      }

      const oauth2Client = new OAuth2Client(clientId, clientSecret);
      oauth2Client.setCredentials({ refresh_token: refreshToken });
      const tokenResponse = await oauth2Client.getAccessToken();
      const accessToken = tokenResponse.token;

      if (!accessToken) {
        return {
          success: false,
          error: 'Failed to refresh Google Drive access token. Please reconnect Google Drive.',
        };
      }

      let origin = '';
      try {
        const reqHeaders = await headers();
        origin = reqHeaders.get('origin') || '';
        if (!origin) {
          const referer = reqHeaders.get('referer');
          if (referer) {
            origin = new URL(referer).origin;
          }
        }
      } catch {
        // Fallback when request headers are unavailable
      }
      if (!origin) {
        origin = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'https://pratima-erp.vercel.app';
      }

      let destinationFolderId: string | null = credentials.folderId || null;
      try {
        const storefrontRootId = await getOrCreateCustomerFolder(
          credentials.folderId || null,
          'FRAMIQ Storefront Media',
          credentials
        );
        destinationFolderId = await getOrCreateNestedFolderPath(
          storefrontRootId,
          [validated.slot === 'og' ? 'og' : 'hero'],
          credentials
        );
      } catch (folderErr: any) {
        console.warn('[STOREFRONT_GDRIVE_FOLDER_WARN]', folderErr?.message);
      }

      const metadata: Record<string, any> = {
        name: `${validated.slot}-${Date.now()}-${safeName}`,
      };
      if (destinationFolderId) {
        metadata.parents = [destinationFolderId];
      }

      const initiateRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
            Origin: origin,
            'X-Upload-Content-Type': validated.mimeType,
            'X-Upload-Content-Length': validated.sizeBytes.toString(),
          },
          body: JSON.stringify(metadata),
        }
      );

      const resumableUploadUrl = initiateRes.headers.get('location');
      if (!initiateRes.ok || !resumableUploadUrl) {
        const errText = await initiateRes.text();
        return {
          success: false,
          error: `Google Drive upload initiation failed: ${errText}`,
        };
      }

      return {
        success: true,
        data: {
          provider: 'GOOGLE_DRIVE' as const,
          integrationId,
          uploadUrl: resumableUploadUrl,
          method: 'PUT' as const,
          headers: {},
          storageKey: '',
          finalUrl: '',
        },
      };
    }

    return {
      success: false,
      error: `Unsupported BYOS storage provider: ${provider}`,
    };
  } catch (error: any) {
    console.error('[INITIATE_STOREFRONT_BYOS_UPLOAD_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to prepare BYOS storefront upload.',
    };
  }
}

const finalizeStorefrontUploadSchema = z.object({
  integrationId: z.string().uuid('Invalid storage integration ID'),
  storageKey: z.string().trim().min(1, 'Storage key or Drive file ID is required'),
  fileName: z.string().trim().min(1).max(180),
  mimeType: z
    .string()
    .trim()
    .refine((val) => ALLOWED_IMAGE_MIME_TYPES.has(val), {
      message: 'Unsupported image MIME type.',
    }),
  sizeBytes: z.number().positive().max(MAX_STOREFRONT_IMAGE_BYTES),
  url: z.string().trim().min(1),
  slot: z.enum(['hero', 'og']).default('hero'),
});

export async function finalizeStorefrontByosUploadAction(
  input: z.infer<typeof finalizeStorefrontUploadSchema>
) {
  try {
    const ctx = await buildContextAndAuthorize('Tenants:Update');
    const validated = finalizeStorefrontUploadSchema.parse(input);

    const integration = await prisma.storageIntegration.findFirst({
      where: {
        id: validated.integrationId,
        tenantId: ctx.tenantId,
        isActive: true,
        deletedAt: null,
      },
    });

    if (!integration) {
      return {
        success: false,
        error: 'Storage integration not found or unauthorized for this studio.',
      };
    }

    let resolvedUrl = validated.url.trim();
    let resolvedKey = validated.storageKey.trim();

    if (integration.provider === StorageProvider.GOOGLE_DRIVE) {
      const driveFileId =
        extractGoogleDriveId(resolvedKey) || extractGoogleDriveId(resolvedUrl);
      if (!driveFileId) {
        return {
          success: false,
          error: 'Failed to resolve uploaded Google Drive file ID.',
        };
      }

      const decrypted = await getDecryptedStorageCredentialsInternal(
        ctx.tenantId,
        integration.id
      );
      if (decrypted?.credentials) {
        // Wait for public permission on storefront asset so visitors see it immediately
        await makeFolderPublic(driveFileId, decrypted.credentials).catch((err) =>
          console.warn('[STOREFRONT_GDRIVE_PUBLIC_WARN]', err?.message)
        );
      }

      resolvedKey = driveFileId;
      resolvedUrl = `https://drive.google.com/thumbnail?id=${driveFileId}&sz=w2500`;
    } else {
      const expectedPrefix = `storefront/${ctx.tenantId}/`;
      if (!resolvedKey.startsWith(expectedPrefix)) {
        return {
          success: false,
          error: 'Security rejection: storage key does not match tenant storefront prefix.',
        };
      }
      if (!isSafeStorefrontImageUrl(resolvedUrl)) {
        return {
          success: false,
          error: 'Resulting public URL failed safety validation.',
        };
      }
    }

    await prisma.storageRecord.create({
      data: {
        tenantId: ctx.tenantId,
        integrationId: integration.id,
        fileName: validated.fileName,
        externalFileId: resolvedKey,
        mimeType: validated.mimeType,
        sizeBytes: BigInt(validated.sizeBytes),
        url: resolvedUrl,
        folderPath: `storefront/${validated.slot}`,
        status: StorageRecordStatus.ACTIVE,
      },
    });

    return {
      success: true,
      data: {
        url: resolvedUrl,
        storageKey: resolvedKey,
      },
    };
  } catch (error: any) {
    console.error('[FINALIZE_STOREFRONT_BYOS_UPLOAD_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to finalize BYOS storefront upload.',
    };
  }
}

const deleteStorefrontObjectSchema = z.object({
  storageKey: z.string().trim().min(1),
});

export async function deleteStorefrontByosObjectAction(
  input: z.infer<typeof deleteStorefrontObjectSchema>
) {
  try {
    const ctx = await buildContextAndAuthorize('Tenants:Update');
    const validated = deleteStorefrontObjectSchema.parse(input);
    const key = validated.storageKey;

    const record = await prisma.storageRecord.findFirst({
      where: {
        tenantId: ctx.tenantId,
        externalFileId: key,
        folderPath: { startsWith: 'storefront/' },
        deletedAt: null,
      },
      include: {
        integration: true,
      },
    });

    const isTenantPrefixedKey = key.startsWith(`storefront/${ctx.tenantId}/`);
    if (!record && !isTenantPrefixedKey) {
      // Nothing safely verified to delete externally; non-blocking clean return
      return { success: true };
    }

    const integration = record
      ? await getDecryptedStorageCredentialsInternal(ctx.tenantId, record.integrationId)
      : await getDecryptedStorageCredentialsInternal(ctx.tenantId);

    if (integration) {
      try {
        if (
          integration.provider === StorageProvider.AWS_S3 ||
          integration.provider === StorageProvider.CLOUDFLARE_R2
        ) {
          if (isTenantPrefixedKey) {
            const { client } = buildS3Client(integration.provider, integration.credentials);
            await client.send(
              new DeleteObjectCommand({
                Bucket: integration.credentials.bucket,
                Key: key,
              })
            );
          }
        } else if (integration.provider === StorageProvider.GOOGLE_DRIVE && record) {
          await deleteDriveFolder(key, integration.credentials);
        }
      } catch (deleteErr: any) {
        console.warn('[DELETE_STOREFRONT_BYOS_WARN]', deleteErr?.message);
      }
    }

    if (record) {
      await prisma.storageRecord.update({
        where: { id: record.id },
        data: { deletedAt: new Date(), status: StorageRecordStatus.ARCHIVED },
      });
    }

    return { success: true };
  } catch (error: any) {
    console.warn('[DELETE_STOREFRONT_BYOS_OBJECT_WARN]', error?.message);
    // Non-blocking cleanup failure so UI removal always succeeds smoothly
    return { success: true, warning: error?.message };
  }
}
