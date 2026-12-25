export type LanguageDirection = 'ltr' | 'rtl';
export type LanguageStatus = 'ready' | 'coming_soon';
export type LanguageRolloutPhase = 'M1' | 'M2' | 'M3';
export type SupportedReadyLocale =
  | 'en'
  | 'mr'
  | 'hi'
  | 'gu'
  | 'kn'
  | 'te'
  | 'ta'
  | 'bn'
  | 'ml'
  | 'pa'
  | 'or'
  | 'as';
export type ReadyLocale = SupportedReadyLocale;

export interface LanguageMeta {
  code: string;
  englishName: string;
  nativeName: string;
  shortLabel: string;
  script: string;
  dir: LanguageDirection;
  status: LanguageStatus;
  phase: LanguageRolloutPhase;
}

export const LOCALE_COOKIE_NAME = 'framiq_locale';
export const LOCALE_STORAGE_KEY = 'framiq_locale';
export const DEFAULT_LOCALE: SupportedReadyLocale = 'en';
export const READY_LOCALES: readonly SupportedReadyLocale[] = [
  'en',
  'mr',
  'hi',
  'gu',
  'kn',
  'te',
  'ta',
  'bn',
  'ml',
  'pa',
  'or',
  'as',
];

/**
 * Complete 23-language registry for India: English + all 22 Eighth Schedule Indian languages.
 * M1 ('en', 'mr', 'hi') and M2 ('gu', 'kn', 'te', 'ta', 'bn', 'ml', 'pa', 'or', 'as') are active;
 * the remaining 11 languages roll out in M3.
 */
