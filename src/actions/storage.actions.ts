'use server';

import crypto from 'crypto';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { StorageProvider } from '@prisma/client';
import {
  S3Client,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { encryptData, decryptData } from '@/lib/security/encryption';
import { serializePrisma } from '@/lib/serialize';
import { getTenantEntitlements } from '@/services/billing/entitlement.service';
import { RoleService } from '@/services/role.service';
import { canManageStorageSettings } from '@/lib/storage/storage-rbac';
import { isValidSelfTestObjectKey } from '@/lib/storage/download-utils';
import { z } from 'zod';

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

// Schemas
const s3CredentialsSchema = z.object({
  accessKeyId: z.string().min(3, 'Access Key ID is required'),
  secretAccessKey: z.string().min(5, 'Secret Access Key is required'),
  bucket: z.string().min(2, 'Bucket name is required'),
  region: z.string().min(2, 'Region is required'),
  endpoint: z.string().url().optional(),
});

const r2CredentialsSchema = z.object({
  accountId: z.string().min(5, 'Cloudflare Account ID is required'),
  accessKeyId: z.string().min(5, 'Access Key ID is required'),
  secretAccessKey: z.string().min(5, 'Secret Access Key is required'),
  bucket: z.string().min(2, 'Bucket name is required'),
  publicUrl: z.string().url().optional(),
});

const googleDriveCredentialsSchema = z.object({
  refresh_token: z.string().optional(),
  refreshToken: z.string().optional(),
  folderId: z.string().optional(),
}).refine(
  (data) => Boolean(data.refresh_token || data.refreshToken),
  { message: 'Google Drive OAuth refresh token is required.' }
);

const saveStorageIntegrationSchema = z.object({
  id: z.string().uuid().optional().nullable().or(z.literal('')),
  provider: z.nativeEnum(StorageProvider),
  credentials: z.record(z.string(), z.any()),
  isActive: z.boolean().default(true),
  isDefault: z.boolean().default(false),
});

/**
 * Saves or updates a Bring-Your-Own-Storage (BYOS) cloud integration.
 * The credentials payload is strictly encrypted at rest with AES-256-GCM.
 */
export async function saveStorageIntegrationAction(input: z.infer<typeof saveStorageIntegrationSchema>) {
  try {
    const { tenantId } = await authorizeStorageManager();
    const validated = saveStorageIntegrationSchema.parse(input);

    // Validate provider-specific credential structure
    switch (validated.provider) {
      case StorageProvider.AWS_S3:
        s3CredentialsSchema.parse(validated.credentials);
        break;
      case StorageProvider.CLOUDFLARE_R2:
        r2CredentialsSchema.parse(validated.credentials);
        break;
      case StorageProvider.GOOGLE_DRIVE:
        googleDriveCredentialsSchema.parse(validated.credentials);
        break;
      default:
        throw new Error(`Unsupported storage provider: ${validated.provider}`);
    }

    // Encrypt the credentials payload before database persistence
    const serializedCreds = JSON.stringify(validated.credentials);
    const encryptedCredentials = encryptData(serializedCreds);

    let savedRecord;

    // If marked as default, unset existing defaults for this tenant
    if (validated.isDefault) {
      await prisma.storageIntegration.updateMany({
        where: { tenantId, isDefault: true },
        data: { isDefault: false },
      });
    }

    if (validated.id && validated.id.trim() !== '') {
      // Verify ownership before update
      const existing = await prisma.storageIntegration.findFirst({
        where: { id: validated.id, tenantId, deletedAt: null },
      });

      if (!existing) {
        return { success: false, error: 'Storage integration not found or unauthorized.' };
      }

      savedRecord = await prisma.storageIntegration.update({
        where: { id: validated.id },
        data: {
          provider: validated.provider,
          encryptedCredentials,
          isActive: validated.isActive,
          isDefault: validated.isDefault,
        },
      });
    } else {
      // Auto-set as default if this is the first active integration
      const existingCount = await prisma.storageIntegration.count({
        where: { tenantId, deletedAt: null },
      });

      const makeDefault = validated.isDefault || existingCount === 0;

      savedRecord = await prisma.storageIntegration.create({
        data: {
          tenantId,
          provider: validated.provider,
          encryptedCredentials,
          isActive: validated.isActive,
          isDefault: makeDefault,
        },
      });
    }

    revalidatePath('/settings');
    revalidatePath('/settings/storage');

    // Never return encrypted or raw credentials across RSC boundary
    return {
      success: true,
      data: serializePrisma({
        id: savedRecord.id,
        provider: savedRecord.provider,
        isActive: savedRecord.isActive,
        isDefault: savedRecord.isDefault,
        createdAt: savedRecord.createdAt,
        updatedAt: savedRecord.updatedAt,
      }),
    };
  } catch (error: any) {
    console.error('[SAVE_STORAGE_INTEGRATION_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to save storage integration.',
    };
  }
}

/**
 * Fetches all active storage integrations for the tenant.
 * Strips out encrypted credentials to prevent leaking security keys to the UI.
 */
export async function getStorageIntegrationsAction() {
  try {
    const { tenantId } = await validateSession();

    const integrations = await prisma.storageIntegration.findMany({
      where: {
        tenantId,
        deletedAt: null,
      },
      include: {
        _count: {
          select: {
            storageRecords: true,
          },
        },
      },
      orderBy: [
        { isDefault: 'desc' },
        { createdAt: 'desc' },
      ],
    });

    const sanitized = integrations.map((item) => ({
      id: item.id,
      provider: item.provider,
      isActive: item.isActive,
      isDefault: item.isDefault,
      recordCount: item._count.storageRecords,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    }));

    return {
      success: true,
      data: serializePrisma(sanitized),
    };
  } catch (error: any) {
    console.error('[GET_STORAGE_INTEGRATIONS_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to load storage integrations.',
    };
  }
}

/**
 * Toggles an integration active/inactive status.
 */
export async function toggleStorageIntegrationAction(id: string, isActive: boolean) {
  try {
    const { tenantId } = await authorizeStorageManager();

    const existing = await prisma.storageIntegration.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!existing) {
      return { success: false, error: 'Integration not found.' };
    }

    const updated = await prisma.storageIntegration.update({
      where: { id },
      data: { isActive },
    });

    revalidatePath('/settings');
    revalidatePath('/settings/storage');

    return {
      success: true,
      data: serializePrisma({
        id: updated.id,
        provider: updated.provider,
        isActive: updated.isActive,
        isDefault: updated.isDefault,
      }),
    };
  } catch (error: any) {
    console.error('[TOGGLE_STORAGE_INTEGRATION_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to update integration status.',
    };
  }
}

