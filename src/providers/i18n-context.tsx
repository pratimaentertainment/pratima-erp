'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  FALLBACK_DICTIONARY,
  getCachedDictionary,
  loadDictionary,
  translateFromDictionaries,
} from '@/lib/i18n/dictionaries';
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_NAME,
  LOCALE_STORAGE_KEY,
  getLanguageMeta,
  normalizeLocale,
  type LanguageMeta,
  type SupportedReadyLocale,
} from '@/lib/i18n/languages';
import { ensureLocaleFontLoaded } from '@/lib/i18n/fonts';
import type { TranslationDictionary, TranslationKey, TranslationParams } from '@/lib/i18n/types';

export interface I18nContextValue {
  locale: SupportedReadyLocale;
  languageMeta: LanguageMeta;
  dictionary: TranslationDictionary;
  isLoadingLocale: boolean;
  setLocale: (nextLocale: string) => Promise<void>;
  t: (key: TranslationKey | (string & {}), params?: TranslationParams) => string;
}

const defaultTranslate = (key: TranslationKey | (string & {}), params?: TranslationParams) =>
  translateFromDictionaries(FALLBACK_DICTIONARY, FALLBACK_DICTIONARY, key, params);

const I18nContext = createContext<I18nContextValue | null>(null);

function readCookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const cookies = document.cookie ? document.cookie.split('; ') : [];
  const prefix = `${name}=`;
  for (const entry of cookies) {
    if (entry.startsWith(prefix)) {
      return decodeURIComponent(entry.slice(prefix.length));
    }
  }
  return null;
}

function persistLocaleClient(locale: SupportedReadyLocale) {
  if (typeof document !== 'undefined') {
    document.cookie = `${LOCALE_COOKIE_NAME}=${encodeURIComponent(locale)}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.lang = locale;
    document.documentElement.dir = getLanguageMeta(locale).dir;
    ensureLocaleFontLoaded(locale);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage failures in private/restricted browsers
    }
  }
}

export function I18nProvider({
  initialLocale = DEFAULT_LOCALE,
  initialDictionary,
  children,
}: {
  initialLocale?: SupportedReadyLocale;
  initialDictionary?: TranslationDictionary;
  children: React.ReactNode;
}) {
  const safeInitialLocale = normalizeLocale(initialLocale);
  const [locale, setLocaleState] = useState<SupportedReadyLocale>(safeInitialLocale);
  const [dictionary, setDictionary] = useState<TranslationDictionary>(
    () => initialDictionary ?? getCachedDictionary(safeInitialLocale) ?? FALLBACK_DICTIONARY
  );
  const [isLoadingLocale, setIsLoadingLocale] = useState(false);
  const latestRequestId = useRef(0);

  const applyLocale = useCallback(async (rawNext: string, persist = true) => {
    const next = normalizeLocale(rawNext);
    const requestId = ++latestRequestId.current;

    if (persist) {
      persistLocaleClient(next);
    }

    const cached = getCachedDictionary(next);
    if (cached) {
      setLocaleState(next);
      setDictionary(cached);
      setIsLoadingLocale(false);
      return;
    }

    setIsLoadingLocale(true);
    const loaded = await loadDictionary(next);
    if (requestId !== latestRequestId.current) {
      return;
    }
    setLocaleState(next);
    setDictionary(loaded);
    setIsLoadingLocale(false);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = getLanguageMeta(locale).dir;
    ensureLocaleFontLoaded(locale);
  }, [locale]);

  useEffect(() => {
    let cancelled = false;
    const cookieLocale = readCookieValue(LOCALE_COOKIE_NAME);
    let storedLocale: string | null = null;
    try {
      storedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      storedLocale = null;
    }

    if (!cookieLocale && storedLocale) {
      const normalizedStored = normalizeLocale(storedLocale);
      if (normalizedStored !== safeInitialLocale) {
        persistLocaleClient(normalizedStored);
        void loadDictionary(normalizedStored).then((loaded) => {
          if (cancelled) return;
          setLocaleState(normalizedStored);
          setDictionary(loaded);
        });
      } else {
        persistLocaleClient(normalizedStored);
      }
      return () => {
        cancelled = true;
      };
    }

    if (cookieLocale) {
      const normalizedCookie = normalizeLocale(cookieLocale);
      try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, normalizedCookie);
      } catch {
        // Ignore storage failures
      }
    }

    return () => {
      cancelled = true;
    };
  }, [safeInitialLocale]);

  const setLocale = useCallback(
    async (nextLocale: string) => {
      await applyLocale(nextLocale, true);
    },
    [applyLocale]
  );

  const t = useCallback(
    (key: TranslationKey | (string & {}), params?: TranslationParams) =>
      translateFromDictionaries(dictionary, FALLBACK_DICTIONARY, key, params),
    [dictionary]
  );

  const languageMeta = useMemo(() => getLanguageMeta(locale), [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      languageMeta,
      dictionary,
      isLoadingLocale,
      setLocale,
      t,
    }),
    [locale, languageMeta, dictionary, isLoadingLocale, setLocale, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useOptionalI18n(): I18nContextValue | null {
  return useContext(I18nContext);
}

export function useTranslation(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (ctx) {
    return ctx;
  }

  return {
    locale: DEFAULT_LOCALE,
    languageMeta: getLanguageMeta(DEFAULT_LOCALE),
    dictionary: FALLBACK_DICTIONARY,
    isLoadingLocale: false,
    setLocale: async () => {},
    t: defaultTranslate,
  };
}
