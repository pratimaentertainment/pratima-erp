'use server';

import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { buildContextAndAuthorize } from '@/lib/application/utils/context';
import { serializePrisma } from '@/lib/serialize';
import { GmbService, type GmbPhoto } from '@/services/marketing/gmb.service';
import { resolveCommitmentTenets, type CommitmentTenet } from '@/constants/commitment-tenets.constants';
import {
  storefrontConfigSchema,
  resolveStorefrontConfig,
  type StorefrontConfig,
} from '@/lib/validations/storefront-config.schema';
import {
  getStorefrontByosCapabilityInternal,
  type StorefrontByosCapability,
} from '@/actions/storefront-media.actions';

export interface StorefrontSettingsBootstrap {
  tenant: {
    id: string;
    name: string;
    slug: string | null;
    bio: string | null;
    logoUrl: string | null;
    gmbPlaceId: string | null;
  };
  config: StorefrontConfig;
  commitmentTenets: CommitmentTenet[];
  byosCapability: StorefrontByosCapability;
  gmb: {
    connected: boolean;
    placeId: string | null;
    rating?: number;
    userRatingCount?: number;
    photos: GmbPhoto[];
  };
  publicBaseUrl: string;
}

export async function getStorefrontSettingsAction(): Promise<{
  success: boolean;
  data?: StorefrontSettingsBootstrap;
  error?: string;
}> {
  try {
    const ctx = await buildContextAndAuthorize('Tenants:View');

    const tenant = await prisma.tenant.findUnique({
      where: { id: ctx.tenantId },
      select: {
        id: true,
        name: true,
        slug: true,
        subdomain: true,
        bio: true,
        logoUrl: true,
        gmbPlaceId: true,
        whyChooseUs: true,
        commitmentTenets: true,
        storefrontConfig: true,
      },
    });

    if (!tenant) {
      return { success: false, error: 'Studio profile not found.' };
    }

    const [byosCapability, gmbData] = await Promise.all([
      getStorefrontByosCapabilityInternal(ctx.tenantId),
      tenant.gmbPlaceId ? GmbService.getPlaceData(tenant.gmbPlaceId) : Promise.resolve(null),
    ]);

    const config = resolveStorefrontConfig(tenant.storefrontConfig);
    const commitmentTenets = resolveCommitmentTenets({
      tenantTenets: tenant.commitmentTenets,
      legacyWhyChooseUs: tenant.whyChooseUs,
    });

    let publicBaseUrl = 'https://pratima-erp.vercel.app';
    try {
      const hdrs = await headers();
      const host = hdrs.get('x-forwarded-host') || hdrs.get('host');
      const proto = hdrs.get('x-forwarded-proto') || (host?.includes('localhost') ? 'http' : 'https');
      if (host) {
        publicBaseUrl = `${proto}://${host}`;
      } else if (process.env.NEXT_PUBLIC_APP_URL) {
        publicBaseUrl = process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
      }
    } catch {
      if (process.env.NEXT_PUBLIC_APP_URL) {
        publicBaseUrl = process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
      }
    }

    return {
      success: true,
      data: serializePrisma({
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug || tenant.subdomain || null,
          bio: tenant.bio,
          logoUrl: tenant.logoUrl,
          gmbPlaceId: tenant.gmbPlaceId,
        },
        config,
        commitmentTenets,
        byosCapability,
        gmb: {
          connected: Boolean(tenant.gmbPlaceId),
          placeId: tenant.gmbPlaceId,
          rating: gmbData?.rating,
          userRatingCount: gmbData?.userRatingCount,
          photos: gmbData?.photos || [],
        },
        publicBaseUrl,
      }),
    };
  } catch (error: any) {
    console.error('[GET_STOREFRONT_SETTINGS_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to load storefront settings.',
    };
  }
}

export async function saveStorefrontSettingsAction(input: StorefrontConfig): Promise<{
  success: boolean;
  data?: StorefrontConfig;
  error?: string;
}> {
  try {
    const ctx = await buildContextAndAuthorize('Tenants:Update');
    const validated = storefrontConfigSchema.safeParse(input);

    if (!validated.success) {
      const firstIssue = validated.error.issues[0];
      return {
        success: false,
        error: firstIssue?.message || 'Validation failed for storefront settings.',
      };
    }

    const sanitizedConfig = validated.data;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.tenant.findUnique({
        where: { id: ctx.tenantId },
        select: { id: true, slug: true, subdomain: true, storefrontConfig: true },
      });

      if (!existing) {
        throw new Error('Studio tenant not found.');
      }

      const updated = await tx.tenant.update({
        where: { id: ctx.tenantId },
        data: {
          storefrontConfig: sanitizedConfig as any,
        },
        select: {
          id: true,
          slug: true,
          subdomain: true,
          storefrontConfig: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: 'STOREFRONT_CONFIG_UPDATED',
          entityType: 'Tenant',
          entityId: ctx.tenantId,
          oldValues: (existing.storefrontConfig as any) ?? undefined,
          newValues: sanitizedConfig as any,
        },
      });

      return updated;
    });

    revalidatePath('/settings');
    revalidatePath('/settings/storefront');
    if (result.slug) {
      revalidatePath(`/${result.slug}`);
    }
    if (result.subdomain && result.subdomain !== result.slug) {
      revalidatePath(`/${result.subdomain}`);
    }

    return {
      success: true,
      data: resolveStorefrontConfig(result.storefrontConfig),
    };
  } catch (error: any) {
    console.error('[SAVE_STOREFRONT_SETTINGS_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to save storefront settings.',
    };
  }
}