/**
 * Sets a storage integration as the default provider for the tenant.
 */
export async function setDefaultStorageIntegrationAction(id: string) {
  try {
    const { tenantId } = await authorizeStorageManager();

    const existing = await prisma.storageIntegration.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!existing) {
      return { success: false, error: 'Storage integration not found.' };
    }

    // Unset all existing defaults
    await prisma.storageIntegration.updateMany({
      where: { tenantId, isDefault: true },
      data: { isDefault: false },
    });

    // Mark this one as default and ensure it is active
    const updated = await prisma.storageIntegration.update({
      where: { id },
      data: { isDefault: true, isActive: true },
    });

    revalidatePath('/settings');
    revalidatePath('/settings/storage');

    return {
      success: true,
      data: serializePrisma({
        id: updated.id,
        provider: updated.provider,
        isActive: updated.isActive,
        isDefault: updated.isDefault,
      }),
    };
  } catch (error: any) {
    console.error('[SET_DEFAULT_STORAGE_INTEGRATION_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to set default storage integration.',
    };
  }
}

/**
 * Soft-deletes a storage integration.
 */
export async function deleteStorageIntegrationAction(id: string) {
  try {
    const { tenantId } = await authorizeStorageManager();

    const existing = await prisma.storageIntegration.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!existing) {
      return { success: false, error: 'Integration not found.' };
    }

    await prisma.storageIntegration.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        isActive: false,
        isDefault: false,
      },
    });

    revalidatePath('/settings');
    revalidatePath('/settings/storage');

    return { success: true };
  } catch (error: any) {
    console.error('[DELETE_STORAGE_INTEGRATION_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to delete storage integration.',
    };
  }
}

const testStorageConnectionSchema = z.object({
  integrationId: z.string().uuid().optional().nullable().or(z.literal('')),
  provider: z.nativeEnum(StorageProvider).optional(),
  credentials: z.record(z.string(), z.any()).optional(),
});

/**
 * Real-time storage connection tester.
 * Actually performs HeadBucketCommand or ListObjectsV2Command against the tenant's bucket
 * for AWS S3 and Cloudflare R2, or verifies Google Drive API tokens.
 * Returns human-readable error diagnostics if unreachable or access denied.
 */
