import { cookies } from 'next/headers';
import { FALLBACK_DICTIONARY, loadDictionary } from './dictionaries';
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_NAME,
  getLanguageMeta,
  normalizeLocale,
  type LanguageMeta,
  type SupportedReadyLocale,
} from './languages';
import type { TranslationDictionary } from './types';

export interface ServerLocalePayload {
  locale: SupportedReadyLocale;
  meta: LanguageMeta;
  dictionary: TranslationDictionary;
  fallbackDictionary: TranslationDictionary;
}

export async function getServerLocale(): Promise<ServerLocalePayload> {
  let rawLocale: string | undefined;

  try {
    const cookieStore = await cookies();
    rawLocale = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
  } catch {
    rawLocale = DEFAULT_LOCALE;
  }

  const locale = normalizeLocale(rawLocale);
  const dictionary = await loadDictionary(locale);

  return {
    locale,
    meta: getLanguageMeta(locale),
    dictionary,
    fallbackDictionary: FALLBACK_DICTIONARY,
  };
}