export const INDIAN_LANGUAGES: readonly LanguageMeta[] = [
  // M1 — Active Ready Languages
  {
    code: 'en',
    englishName: 'English',
    nativeName: 'English',
    shortLabel: 'EN',
    script: 'Latin',
    dir: 'ltr',
    status: 'ready',
    phase: 'M1',
  },
  {
    code: 'mr',
    englishName: 'Marathi',
    nativeName: 'मराठी',
    shortLabel: 'मरा',
    script: 'Devanagari',
    dir: 'ltr',
    status: 'ready',
    phase: 'M1',
  },
  {
    code: 'hi',
    englishName: 'Hindi',
    nativeName: 'हिन्दी',
    shortLabel: 'हि',
    script: 'Devanagari',
    dir: 'ltr',
    status: 'ready',
    phase: 'M1',
  },

  // M2 — Major Commercial & Regional Expansion (Active)
  {
    code: 'gu',
    englishName: 'Gujarati',
    nativeName: 'ગુજરાતી',
    shortLabel: 'ગુ',
    script: 'Gujarati',
    dir: 'ltr',
    status: 'ready',
    phase: 'M2',
  },
  {
    code: 'kn',
    englishName: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    shortLabel: 'ಕ',
    script: 'Kannada',
    dir: 'ltr',
    status: 'ready',
    phase: 'M2',
  },
  {
    code: 'te',
    englishName: 'Telugu',
    nativeName: 'తెలుగు',
    shortLabel: 'తె',
    script: 'Telugu',
    dir: 'ltr',
    status: 'ready',
    phase: 'M2',
  },
  {
    code: 'ta',
    englishName: 'Tamil',
    nativeName: 'தமிழ்',
    shortLabel: 'த',
    script: 'Tamil',
    dir: 'ltr',
    status: 'ready',
    phase: 'M2',
  },
  {
    code: 'bn',
    englishName: 'Bengali',
    nativeName: 'বাংলা',
    shortLabel: 'বা',
    script: 'Bengali',
    dir: 'ltr',
    status: 'ready',
    phase: 'M2',
  },
  {
    code: 'ml',
    englishName: 'Malayalam',
    nativeName: 'മലയാളം',
    shortLabel: 'മ',
    script: 'Malayalam',
    dir: 'ltr',
    status: 'ready',
    phase: 'M2',
  },
  {
    code: 'pa',
    englishName: 'Punjabi',
    nativeName: 'ਪੰਜਾਬੀ',
    shortLabel: 'ਪੰ',
    script: 'Gurmukhi',
    dir: 'ltr',
    status: 'ready',
    phase: 'M2',
  },
  {
    code: 'or',
    englishName: 'Odia',
    nativeName: 'ଓଡ଼ିଆ',
    shortLabel: 'ଓ',
    script: 'Odia',
    dir: 'ltr',
    status: 'ready',
    phase: 'M2',
  },
  {
    code: 'as',
    englishName: 'Assamese',
    nativeName: 'অসমীয়া',
    shortLabel: 'অ',
    script: 'Bengali-Assamese',
    dir: 'ltr',
    status: 'ready',
    phase: 'M2',
  },

  // M3 — Remaining Eighth Schedule Languages (Coming Soon)
  {
    code: 'kok',
    englishName: 'Konkani',
    nativeName: 'कोंकणी',
    shortLabel: 'कों',
    script: 'Devanagari',
    dir: 'ltr',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'ur',
    englishName: 'Urdu',
    nativeName: 'اردو',
    shortLabel: 'UR',
    script: 'Perso-Arabic',
    dir: 'rtl',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'mai',
    englishName: 'Maithili',
    nativeName: 'मैथिली',
    shortLabel: 'मै',
    script: 'Devanagari',
    dir: 'ltr',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'ne',
    englishName: 'Nepali',
    nativeName: 'नेपाली',
    shortLabel: 'ने',
    script: 'Devanagari',
    dir: 'ltr',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'mni',
    englishName: 'Manipuri (Meitei)',
    nativeName: 'মৈতৈলোন্',
    shortLabel: 'MNI',
    script: 'Bengali / Meitei Mayek',
    dir: 'ltr',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'brx',
    englishName: 'Bodo',
    nativeName: 'बड़ो',
    shortLabel: 'ब',
    script: 'Devanagari',
    dir: 'ltr',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'doi',
    englishName: 'Dogri',
    nativeName: 'डोगरी',
    shortLabel: 'डो',
    script: 'Devanagari',
    dir: 'ltr',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'sat',
    englishName: 'Santali',
    nativeName: 'संताली',
    shortLabel: 'SAT',
    script: 'Ol Chiki / Devanagari',
    dir: 'ltr',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'sa',
    englishName: 'Sanskrit',
    nativeName: 'संस्कृतम्',
    shortLabel: 'सं',
    script: 'Devanagari',
    dir: 'ltr',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'ks',
    englishName: 'Kashmiri',
    nativeName: 'کٲشُر',
    shortLabel: 'KS',
    script: 'Perso-Arabic',
    dir: 'rtl',
    status: 'coming_soon',
    phase: 'M3',
  },
  {
    code: 'sd',
    englishName: 'Sindhi',
    nativeName: 'سنڌي',
    shortLabel: 'SD',
    script: 'Perso-Arabic',
    dir: 'rtl',
    status: 'coming_soon',
    phase: 'M3',
  },
] as const;

const READY_SET = new Set<string>(READY_LOCALES);

/**
 * Safely normalizes any raw cookie/storage/URL string into an active ready locale (M1 + M2).
 * Any unknown, unready ('coming_soon'), empty, or malformed value falls back cleanly to 'en'.
 */
export function normalizeLocale(raw?: string | null): SupportedReadyLocale {
  if (!raw || typeof raw !== 'string') return DEFAULT_LOCALE;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 24 || !/^[a-z0-9_-]+$/.test(cleaned)) {
    return DEFAULT_LOCALE;
  }
  if (READY_SET.has(cleaned)) {
    return cleaned as SupportedReadyLocale;
  }
  const baseTag = cleaned.split(/[-_]/)[0];
  if (baseTag && READY_SET.has(baseTag)) {
    return baseTag as SupportedReadyLocale;
  }
  return DEFAULT_LOCALE;
}

export function getLanguageMeta(code?: string | null): LanguageMeta {
  const normalized = normalizeLocale(code);
  return INDIAN_LANGUAGES.find((lang) => lang.code === normalized) ?? INDIAN_LANGUAGES[0];
}