export async function testStorageConnectionAction(input: z.infer<typeof testStorageConnectionSchema>) {
  try {
    const { tenantId } = await authorizeStorageManager();
    const validated = testStorageConnectionSchema.parse(input);

    let provider: StorageProvider;
    let credentials: Record<string, any>;

    if (validated.integrationId && validated.integrationId.trim() !== '') {
      // Test an existing saved integration
      const record = await prisma.storageIntegration.findFirst({
        where: { id: validated.integrationId, tenantId, deletedAt: null },
      });
      if (!record) {
        return { success: false, error: 'Storage integration not found or unauthorized.' };
      }
      provider = record.provider;
      const decryptedJson = decryptData(record.encryptedCredentials);
      credentials = JSON.parse(decryptedJson);
    } else if (validated.provider && validated.credentials) {
      provider = validated.provider;
      credentials = validated.credentials;
    } else {
      return { success: false, error: 'Provide either integrationId or provider credentials to test.' };
    }

    if (provider === StorageProvider.AWS_S3) {
      const parsed = s3CredentialsSchema.parse(credentials);
      const bucket = parsed.bucket.trim();
      const region = parsed.region.trim();
      const endpoint = parsed.endpoint?.trim() || undefined;

      const s3Client = new S3Client({
        region,
        endpoint,
        credentials: {
          accessKeyId: parsed.accessKeyId.trim(),
          secretAccessKey: parsed.secretAccessKey.trim(),
        },
      });

      try {
        await s3Client.send(new HeadBucketCommand({ Bucket: bucket }));
        return {
          success: true,
          message: `Successfully connected to AWS S3 bucket "${bucket}" (${region}). Bucket is accessible.`,
        };
      } catch (headErr: any) {
        try {
          await s3Client.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }));
          return {
            success: true,
            message: `Successfully connected to AWS S3 bucket "${bucket}" (${region}). Object listing verified.`,
          };
        } catch (listErr: any) {
          const err = listErr || headErr;
          const errorName = err.name || err.Code || '';
          const statusCode = err.$metadata?.httpStatusCode;

          if (statusCode === 404 || errorName === 'NotFound' || errorName === 'NoSuchBucket') {
            return {
              success: false,
              error: `Bucket "${bucket}" was not found in region "${region}". Please verify your bucket name and region.`,
            };
          }
          if (statusCode === 403 || errorName === 'AccessDenied' || errorName === 'SignatureDoesNotMatch') {
            return {
              success: false,
              error: `Access Denied (403): The provided AWS Access Key does not have permission to access bucket "${bucket}". Check IAM policy (s3:ListBucket, s3:PutObject, s3:GetObject).`,
            };
          }
          if (errorName === 'InvalidAccessKeyId') {
            return {
              success: false,
              error: 'Invalid AWS Access Key ID: The security token included in the request is invalid.',
            };
          }
          if (errorName === 'AuthorizationHeaderMalformed') {
            return {
              success: false,
              error: `Region mismatch: The bucket "${bucket}" is likely in a different AWS region than "${region}".`,
            };
          }
          return {
            success: false,
            error: err.message || `Failed to connect to AWS S3 bucket "${bucket}".`,
          };
        }
      }
    }

    if (provider === StorageProvider.CLOUDFLARE_R2) {
      const parsed = r2CredentialsSchema.parse(credentials);
      const accountId = parsed.accountId.trim();
      const bucket = parsed.bucket.trim();
      const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;

      const r2Client = new S3Client({
        region: 'auto',
        endpoint,
        credentials: {
          accessKeyId: parsed.accessKeyId.trim(),
          secretAccessKey: parsed.secretAccessKey.trim(),
        },
      });

      try {
        await r2Client.send(new HeadBucketCommand({ Bucket: bucket }));
        return {
          success: true,
          message: `Successfully connected to Cloudflare R2 bucket "${bucket}". Bucket is accessible.`,
        };
      } catch (headErr: any) {
        try {
          await r2Client.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }));
          return {
            success: true,
            message: `Successfully connected to Cloudflare R2 bucket "${bucket}". Object listing verified.`,
          };
        } catch (listErr: any) {
          const err = listErr || headErr;
          const errorName = err.name || err.Code || '';
          const statusCode = err.$metadata?.httpStatusCode;

          if (statusCode === 404 || errorName === 'NotFound' || errorName === 'NoSuchBucket') {
            return {
              success: false,
              error: `R2 Bucket "${bucket}" was not found under Cloudflare Account ID "${accountId}".`,
            };
          }
          if (statusCode === 403 || errorName === 'AccessDenied' || errorName === 'SignatureDoesNotMatch') {
            return {
              success: false,
              error: `Access Denied (403): Invalid R2 API Token credentials or token lacks Object Read/Write permission for bucket "${bucket}".`,
            };
          }
          if (err.code === 'ENOTFOUND' || err.message?.includes('ENOTFOUND')) {
            return {
              success: false,
              error: `Could not reach Cloudflare R2 endpoint for account ID "${accountId}". Please check your 32-character Account ID.`,
            };
          }
          return {
            success: false,
            error: err.message || `Failed to connect to Cloudflare R2 bucket "${bucket}".`,
          };
        }
      }
    }

    if (provider === StorageProvider.GOOGLE_DRIVE) {
      const refreshToken = credentials.refresh_token || credentials.refreshToken;
      if (!refreshToken) {
        return {
          success: false,
          error: 'Google Drive refresh token is missing. Please connect Google Drive via OAuth.',
        };
      }
      try {
        const { getGoogleDriveClient } = await import('@/services/storage/google-drive.service');
        const drive = getGoogleDriveClient(refreshToken);
        const about = await drive.about.get({ fields: 'user(displayName,emailAddress)' });
        const userEmail = about.data.user?.emailAddress || 'Authorized Workspace';
        return {
          success: true,
          message: `Successfully connected to Google Drive (${userEmail}).`,
        };
      } catch (gErr: any) {
        return {
          success: false,
          error: gErr.message?.includes('invalid_grant')
            ? 'Google OAuth authorization expired or was revoked. Please reconnect Google Drive in Settings.'
            : (gErr.message || 'Failed to verify Google Drive credentials.'),
        };
      }
    }

    return {
      success: false,
      error: `Unsupported storage provider: ${provider}`,
    };
  } catch (error: any) {
    console.error('[TEST_STORAGE_CONNECTION_ERROR]', error);
    return {
      success: false,
      error: error.message || 'Failed to test storage connection.',
    };
  }
}

