/**
 * Shared client & server utilities for parsing, formatting, and displaying
 * Inquiry budget strings, campaign hints, and notes safely.
 */

const CURRENCY_INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINRCompact(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '₹0';
  return CURRENCY_INR_FORMATTER.format(Math.round(amount));
}

function parseSingleBudgetToken(token: string): number {
  let clean = token
    .replace(/[₹$,]/g, '')
    .replace(/\b(?:rs\.?|inr)\b/gi, '')
    .trim()
    .toLowerCase();

  if (!clean) return 0;

  let multiplier = 1;
  if (/(?:crores?|cr)\b/i.test(clean) || clean.endsWith('cr')) {
    multiplier = 10000000;
    clean = clean.replace(/(?:crores?|cr)/gi, '').trim();
  } else if (/(?:lakhs?|lacs?|lac|l)\b/i.test(clean) || clean.endsWith('l')) {
    multiplier = 100000;
    clean = clean.replace(/(?:lakhs?|lacs?|lac|l)/gi, '').trim();
  } else if (/k\b/i.test(clean) || clean.endsWith('k')) {
    multiplier = 1000;
    clean = clean.replace(/k/gi, '').trim();
  }

  const numMatch = clean.match(/\d+(?:\.\d+)?/);
  if (!numMatch) return 0;
  const num = parseFloat(numMatch[0]);
  return Number.isFinite(num) && num > 0 ? Math.round(num * multiplier) : 0;
}

/**
 * Extracts a raw budget snippet from legacy notes if `budgetRange` column is empty.
 */
export function extractBudgetTextFromNotes(notes?: string | null): string | null {
  if (!notes) return null;
  const lines = notes.split(/\r?\n/);
  for (const line of lines) {
    const bracketMatch = line.match(/\[\s*(?:Estimated\s+)?Budget\s*:\s*([^\]]+)\]/i);
    if (bracketMatch?.[1]?.trim()) {
      return bracketMatch[1].trim();
    }
    const colonMatch = line.match(/^\s*(?:•\s*)?(?:Estimated\s+)?Budget(?:\s+Range)?\s*:\s*(.+)$/i);
    if (colonMatch?.[1]?.trim()) {
      return colonMatch[1].trim();
    }
  }
  return null;
}

/**
 * Parses numbers, INR strings, shorthand (`85k`, `1.2L`), and ranges (`₹80k - ₹1.2L`)
 * into a numeric INR amount (midpoint for ranges) suitable for sorting and `Lead.expectedRevenue`.
 */
export function parseInquiryBudgetAmount(
  budgetInput?: string | number | null,
  notes?: string | null
): number | null {
  if (typeof budgetInput === 'number') {
    return Number.isFinite(budgetInput) && budgetInput > 0 ? Math.round(budgetInput) : null;
  }

  const candidate =
    typeof budgetInput === 'string' && budgetInput.trim()
      ? budgetInput.trim()
      : extractBudgetTextFromNotes(notes);

  if (!candidate) return null;

  if (candidate.includes('-') || candidate.includes('–') || candidate.includes('—') || /\bto\b/i.test(candidate)) {
    const parts = candidate
      .split(/[-–—]|\bto\b/i)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const v1 = parseSingleBudgetToken(parts[0]);
      const v2 = parseSingleBudgetToken(parts[1]);
      if (v1 > 0 && v2 > 0) {
        return Math.round((v1 + v2) / 2);
      }
      const single = v1 > 0 ? v1 : v2;
      return single > 0 ? single : null;
    }
  }

  const parsed = parseSingleBudgetToken(candidate);
  return parsed > 0 ? parsed : null;
}

/**
 * Formats an inquiry's budget for UI display, keeping exact customer text (e.g. `₹80k – ₹1.2L`)
 * while formatting bare numeric entries cleanly as INR (`₹85,000`).
 */
export function formatInquiryBudgetDisplay(inquiry: {
  budgetRange?: string | null;
  budget?: number | null;
  notes?: string | null;
}): string | null {
  const raw = inquiry.budgetRange?.trim() || extractBudgetTextFromNotes(inquiry.notes);
  if (raw) {
    const numericOnly = raw.replace(/[₹,\s]/g, '').replace(/^(?:rs\.?|inr)\s*/i, '');
    if (/^\d+(?:\.\d+)?$/.test(numericOnly)) {
      const num = parseFloat(numericOnly);
      if (Number.isFinite(num) && num > 0) {
        return formatINRCompact(num);
      }
    }
    const hasCurrency = /[₹$]|rs\.?|inr/i.test(raw);
    return hasCurrency ? raw : /^\d/.test(raw) ? `₹${raw}` : raw;
  }

  if (typeof inquiry.budget === 'number' && inquiry.budget > 0) {
    return formatINRCompact(inquiry.budget);
  }

  return null;
}

/**
 * Extracts campaign / webhook hint metadata stored inside webhook notes for subtle tooltips.
 */
export function extractCampaignHint(notes?: string | null): string | null {
  if (!notes) return null;
  const lines = notes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const hints: string[] = [];
  for (const line of lines) {
    if (line.startsWith('Campaign:')) {
      const cleaned = line.replace(/\s*\(ID:\s*N\/A\)\s*$/i, '').trim();
      if (cleaned && cleaned !== 'Campaign: Meta Campaign') hints.push(cleaned);
    } else if (line.startsWith('Ad:')) {
      const cleaned = line.replace(/\s*\(ID:\s*N\/A\)\s*$/i, '').trim();
      if (cleaned && cleaned !== 'Ad: Ad Creative') hints.push(cleaned);
    } else if (/^\[Google Ads Lead Form/i.test(line) || /^\[Captured via /i.test(line)) {
      hints.push(line.replace(/^\[|\]$/g, ''));
    }
  }

  return hints.length > 0 ? hints.join(' • ') : null;
}

/**
 * Extracts readable prospect/staff notes without leading technical webhook boilerplate lines.
 */
export function getVisibleInquiryNotes(notes?: string | null): string | null {
  if (!notes) return null;
  const lines = notes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(
      (l) =>
        Boolean(l) &&
        l !== '[Meta Instant Form Lead Ingestion]' &&
        l !== '[Custom Form Responses]' &&
        !/^Form ID:\s*.*\|\s*Leadgen ID:/i.test(l) &&
        !/^\[Captured via /i.test(l) &&
        !/^\[Google Ads Lead Form/i.test(l) &&
        !/^Campaign:\s*/i.test(l) &&
        !/^Ad:\s*/i.test(l)
    );

  if (lines.length === 0) return null;
  return lines.join(' ');
}
