import { z } from 'zod';
import {
  STOREFRONT_THEMES,
  STOREFRONT_ACCENT_COLORS,
  type StorefrontThemeId,
  type StorefrontAccentId,
} from '@/constants/storefront-themes.constants';

const ALLOWED_RELATIVE_PREFIXES = ['/api/gmb/photo'];

export function isSafeStorefrontImageUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  // Reject dangerous or non-web schemes explicitly
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:') ||
    lower.startsWith('//')
  ) {
    return false;
  }

  // Allow safe internal proxy paths (e.g., GMB photo proxy)
  if (trimmed.startsWith('/')) {
    return ALLOWED_RELATIVE_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return Boolean(parsed.hostname);
    }
    // Permit localhost http only in local development testing
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export const safeImageUrlSchema = z
  .string()
  .trim()
  .refine(isSafeStorefrontImageUrl, {
    message: 'Image URL must be a valid https:// URL or verified Google Business photo path.',
  });

export const storefrontHeroImageSchema = z.object({
  url: safeImageUrlSchema,
  alt: z.string().trim().max(180).optional().default(''),
  source: z.enum(['byos', 'gmb', 'url']).default('url'),
  storageKey: z.string().trim().max(512).optional(),
});

export const storefrontConfigSchema = z.object({
  theme: z.enum(STOREFRONT_THEMES).default('royal_dark'),
  accentColor: z.enum(STOREFRONT_ACCENT_COLORS).default('amber'),
  heroImages: z.array(storefrontHeroImageSchema).max(5, 'Maximum 5 hero slider images allowed.').default([]),
  heroEyebrow: z.string().trim().max(80).optional().default(''),
  heroTitle: z.string().trim().max(140).optional().default(''),
  heroSubtitle: z.string().trim().max(320).optional().default(''),
  showWhyChooseUs: z.boolean().default(true),
  ogTitle: z.string().trim().max(120).optional().default(''),
  ogDescription: z.string().trim().max(260).optional().default(''),
  ogImageUrl: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((val) => !val || isSafeStorefrontImageUrl(val), {
      message: 'OG preview image must be a valid https:// URL or verified Google Business photo path.',
    }),
});

export type StorefrontHeroImage = z.infer<typeof storefrontHeroImageSchema>;
export type StorefrontConfig = z.infer<typeof storefrontConfigSchema>;

export const DEFAULT_STOREFRONT_CONFIG: StorefrontConfig = {
  theme: 'royal_dark',
  accentColor: 'amber',
  heroImages: [],
  heroEyebrow: '',
  heroTitle: '',
  heroSubtitle: '',
  showWhyChooseUs: true,
  ogTitle: '',
  ogDescription: '',
  ogImageUrl: '',
};

export function resolveStorefrontConfig(raw: unknown): StorefrontConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_STOREFRONT_CONFIG, heroImages: [] };
  }

  const parsed = storefrontConfigSchema.safeParse(raw);
  if (parsed.success) {
    return parsed.data;
  }

  const obj = raw as Record<string, unknown>;
  const safeTheme: StorefrontThemeId = STOREFRONT_THEMES.includes(obj.theme as StorefrontThemeId)
    ? (obj.theme as StorefrontThemeId)
    : 'royal_dark';
  const safeAccent: StorefrontAccentId = STOREFRONT_ACCENT_COLORS.includes(
    obj.accentColor as StorefrontAccentId
  )
    ? (obj.accentColor as StorefrontAccentId)
    : 'amber';

  const heroImages: StorefrontHeroImage[] = Array.isArray(obj.heroImages)
    ? obj.heroImages
        .map((item) => storefrontHeroImageSchema.safeParse(item))
        .filter((res): res is { success: true; data: StorefrontHeroImage } => res.success)
        .map((res) => res.data)
        .slice(0, 5)
    : [];

  const rawOgUrl = typeof obj.ogImageUrl === 'string' ? obj.ogImageUrl.trim() : '';

  return {
    theme: safeTheme,
    accentColor: safeAccent,
    heroImages,
    heroEyebrow: typeof obj.heroEyebrow === 'string' ? obj.heroEyebrow.trim().slice(0, 80) : '',
    heroTitle: typeof obj.heroTitle === 'string' ? obj.heroTitle.trim().slice(0, 140) : '',
    heroSubtitle: typeof obj.heroSubtitle === 'string' ? obj.heroSubtitle.trim().slice(0, 320) : '',
    showWhyChooseUs: typeof obj.showWhyChooseUs === 'boolean' ? obj.showWhyChooseUs : true,
    ogTitle: typeof obj.ogTitle === 'string' ? obj.ogTitle.trim().slice(0, 120) : '',
    ogDescription: typeof obj.ogDescription === 'string' ? obj.ogDescription.trim().slice(0, 260) : '',
    ogImageUrl: rawOgUrl && isSafeStorefrontImageUrl(rawOgUrl) ? rawOgUrl : '',
  };
}