/**
 * Internal server-only method: Retrieves and decrypts the active storage credentials for file operations.
 * NEVER expose this function directly as a client-callable server action.
 */
export async function getDecryptedStorageCredentialsInternal(
  tenantId: string,
  integrationId?: string
): Promise<{
  id: string;
  provider: StorageProvider;
  credentials: Record<string, any>;
} | null> {
  const whereClause: any = {
    tenantId,
    isActive: true,
    deletedAt: null,
  };

  if (integrationId) {
    whereClause.id = integrationId;
  } else {
    whereClause.isDefault = true;
  }

  let record = await prisma.storageIntegration.findFirst({
    where: whereClause,
  });

  // Fallback to any active integration if no default is designated
  if (!record && !integrationId) {
    record = await prisma.storageIntegration.findFirst({
      where: {
        tenantId,
        isActive: true,
        deletedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  if (!record) {
    return null;
  }

  const decryptedJson = decryptData(record.encryptedCredentials);
  const credentials = JSON.parse(decryptedJson);

  return {
    id: record.id,
    provider: record.provider,
    credentials,
  };
}

const prepareSelfTestSchema = z.object({
  integrationId: z.string().uuid('Invalid storage integration ID'),
});

const cleanupSelfTestSchema = z.object({
  integrationId: z.string().uuid('Invalid storage integration ID'),
  objectKey: z.string().min(10, 'Invalid self-test probe object key'),
});

/**
 * Authorizes studio owners/admins for BYOS storage settings & live CORS self-tests.
 */
async function authorizeStorageManager() {
  const session = await auth();
  const sessionUser = session?.user as { id?: string; tenantId?: string; role?: string } | undefined;

  if (!sessionUser?.id || !sessionUser?.tenantId) {
    throw new Error('Unauthorized: Active tenant session required.');
  }

  const tenantId = sessionUser.tenantId;
  const isSuperAdmin = sessionUser.role === 'SUPER_ADMIN';

  if (!isSuperAdmin) {
    const entitlements = await getTenantEntitlements(tenantId);
    if (!entitlements.features.includes('CLOUD_STORAGE_BYOS')) {
      throw new Error('Plan feature CLOUD_STORAGE_BYOS is required for storage management.');
    }
  }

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
    throw new Error('Permission denied: Only studio owners or admins can run storage self-tests.');
  }

  return { tenantId, userId: dbUser.id };
}

function buildS3ClientForIntegration(provider: StorageProvider, credentials: Record<string, any>) {
  const isR2 = provider === StorageProvider.CLOUDFLARE_R2;
  const endpoint = isR2
    ? `https://${String(credentials.accountId || '').trim()}.r2.cloudflarestorage.com`
    : credentials.endpoint
    ? String(credentials.endpoint).trim()
    : undefined;
  const region = isR2 ? 'auto' : String(credentials.region || 'ap-south-1').trim();

  return new S3Client({
    region,
    endpoint,
    credentials: {
      accessKeyId: String(credentials.accessKeyId || '').trim(),
      secretAccessKey: String(credentials.secretAccessKey || '').trim(),
    },
  });
}

/**
 * Generates short-lived presigned PUT and GET probe URLs inside `__pratima_selftest__/{tenantId}/`
 * so the browser can verify end-to-end direct upload, download, and CORS rules without touching real files.
 */
export async function prepareByosSelfTestAction(integrationId: string): Promise<{
  success: boolean;
  error?: string;
  skippedCors?: boolean;
  message?: string;
  provider?: StorageProvider;
  objectKey?: string;
  putUrl?: string;
  getUrl?: string;
  probeText?: string;
}> {
  try {
    const { tenantId } = await authorizeStorageManager();
    const validated = prepareSelfTestSchema.parse({ integrationId });

    const integration = await prisma.storageIntegration.findFirst({
      where: {
        id: validated.integrationId,
        tenantId,
        deletedAt: null,
      },
      select: {
        id: true,
        provider: true,
        encryptedCredentials: true,
      },
    });

    if (!integration) {
      return { success: false, error: 'Storage integration not found or access denied.' };
    }

    if (integration.provider === StorageProvider.GOOGLE_DRIVE) {
      return {
        success: true,
        skippedCors: true,
        provider: integration.provider,
        message:
          'Google Drive uses direct OAuth connections and does not use S3/R2 bucket CORS. Use the "Test" button for live OAuth verification.',
      };
    }

    const credentials = JSON.parse(decryptData(integration.encryptedCredentials));
    const bucket = String(credentials.bucket || '').trim();
    if (!bucket) {
      return { success: false, error: 'Bucket name is missing in integration credentials.' };
    }

    const s3Client = buildS3ClientForIntegration(integration.provider, credentials);
    const objectKey = `__pratima_selftest__/${tenantId}/${crypto.randomUUID()}.txt`;
    const probeText = 'framiq-byos-selftest-ok';

    const putCmd = new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: 'text/plain',
    });

    const getCmd = new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ResponseContentType: 'text/plain',
    });

    const [putUrl, getUrl] = await Promise.all([
      getSignedUrl(s3Client, putCmd, { expiresIn: 120 }),
      getSignedUrl(s3Client, getCmd, { expiresIn: 120 }),
    ]);

    return {
      success: true,
      provider: integration.provider,
      objectKey,
      putUrl,
      getUrl,
      probeText,
    };
  } catch (error: any) {
    console.error('[PREPARE_BYOS_SELFTEST_ERROR]', error?.message);
    return {
      success: false,
      error: error?.message || 'Failed to prepare BYOS self-test URLs.',
    };
  }
}

