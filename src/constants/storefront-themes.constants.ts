import type * as React from 'react';

export const STOREFRONT_THEMES = [
  'royal_dark',
  'editorial_ivory',
  'modern_contrast',
] as const;

export type StorefrontThemeId = (typeof STOREFRONT_THEMES)[number];

export const STOREFRONT_ACCENT_COLORS = [
  'amber',
  'rose',
  'emerald',
  'teal',
] as const;

export type StorefrontAccentId = (typeof STOREFRONT_ACCENT_COLORS)[number];

export interface StorefrontThemeMeta {
  id: StorefrontThemeId;
  name: string;
  tagline: string;
  description: string;
  isDark: boolean;
  previewBg: string;
  previewCard: string;
  previewText: string;
  previewBorder: string;
  cssVars: Record<string, string>;
}

export interface StorefrontAccentMeta {
  id: StorefrontAccentId;
  name: string;
  swatchHex: string;
  primaryHex: string;
  primaryForegroundHex: string;
  badgeBgClass: string;
  badgeTextClass: string;
  accentTextClass: string;
  accentTextDarkBgClass: string;
  heroPrimaryBtnClass: string;
}

export const STOREFRONT_THEME_CONFIG: Record<StorefrontThemeId, StorefrontThemeMeta> = {
  royal_dark: {
    id: 'royal_dark',
    name: 'Royal Dark & Gold',
    tagline: 'Cinematic Charcoal',
    description: 'Deep obsidian canvas built for dramatic wedding films & luminous portraits.',
    isDark: true,
    previewBg: '#09090b',
    previewCard: '#18181b',
    previewText: '#fafafa',
    previewBorder: '#27272a',
    cssVars: {
      '--background': '#09090b',
      '--foreground': '#fafafa',
      '--card': '#141418',
      '--card-foreground': '#fafafa',
      '--popover': '#141418',
      '--popover-foreground': '#fafafa',
      '--secondary': '#1f1f25',
      '--secondary-foreground': '#f4f4f5',
      '--muted': '#1c1c21',
      '--muted-foreground': '#a1a1aa',
      '--accent': '#27272a',
      '--accent-foreground': '#fafafa',
      '--border': '#27272a',
      '--input': '#3f3f46',
    },
  },
  editorial_ivory: {
    id: 'editorial_ivory',
    name: 'Minimal Editorial Ivory',
    tagline: 'Warm Magazine Cream',
    description: 'Soft heirloom parchment tones with crisp espresso typography & generous air.',
    isDark: false,
    previewBg: '#faf7f2',
    previewCard: '#ffffff',
    previewText: '#1c1917',
    previewBorder: '#e7dfd3',
    cssVars: {
      '--background': '#faf7f2',
      '--foreground': '#1c1917',
      '--card': '#ffffff',
      '--card-foreground': '#1c1917',
      '--popover': '#ffffff',
      '--popover-foreground': '#1c1917',
      '--secondary': '#f3ede2',
      '--secondary-foreground': '#1c1917',
      '--muted': '#f1ebe0',
      '--muted-foreground': '#57534e',
      '--accent': '#ede5d8',
      '--accent-foreground': '#1c1917',
      '--border': '#e5dccd',
      '--input': '#d6cbb8',
    },
  },
  modern_contrast: {
    id: 'modern_contrast',
    name: 'Modern Crisp Contrast',
    tagline: 'Architectural White',
    description: 'Pure studio gallery white paired with sharp ink borders & ultra-clean contrast.',
    isDark: false,
    previewBg: '#ffffff',
    previewCard: '#fafafa',
    previewText: '#09090b',
    previewBorder: '#e4e4e7',
    cssVars: {
      '--background': '#ffffff',
      '--foreground': '#09090b',
      '--card': '#fafafa',
      '--card-foreground': '#09090b',
      '--popover': '#ffffff',
      '--popover-foreground': '#09090b',
      '--secondary': '#f4f4f5',
      '--secondary-foreground': '#09090b',
      '--muted': '#f4f4f5',
      '--muted-foreground': '#52525b',
      '--accent': '#f4f4f5',
      '--accent-foreground': '#09090b',
      '--border': '#e4e4e7',
      '--input': '#d4d4d8',
    },
  },
};

export const STOREFRONT_ACCENT_CONFIG: Record<StorefrontAccentId, StorefrontAccentMeta> = {
  amber: {
    id: 'amber',
    name: 'Royal Amber',
    swatchHex: '#f59e0b',
    primaryHex: '#d97706',
    primaryForegroundHex: '#ffffff',
    badgeBgClass: 'bg-amber-500/15 border-amber-500/30',
    badgeTextClass: 'text-amber-700',
    accentTextClass: 'text-amber-600',
    accentTextDarkBgClass: 'text-amber-400',
    heroPrimaryBtnClass: 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-amber-500/25',
  },
  rose: {
    id: 'rose',
    name: 'Editorial Rose',
    swatchHex: '#e11d48',
    primaryHex: '#be123c',
    primaryForegroundHex: '#ffffff',
    badgeBgClass: 'bg-rose-500/15 border-rose-500/30',
    badgeTextClass: 'text-rose-700',
    accentTextClass: 'text-rose-600',
    accentTextDarkBgClass: 'text-rose-400',
    heroPrimaryBtnClass: 'bg-rose-500 hover:bg-rose-400 text-white shadow-rose-500/25',
  },
  emerald: {
    id: 'emerald',
    name: 'Classic Emerald',
    swatchHex: '#10b981',
    primaryHex: '#047857',
    primaryForegroundHex: '#ffffff',
    badgeBgClass: 'bg-emerald-500/15 border-emerald-500/30',
    badgeTextClass: 'text-emerald-700',
    accentTextClass: 'text-emerald-600',
    accentTextDarkBgClass: 'text-emerald-400',
    heroPrimaryBtnClass: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/25',
  },
  teal: {
    id: 'teal',
    name: 'Studio Teal',
    swatchHex: '#14b8a6',
    primaryHex: '#0f766e',
    primaryForegroundHex: '#ffffff',
    badgeBgClass: 'bg-teal-500/15 border-teal-500/30',
    badgeTextClass: 'text-teal-700',
    accentTextClass: 'text-teal-600',
    accentTextDarkBgClass: 'text-teal-400',
    heroPrimaryBtnClass: 'bg-teal-400 hover:bg-teal-300 text-slate-950 shadow-teal-500/25',
  },
};

export function getStorefrontThemeStyle(
  themeId: StorefrontThemeId,
  accentId: StorefrontAccentId
): React.CSSProperties {
  const theme = STOREFRONT_THEME_CONFIG[themeId] || STOREFRONT_THEME_CONFIG.royal_dark;
  const accent = STOREFRONT_ACCENT_CONFIG[accentId] || STOREFRONT_ACCENT_CONFIG.amber;

  return {
    ...theme.cssVars,
    '--primary': accent.primaryHex,
    '--primary-foreground': accent.primaryForegroundHex,
    '--ring': accent.swatchHex,
  } as React.CSSProperties;
}
