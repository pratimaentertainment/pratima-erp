import assert from 'node:assert/strict';
import {
  DEFAULT_LOCALE,
  INDIAN_LANGUAGES,
  READY_LOCALES,
  getLanguageMeta,
  normalizeLocale,
  type SupportedReadyLocale,
} from '../src/lib/i18n/languages';
import {
  FALLBACK_DICTIONARY,
  interpolateMessage,
  loadDictionary,
  translateFromDictionaries,
} from '../src/lib/i18n/dictionaries';
import { ON_DEMAND_SCRIPT_FONTS, getOnDemandFontForLocale } from '../src/lib/i18n/fonts';
import { en } from '../src/lib/i18n/messages/en';
import { mr } from '../src/lib/i18n/messages/mr';
import { hi } from '../src/lib/i18n/messages/hi';
import { gu } from '../src/lib/i18n/messages/gu';
import { kn } from '../src/lib/i18n/messages/kn';
import { te } from '../src/lib/i18n/messages/te';
import { ta } from '../src/lib/i18n/messages/ta';
import { bn } from '../src/lib/i18n/messages/bn';
import { ml } from '../src/lib/i18n/messages/ml';
import { pa } from '../src/lib/i18n/messages/pa';
import { or } from '../src/lib/i18n/messages/or';
import { as as assamese } from '../src/lib/i18n/messages/as';
import type { TranslationDictionary } from '../src/lib/i18n/types';

const NATIVE_REGIONAL_DIGITS_RE =
  /[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/;

const ALL_DICTIONARIES: Record<SupportedReadyLocale, TranslationDictionary> = {
  en,
  mr,
  hi,
  gu,
  kn,
  te,
  ta,
  bn,
  ml,
  pa,
  or,
  as: assamese,
};

function collectLeafEntries(obj: unknown, prefix = ''): Array<{ key: string; value: string }> {
  const entries: Array<{ key: string; value: string }> = [];
  if (!obj || typeof obj !== 'object') {
    return entries;
  }

  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const nextKey = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') {
      entries.push({ key: nextKey, value: v });
    } else if (v && typeof v === 'object') {
      entries.push(...collectLeafEntries(v, nextKey));
    } else {
      throw new Error(`Unexpected non-string/non-object leaf at ${nextKey}`);
    }
  }
  return entries;
}

function extractPlaceholders(text: string): string[] {
  const matches = [...text.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)].map((m) => m[1]);
  return [...new Set(matches)].sort();
}

