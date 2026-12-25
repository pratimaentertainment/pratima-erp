import assert from 'node:assert/strict';
import {
  DEFAULT_LOCALE,
  INDIAN_LANGUAGES,
  READY_LOCALES,
  getLanguageMeta,
  normalizeLocale,
} from '../src/lib/i18n/languages';
import {
  FALLBACK_DICTIONARY,
  interpolateMessage,
  loadDictionary,
  translateFromDictionaries,
} from '../src/lib/i18n/dictionaries';
import { en } from '../src/lib/i18n/messages/en';
import { mr } from '../src/lib/i18n/messages/mr';
import { hi } from '../src/lib/i18n/messages/hi';
import type { TranslationDictionary } from '../src/lib/i18n/types';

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

  // Suite 1: Registry Integrity (23 Indian languages)
  assert.equal(INDIAN_LANGUAGES.length, 23, 'Expected 23 total languages (English + 22 Eighth Schedule)');
  const uniqueCodes = new Set(INDIAN_LANGUAGES.map((l) => l.code));
  assert.equal(uniqueCodes.size, 23, 'All 23 language codes must be unique');

  const ready = INDIAN_LANGUAGES.filter((l) => l.status === 'ready');
  assert.deepEqual(
    ready.map((l) => l.code),
    [...READY_LOCALES],
    'Ready languages must match READY_LOCALES (en, mr, hi)'
  );
  assert.ok(ready.every((l) => l.phase === 'M1'), 'All ready languages must belong to phase M1');

  const comingSoon = INDIAN_LANGUAGES.filter((l) => l.status === 'coming_soon');
  assert.equal(comingSoon.length, 20, 'Expected 20 coming_soon languages for M2/M3');

  const rtlCodes = INDIAN_LANGUAGES.filter((l) => l.dir === 'rtl')
    .map((l) => l.code)
    .sort();
  assert.deepEqual(rtlCodes, ['ks', 'sd', 'ur'], 'Expected ur, ks, sd to be flagged RTL');
  passedSuites++;
  console.log('✓ Suite 1 passed: 23-language registry, M1 ready set, and RTL flags verified');

  // Suite 2: Locale Normalization & Guardrails
  assert.equal(normalizeLocale('en'), 'en');
  assert.equal(normalizeLocale('mr'), 'mr');
  assert.equal(normalizeLocale('hi'), 'hi');
  assert.equal(normalizeLocale('MR-IN'), 'mr');
  assert.equal(normalizeLocale('hi_IN'), 'hi');
  assert.equal(normalizeLocale('ta'), DEFAULT_LOCALE, 'Unready M2 language must normalize back to en');
  assert.equal(normalizeLocale('ur'), DEFAULT_LOCALE, 'Unready RTL language must normalize back to en');
  assert.equal(normalizeLocale(''), DEFAULT_LOCALE);
  assert.equal(normalizeLocale(null), DEFAULT_LOCALE);
  assert.equal(normalizeLocale(undefined), DEFAULT_LOCALE);
  assert.equal(normalizeLocale('../etc/passwd'), DEFAULT_LOCALE);
  assert.equal(normalizeLocale('a'.repeat(50)), DEFAULT_LOCALE);
  assert.equal(getLanguageMeta('mr').nativeName, 'मराठी');
  assert.equal(getLanguageMeta('hi').nativeName, 'हिन्दी');
  passedSuites++;
  console.log('✓ Suite 2 passed: normalizeLocale & getLanguageMeta guardrails verified');

  // Suite 3: Dictionary Key Parity (en vs mr vs hi)
  const enLeaves = collectLeafEntries(en);
  const mrLeaves = collectLeafEntries(mr);
  const hiLeaves = collectLeafEntries(hi);

  const enMap = new Map(enLeaves.map((e) => [e.key, e.value]));
  const mrMap = new Map(mrLeaves.map((e) => [e.key, e.value]));
  const hiMap = new Map(hiLeaves.map((e) => [e.key, e.value]));

  assert.ok(enLeaves.length > 100, 'Expected comprehensive M1 dictionary coverage');
  for (const [key, val] of enMap.entries()) {
    assert.ok(val.trim().length > 0, `English key "${key}" must be non-empty`);
    const mrVal = mrMap.get(key) || '';
    const hiVal = hiMap.get(key) || '';
    assert.ok(mrMap.has(key), `Marathi dictionary missing key "${key}"`);
    assert.ok(mrVal.trim().length > 0, `Marathi key "${key}" must be non-empty`);
    assert.ok(!/[\u0966-\u096F]/.test(mrVal), `Marathi key "${key}" must keep Western digits (0-9)`);
    assert.ok(hiMap.has(key), `Hindi dictionary missing key "${key}"`);
    assert.ok(hiVal.trim().length > 0, `Hindi key "${key}" must be non-empty`);
    assert.ok(!/[\u0966-\u096F]/.test(hiVal), `Hindi key "${key}" must keep Western digits (0-9)`);
  }
  assert.equal(mrMap.size, enMap.size, 'Marathi dictionary must not contain stale extra keys');
  assert.equal(hiMap.size, enMap.size, 'Hindi dictionary must not contain stale extra keys');
  passedSuites++;
  console.log(`✓ Suite 3 passed: 100% key parity verified across ${enMap.size} keys (en / mr / hi)`);

  // Suite 4: Interpolation Placeholder Parity
  for (const [key, enVal] of enMap.entries()) {
    const expectedParams = extractPlaceholders(enVal);
    const mrParams = extractPlaceholders(mrMap.get(key) || '');
    const hiParams = extractPlaceholders(hiMap.get(key) || '');
    assert.deepEqual(
      mrParams,
      expectedParams,
      `Marathi key "${key}" placeholder mismatch: expected ${expectedParams.join(',')}, got ${mrParams.join(',')}`
    );
    assert.deepEqual(
      hiParams,
      expectedParams,
      `Hindi key "${key}" placeholder mismatch: expected ${expectedParams.join(',')}, got ${hiParams.join(',')}`
    );
  }
  passedSuites++;
  console.log('✓ Suite 4 passed: 100% {{param}} placeholder parity across en / mr / hi');

  // Suite 5: Lazy Dictionary Loader & Western-Digit Interpolation
  const loadedEn = await loadDictionary('en');
  const loadedMr = await loadDictionary('mr');
  const loadedHi = await loadDictionary('hi');
  const loadedUnknown = await loadDictionary('ta');

  assert.equal(loadedEn.nav.dashboard, 'Dashboard');
  assert.equal(loadedMr.nav.dashboard, 'डॅशबोर्ड');
  assert.equal(loadedHi.nav.dashboard, 'डैशबोर्ड');
  assert.equal(loadedUnknown.nav.dashboard, 'Dashboard');

  assert.equal(
    translateFromDictionaries(loadedMr, FALLBACK_DICTIONARY, 'dashboard.totalInvoiced', {
      amount: '₹1,30,000',
    }),
    'एकूण बिल रक्कम: ₹1,30,000'
  );
  assert.equal(
    translateFromDictionaries(loadedHi, FALLBACK_DICTIONARY, 'dashboard.daysOverdue', {
      days: 14,
    }),
    '14 दिन बकाया'
  );
  assert.equal(interpolateMessage('Hello {{name}}', { name: 'Rohan' }), 'Hello Rohan');
  passedSuites++;
  console.log('✓ Suite 5 passed: Lazy dictionary loading & Western-digit interpolation verified');

  // Suite 6: Strict English Fallback Safety (Never return raw dotted keys)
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
  console.log('✓ Suite 6 passed: Strict English fallback safety verified');

  console.log(`\nALL ${passedSuites}/6 i18n FOUNDATION SUITES PASSED.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
