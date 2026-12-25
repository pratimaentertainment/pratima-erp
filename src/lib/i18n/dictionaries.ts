import { en } from './messages/en';
import { DEFAULT_LOCALE, normalizeLocale, type SupportedReadyLocale } from './languages';
import type { TranslationDictionary, TranslationKey, TranslationParams } from './types';

export const FALLBACK_DICTIONARY: TranslationDictionary = en;

const dictionaryCache: Partial<Record<SupportedReadyLocale, TranslationDictionary>> = {
  en,
};

const pendingLoads: Partial<Record<SupportedReadyLocale, Promise<TranslationDictionary>>> = {};

export function getCachedDictionary(locale: SupportedReadyLocale): TranslationDictionary | undefined {
  return dictionaryCache[locale];
}

export async function loadDictionary(rawLocale?: string | null): Promise<TranslationDictionary> {
  const locale = normalizeLocale(rawLocale);
  const cached = dictionaryCache[locale];
  if (cached) {
    return cached;
  }

  const inflight = pendingLoads[locale];
  if (inflight) {
    return inflight;
  }

  const promise = (async (): Promise<TranslationDictionary> => {
    try {
      switch (locale) {
        case 'mr':
          return (dictionaryCache.mr = (await import('./messages/mr')).mr);
        case 'hi':
          return (dictionaryCache.hi = (await import('./messages/hi')).hi);
        case 'gu':
          return (dictionaryCache.gu = (await import('./messages/gu')).gu);
        case 'kn':
          return (dictionaryCache.kn = (await import('./messages/kn')).kn);
        case 'te':
          return (dictionaryCache.te = (await import('./messages/te')).te);
        case 'ta':
          return (dictionaryCache.ta = (await import('./messages/ta')).ta);
        case 'bn':
          return (dictionaryCache.bn = (await import('./messages/bn')).bn);
        case 'ml':
          return (dictionaryCache.ml = (await import('./messages/ml')).ml);
        case 'pa':
          return (dictionaryCache.pa = (await import('./messages/pa')).pa);
        case 'or':
          return (dictionaryCache.or = (await import('./messages/or')).or);
        case 'as':
          return (dictionaryCache.as = (await import('./messages/as')).as);
        case 'en':
        default:
          return FALLBACK_DICTIONARY;
      }
    } catch {
      return FALLBACK_DICTIONARY;
    } finally {
      delete pendingLoads[locale];
    }
  })();

  pendingLoads[locale] = promise;
  return promise;
}

export function resolveNestedMessage(source: unknown, dottedKey: string): string | undefined {
  if (!source || typeof source !== 'object' || !dottedKey) {
    return undefined;
  }

  const segments = dottedKey.split('.');
  let current: unknown = source;

  for (const segment of segments) {
    if (!current || typeof current !== 'object') {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, segment)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }

  return typeof current === 'string' && current.length > 0 ? current : undefined;
}

export function interpolateMessage(template: string, params?: TranslationParams): string {
  if (!params) {
    return template;
  }

  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, token: string) => {
    if (!Object.prototype.hasOwnProperty.call(params, token)) {
      return match;
    }
    const value = params[token];
    if (value === undefined || value === null) {
      return '';
    }
    return String(value);
  });
}

export function translateFromDictionaries(
  activeDict: TranslationDictionary | null | undefined,
  fallbackDict: TranslationDictionary,
  key: TranslationKey | (string & {}),
  params?: TranslationParams
): string {
  const keyStr = String(key);
  const template =
    resolveNestedMessage(activeDict, keyStr) ??
    resolveNestedMessage(fallbackDict, keyStr) ??
    (DEFAULT_LOCALE === 'en' ? keyStr : keyStr);

  return interpolateMessage(template, params);
}