async function runTests() {
  let passedSuites = 0;

  // Suite 1: Registry Integrity (23 total, 12 ready M1+M2, 11 coming_soon M3, 3 RTL)
  assert.equal(INDIAN_LANGUAGES.length, 23, 'Expected 23 total languages (English + 22 Eighth Schedule)');
  const uniqueCodes = new Set(INDIAN_LANGUAGES.map((l) => l.code));
  assert.equal(uniqueCodes.size, 23, 'All 23 language codes must be unique');

  const expectedReadyCodes = ['en', 'mr', 'hi', 'gu', 'kn', 'te', 'ta', 'bn', 'ml', 'pa', 'or', 'as'];
  const ready = INDIAN_LANGUAGES.filter((l) => l.status === 'ready');
  assert.equal(ready.length, 12, 'Expected 12 active ready locales (3 M1 + 9 M2)');
  assert.deepEqual(
    ready.map((l) => l.code),
    expectedReadyCodes,
    'Ready languages must match expected M1 + M2 list'
  );
  assert.deepEqual([...READY_LOCALES], expectedReadyCodes);

  const m1Ready = ready.filter((l) => l.phase === 'M1');
  const m2Ready = ready.filter((l) => l.phase === 'M2');
  assert.equal(m1Ready.length, 3, 'Expected 3 M1 locales');
  assert.equal(m2Ready.length, 9, 'Expected 9 M2 locales');

  const comingSoon = INDIAN_LANGUAGES.filter((l) => l.status === 'coming_soon');
  assert.equal(comingSoon.length, 11, 'Expected 11 remaining M3 coming_soon languages');
  assert.ok(comingSoon.every((l) => l.phase === 'M3'), 'All 11 remaining coming_soon languages must be phase M3');

  const rtlCodes = INDIAN_LANGUAGES.filter((l) => l.dir === 'rtl')
    .map((l) => l.code)
    .sort();
  assert.deepEqual(rtlCodes, ['ks', 'sd', 'ur'], 'Expected ur, ks, sd to be flagged RTL');
  passedSuites++;
  console.log('✓ Suite 1 passed: 23-language registry (12 ready M1+M2, 11 M3 coming_soon, 3 RTL) verified');

  // Suite 2: Locale Normalization & Guardrails (12 ready vs 11 M3 coming_soon)
  for (const code of expectedReadyCodes) {
    assert.equal(normalizeLocale(code), code, `Expected ${code} to normalize cleanly`);
    assert.equal(normalizeLocale(`${code.toUpperCase()}-IN`), code);
    assert.equal(normalizeLocale(`${code}_IN`), code);
  }
  for (const m3Lang of comingSoon) {
    assert.equal(
      normalizeLocale(m3Lang.code),
      DEFAULT_LOCALE,
      `Unready M3 locale "${m3Lang.code}" must fall back to en`
    );
  }
  assert.equal(normalizeLocale(''), DEFAULT_LOCALE);
  assert.equal(normalizeLocale(null), DEFAULT_LOCALE);
  assert.equal(normalizeLocale(undefined), DEFAULT_LOCALE);
  assert.equal(normalizeLocale('../etc/passwd'), DEFAULT_LOCALE);
  assert.equal(normalizeLocale('a'.repeat(50)), DEFAULT_LOCALE);
  assert.equal(getLanguageMeta('gu').nativeName, 'ગુજરાતી');
  assert.equal(getLanguageMeta('ta').nativeName, 'தமிழ்');
  assert.equal(getLanguageMeta('as').nativeName, 'অসমীয়া');
  passedSuites++;
  console.log('✓ Suite 2 passed: normalizeLocale validates all 12 ready locales & rejects 11 M3/invalid locales');

  // Suite 3: Full Key Parity, Zero Empty Values, Zero Native Digits Across All 11 Non-English Dictionaries
  const enLeaves = collectLeafEntries(en);
  const enMap = new Map(enLeaves.map((e) => [e.key, e.value]));
  assert.ok(enMap.size >= 4610, `Expected expanded per-event guest pricing dictionary (>=4610 keys), got ${enMap.size}`);
  for (const requiredSection of ['common.', 'inquiries.', 'leads.', 'followUps.', 'quotations.', 'bookings.', 'invoices.', 'payouts.', 'reports.', 'ledgers.', 'vouchers.', 'financePanels.', 'support.', 'customers.', 'packages.', 'selections.', 'postProduction.', 'dispatch.', 'inventory.', 'opsHub.', 'marketing.', 'faceSearch.', 'hr.', 'settings.', 'settings.team.', 'settings.roles.', 'settings.storefront.', 'settings.storage.', 'settings.integrations.', 'profile.', 'masters.', 'franchise.', 'shell.', 'analytics.', 'billingGate.'] as const) {
    const sectionCount = Array.from(enMap.keys()).filter((k) => k.startsWith(requiredSection)).length;
    assert.ok(sectionCount > 0, `Expected non-empty "${requiredSection}" keys in English dictionary`);
  }

  const nonEnglishLocales = expectedReadyCodes.filter((c) => c !== 'en') as SupportedReadyLocale[];
  assert.equal(nonEnglishLocales.length, 11);

  for (const locale of nonEnglishLocales) {
    const dict = ALL_DICTIONARIES[locale];
    const leaves = collectLeafEntries(dict);
    const map = new Map(leaves.map((e) => [e.key, e.value]));

    assert.equal(
      map.size,
      enMap.size,
      `Locale "${locale}" key count (${map.size}) must equal English (${enMap.size})`
    );

    for (const [key, enVal] of enMap.entries()) {
      assert.ok(enVal.trim().length > 0, `English key "${key}" must be non-empty`);
      assert.ok(map.has(key), `Locale "${locale}" missing key "${key}"`);
      const localizedVal = map.get(key) || '';
      assert.ok(localizedVal.trim().length > 0, `Locale "${locale}" key "${key}" must be non-empty`);
      assert.ok(
        !NATIVE_REGIONAL_DIGITS_RE.test(localizedVal),
        `Locale "${locale}" key "${key}" contains native regional digits ("${localizedVal}"); Western digits (0-9) required`
      );

      // Suite 4 inline: {{param}} placeholder parity
      const expectedParams = extractPlaceholders(enVal);
      const actualParams = extractPlaceholders(localizedVal);
      assert.deepEqual(
        actualParams,
        expectedParams,
        `Locale "${locale}" key "${key}" placeholder mismatch: expected [${expectedParams.join(', ')}], got [${actualParams.join(', ')}]`
      );
    }
  }
  passedSuites += 2; // Suites 3 & 4
  console.log(
    `✓ Suite 3 passed: 100% ${enMap.size}-key parity (4308 -> ${enMap.size}), non-empty strings & zero native regional digits across all 11 dictionaries`
  );
  console.log(`✓ Suite 4 passed: 100% {{param}} placeholder parity across all 12 locales`);

  // Suite 5: Lazy Dictionary Loader, Distinct Assamese vs Bengali & Western-Digit Interpolation
  const loadedEntries = await Promise.all(
    expectedReadyCodes.map(async (code) => ({
      code,
      dict: await loadDictionary(code),
    }))
  );
  for (const { code, dict } of loadedEntries) {
    assert.equal(dict.nav.dashboard, ALL_DICTIONARIES[code as SupportedReadyLocale].nav.dashboard);
  }
  const loadedFallback = await loadDictionary('kok');
  assert.equal(loadedFallback.nav.dashboard, 'Dashboard');

  // Verify Assamese (as) uses authentic Assamese orthography and is distinct from Bengali (bn)
  assert.notEqual(assamese.nav.inquiries, bn.nav.inquiries, 'Assamese inquiries term must differ from Bengali');
  assert.notEqual(assamese.nav.dashboard, bn.nav.dashboard, 'Assamese dashboard term must differ from Bengali');
  assert.notEqual(assamese.dashboard.welcomeBack, bn.dashboard.welcomeBack, 'Assamese greeting must differ from Bengali');
  assert.ok(
    JSON.stringify(assamese).includes('ৰ') && JSON.stringify(assamese).includes('ৱ'),
    'Assamese dictionary must use proper Assamese characters (ৰ, ৱ)'
  );

  assert.equal(
    translateFromDictionaries(gu, FALLBACK_DICTIONARY, 'dashboard.totalInvoiced', {
      amount: '₹1,30,000',
    }),
    'કુલ બિલિંગ: ₹1,30,000'
  );
  assert.equal(
    translateFromDictionaries(ta, FALLBACK_DICTIONARY, 'dashboard.daysOverdue', {
      days: 14,
    }),
    '14 நாட்கள் தாமதம்'
  );
  assert.equal(interpolateMessage('Hello {{name}}', { name: 'Rohan' }), 'Hello Rohan');
  passedSuites++;
  console.log('✓ Suite 5 passed: Lazy loader (12 locales), Assamese vs Bengali distinction & Western-digit interpolation verified');

  // Suite 6: On-Demand Font Registry & Strict English Fallback Safety
  for (const baseLocale of ['en', 'mr', 'hi'] as const) {
    assert.equal(
      getOnDemandFontForLocale(baseLocale),
      null,
      `Base locale "${baseLocale}" must NOT trigger extra M2 on-demand font downloads`
    );
  }
  const expectedM2Fonts: Record<string, string> = {
    gu: 'Noto Sans Gujarati',
    kn: 'Noto Sans Kannada',
    te: 'Noto Sans Telugu',
    ta: 'Noto Sans Tamil',
    bn: 'Noto Sans Bengali',
    ml: 'Noto Sans Malayalam',
    pa: 'Noto Sans Gurmukhi',
    or: 'Noto Sans Oriya',
    as: 'Noto Sans Bengali',
  };
  for (const [locale, expectedFamily] of Object.entries(expectedM2Fonts)) {
    const spec = getOnDemandFontForLocale(locale as SupportedReadyLocale);
    assert.ok(spec, `Expected on-demand font spec for M2 locale "${locale}"`);
    assert.equal(spec.family, expectedFamily);
    assert.ok(spec.googleFontsHref.startsWith('https://fonts.googleapis.com/css2?family='));
  }
  assert.equal(Object.keys(ON_DEMAND_SCRIPT_FONTS).length, 9);

  const partialDict = {
    nav: {
      dashboard: '',
    },
  } as unknown as TranslationDictionary;

  assert.equal(
    translateFromDictionaries(partialDict, FALLBACK_DICTIONARY, 'nav.dashboard'),
    'Dashboard',
    'Empty active translation must fall back to English'
  );
  assert.equal(
    translateFromDictionaries(partialDict, FALLBACK_DICTIONARY, 'dashboard.openInquiries'),
    'Open Inquiries',
    'Missing nested key in active dictionary must fall back to English'
  );
  passedSuites++;
  console.log('✓ Suite 6 passed: On-demand script font registry & strict English fallback safety verified');

  console.log(`\nALL ${passedSuites}/6 i18n FOUNDATION SUITES PASSED.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