/**
 * Strictly deletes only ephemeral self-test probes under `__pratima_selftest__/{tenantId}/` server-side.
 * Never exposes browser DELETE permissions or deletes real media objects.
 */
export async function cleanupByosSelfTestAction(
  integrationId: string,
  objectKey: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { tenantId } = await authorizeStorageManager();
    const validated = cleanupSelfTestSchema.parse({ integrationId, objectKey });

    if (!isValidSelfTestObjectKey(tenantId, validated.objectKey)) {
      return { success: false, error: 'Invalid or unauthorized self-test probe key.' };
    }

    const integration = await prisma.storageIntegration.findFirst({
      where: {
        id: validated.integrationId,
        tenantId,
        deletedAt: null,
      },
      select: {
        id: true,
        provider: true,
        encryptedCredentials: true,
      },
    });

    if (!integration || integration.provider === StorageProvider.GOOGLE_DRIVE) {
      return { success: false, error: 'Valid S3/R2 storage integration not found.' };
    }

    const credentials = JSON.parse(decryptData(integration.encryptedCredentials));
    const bucket = String(credentials.bucket || '').trim();
    const s3Client = buildS3ClientForIntegration(integration.provider, credentials);

    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: validated.objectKey,
      })
    );

    return { success: true };
  } catch (error: any) {
    console.error('[CLEANUP_BYOS_SELFTEST_ERROR]', error?.message);
    return {
      success: false,
      error: error?.message || 'Failed to clean up self-test probe file.',
    };
  }
}
