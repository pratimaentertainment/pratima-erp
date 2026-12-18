import React from 'react';
import { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { StorefrontClient, StorefrontData } from './storefront-client';
import { GmbService } from '@/services/marketing/gmb.service';
import { resolveStorefrontConfig } from '@/lib/validations/storefront-config.schema';
import { resolveCommitmentTenets } from '@/constants/commitment-tenets.constants';

/**
 * Strict set of reserved route segments that MUST NOT be resolved as tenant storefront slugs.
 * Guards internal ERP routes from being intercepted by the root dynamic [slug] parameter.
 */
const RESERVED_SLUGS = new Set([
  'dashboard',
  'login',
  'signup',
  'setup',
  'api',
  '_not-found',
  'settings',
  'admin',
  'super-admin',
  'portal',
  'gallery',
  'quote',
  'voucher',
  'clients',
  'customers',
  'finance',
  'inquiries',
  'leads',
  'masters',
  'operations',
  'packages',
  'profile',
  'quotations',
  'roles',
  'sales',
  'users',
  'pricing',
  'terms',
  'privacy',
  'forgot-password',
  'reset-password',
]);

interface StorefrontPageProps {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ params }: StorefrontPageProps): Promise<Metadata> {
  const { slug } = await params;

  if (!slug || RESERVED_SLUGS.has(slug.toLowerCase())) {
    return {
      title: 'FRAMIQ by Pratima Entertainment & Technology',
      description: 'Enterprise Resource Planning for Studio and Photography Businesses.',
    };
  }

  const tenant = await prisma.tenant.findFirst({
    where: {
      OR: [
        { slug },
        { subdomain: slug },
      ],
      isActive: true,
      deletedAt: null,
    },
    select: {
      name: true,
      slug: true,
      bio: true,
      logoUrl: true,
      city: true,
      state: true,
      storefrontConfig: true,
    },
  });

  if (!tenant) {
    return {
      title: 'Studio Storefront | FRAMIQ',
      description: 'Photography and Cinema Studio Storefront.',
    };
  }

  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    'https://pratima-erp.vercel.app'
  ).replace(/\/$/, '');

  const config = resolveStorefrontConfig(tenant.storefrontConfig);
  const locationStr = [tenant.city, tenant.state].filter(Boolean).join(', ');

  const resolvedTitle =
    config.ogTitle.trim() ||
    `${tenant.name} | Photography & Cinema Studio${locationStr ? ` - ${locationStr}` : ''}`;

  const resolvedDescription =
    config.ogDescription.trim() ||
    tenant.bio?.trim() ||
    `Welcome to the official portfolio and client portal for ${tenant.name}. Explore wedding galleries, cinema films, and book your event coverage.`;

  const rawOgImage =
    config.ogImageUrl.trim() ||
    config.heroImages[0]?.url ||
    tenant.logoUrl ||
    '';

  const resolvedOgImage = rawOgImage
    ? rawOgImage.startsWith('/')
      ? `${baseUrl}${rawOgImage}`
      : rawOgImage
    : '';

  const pageUrl = `${baseUrl}/${tenant.slug || slug}`;

  return {
    metadataBase: new URL(baseUrl),
    title: resolvedTitle,
    description: resolvedDescription,
    openGraph: {
      type: 'website',
      url: pageUrl,
      title: resolvedTitle,
      description: resolvedDescription,
      siteName: tenant.name,
      images: resolvedOgImage
        ? [{ url: resolvedOgImage, width: 1200, height: 630, alt: resolvedTitle }]
        : [],
    },
    twitter: {
      card: 'summary_large_image',
      title: resolvedTitle,
      description: resolvedDescription,
      images: resolvedOgImage ? [resolvedOgImage] : [],
    },
  };
}

function normalizeAttributionSource(raw?: string | string[] | null): string {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val || typeof val !== 'string') return '';
  const cleaned = val
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
  return cleaned;
}

export default async function StorefrontPage({ params, searchParams }: StorefrontPageProps) {
  const { slug } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const attributionSource =
    normalizeAttributionSource(resolvedSearchParams?.source) ||
    normalizeAttributionSource(resolvedSearchParams?.utm_source) ||
    'STOREFRONT';

  // Strict Reserved Word Guard: Prevent dynamic slug from intercepting internal ERP routes
  if (!slug || RESERVED_SLUGS.has(slug.toLowerCase())) {
    redirect('/');
  }

  // Query tenant by slug or subdomain
  const tenant = await prisma.tenant.findFirst({
    where: {
      OR: [
        { slug },
        { subdomain: slug },
      ],
      isActive: true,
      deletedAt: null,
    },
    include: {
      packages: {
        where: {
          isActive: true,
          deletedAt: null,
        },
        include: {
          category: true,
          items: {
            include: {
              serviceComponent: true,
            },
          },
        },
        orderBy: {
          basePrice: 'asc',
        },
        take: 6,
      },
    },
  });

  if (!tenant) {
    notFound();
  }

  // Format packages
  const packages = tenant.packages.map((pkg) => ({
    id: pkg.id,
    name: pkg.name,
    categoryName: pkg.category?.name,
    basePrice: Number(pkg.basePrice),
    notes: pkg.notes,
    items: pkg.items.map((item) => ({
      id: item.id,
      name: item.serviceComponent?.name || 'Studio Coverage',
      quantity: item.quantity,
    })),
  }));

  // Zero private client storage records or selection photos are ever exposed to the public storefront.
  // Storefront displays custom featured media configured by the studio, plus live verified Google Business media.
  const storefrontMedia = (tenant.storefrontMedia || {}) as any;
  const configuredVideos = Array.isArray(storefrontMedia.videos) ? storefrontMedia.videos : [];
  const configuredPhotos = Array.isArray(storefrontMedia.featuredPhotos) ? storefrontMedia.featuredPhotos : [];

  const portfolioItems: StorefrontData['portfolioItems'] = configuredPhotos.map((p: any, idx: number) => ({
    id: p.id || `cp-${idx}`,
    title: p.title || 'Featured Capture',
    category: p.category || 'Weddings',
    imageUrl: p.url,
    tag: 'Studio Featured',
  }));

  // Fetch GMB data (Reviews & Photos) with 3600s cache
  const gmbData = tenant.gmbPlaceId ? await GmbService.getPlaceData(tenant.gmbPlaceId) : null;
  const storefrontConfig = resolveStorefrontConfig(tenant.storefrontConfig);
  const commitmentTenets = resolveCommitmentTenets({
    tenantTenets: tenant.commitmentTenets,
    legacyWhyChooseUs: tenant.whyChooseUs,
  });

  const storefrontData: StorefrontData = {
    tenant: {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      bio: tenant.bio,
      logoUrl: tenant.logoUrl,
      website: tenant.website,
      email: tenant.email,
      phone: tenant.phone,
      city: tenant.city,
      state: tenant.state,
      address: tenant.address,
      currency: tenant.currency || 'INR',
      gmbPlaceId: tenant.gmbPlaceId,
      defaultPromoVideoUrl: tenant.defaultPromoVideoUrl,
    },
    packages,
    portfolioItems,
    videos: configuredVideos,
    gmb: gmbData,
    attributionSource,
    storefrontConfig,
    commitmentTenets,
  };

  return <StorefrontClient data={storefrontData} />;
}
