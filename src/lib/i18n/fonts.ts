import type { SupportedReadyLocale } from './languages';

export interface OnDemandFontSpec {
  id: string;
  family: string;
  cssFamily: string;
  googleFontsHref: string;
  script: string;
}

const BENGALI_ASSAMESE_FONT: OnDemandFontSpec = {
  id: 'framiq-font-bengali',
  family: 'Noto Sans Bengali',
  cssFamily: "'Noto Sans Bengali'",
  googleFontsHref:
    'https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap',
  script: 'Bengali / Assamese',
};

/**
 * On-demand script font registry for Batch M2 regional Indian languages.
 * English ('en'), Marathi ('mr'), and Hindi ('hi') remain null so initial bundles
 * never trigger unnecessary extra Indic font downloads.
 */
export const ON_DEMAND_SCRIPT_FONTS: Partial<Record<SupportedReadyLocale, OnDemandFontSpec>> = {
  gu: {
    id: 'framiq-font-gujarati',
    family: 'Noto Sans Gujarati',
    cssFamily: "'Noto Sans Gujarati'",
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@400;500;600;700&display=swap',
    script: 'Gujarati',
  },
  kn: {
    id: 'framiq-font-kannada',
    family: 'Noto Sans Kannada',
    cssFamily: "'Noto Sans Kannada'",
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400;500;600;700&display=swap',
    script: 'Kannada',
  },
  te: {
    id: 'framiq-font-telugu',
    family: 'Noto Sans Telugu',
    cssFamily: "'Noto Sans Telugu'",
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Noto+Sans+Telugu:wght@400;500;600;700&display=swap',
    script: 'Telugu',
  },
  ta: {
    id: 'framiq-font-tamil',
    family: 'Noto Sans Tamil',
    cssFamily: "'Noto Sans Tamil'",
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap',
    script: 'Tamil',
  },
  bn: BENGALI_ASSAMESE_FONT,
  ml: {
    id: 'framiq-font-malayalam',
    family: 'Noto Sans Malayalam',
    cssFamily: "'Noto Sans Malayalam'",
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Noto+Sans+Malayalam:wght@400;500;600;700&display=swap',
    script: 'Malayalam',
  },
  pa: {
    id: 'framiq-font-gurmukhi',
    family: 'Noto Sans Gurmukhi',
    cssFamily: "'Noto Sans Gurmukhi'",
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Noto+Sans+Gurmukhi:wght@400;500;600;700&display=swap',
    script: 'Gurmukhi',
  },
  or: {
    id: 'framiq-font-oriya',
    family: 'Noto Sans Oriya',
    cssFamily: "'Noto Sans Oriya'",
    googleFontsHref:
      'https://fonts.googleapis.com/css2?family=Noto+Sans+Oriya:wght@400;500;600;700&display=swap',
    script: 'Odia',
  },
  as: BENGALI_ASSAMESE_FONT,
};

export function getOnDemandFontForLocale(locale: SupportedReadyLocale): OnDemandFontSpec | null {
  return ON_DEMAND_SCRIPT_FONTS[locale] ?? null;
}

/**
 * Injects the regional Google Font stylesheet strictly when an M2 locale becomes active,
 * avoiding duplicate <link> elements and setting --font-indic on documentElement.
 */
export function ensureLocaleFontLoaded(locale: SupportedReadyLocale): OnDemandFontSpec | null {
  const spec = getOnDemandFontForLocale(locale);

  if (typeof document === 'undefined') {
    return spec;
  }

  document.documentElement.dataset.locale = locale;

  if (!spec) {
    document.documentElement.style.removeProperty('--font-indic');
    return null;
  }

  document.documentElement.style.setProperty('--font-indic', spec.cssFamily);

  const existing = document.head.querySelector(`link[data-framiq-font="${spec.id}"]`);
  if (!existing) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = spec.googleFontsHref;
    link.setAttribute('data-framiq-font', spec.id);
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  }

  return spec;
}
