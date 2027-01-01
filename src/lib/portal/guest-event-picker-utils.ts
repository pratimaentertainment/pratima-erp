const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const BLOCKED_BOOKING_STATUSES = new Set([
  'CANCELLED',
  'CANCELED',
  'ARCHIVED',
  'REJECTED',
  'DELETED',
]);

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface IstDayBounds {
  istDateKey: string;
  startUtc: Date;
  endUtc: Date;
}

/**
 * Computes exact UTC start/end timestamps corresponding to 00:00:00.000..23:59:59.999
 * in Asia/Kolkata (IST, UTC+05:30). Safe across UTC 18:30-23:59 date rollover.
 */
export function getIstDayBoundsUtc(now: Date | number = new Date()): IstDayBounds {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const istShifted = new Date(nowMs + IST_OFFSET_MS);

  const year = istShifted.getUTCFullYear();
  const monthIdx = istShifted.getUTCMonth();
  const day = istShifted.getUTCDate();

  const istDateKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(
    2,
    '0'
  )}`;

  const startUtcMs = Date.UTC(year, monthIdx, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endUtcMs = Date.UTC(year, monthIdx, day, 23, 59, 59, 999) - IST_OFFSET_MS;

  return {
    istDateKey,
    startUtc: new Date(startUtcMs),
    endUtc: new Date(endUtcMs),
  };
}

export function formatIstShortDate(dateValue: Date | string | null | undefined): string {
  if (!dateValue) return '';
  const dt = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (!Number.isFinite(dt.getTime())) return '';
  const ist = new Date(dt.getTime() + IST_OFFSET_MS);
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const mon = SHORT_MONTHS[ist.getUTCMonth()];
  const yr = ist.getUTCFullYear();
  return `${day} ${mon} ${yr}`;
}

export interface EventDateFilterCandidate {
  id: string;
  startDate: Date | string;
  endDate?: Date | string | null;
  status?: string | null;
  deletedAt?: Date | string | null;
}

/**
 * Filters studio bookings down strictly to events scheduled for today's IST calendar date
 * (single-day overlap OR multi-day span covering today), excluding cancelled/deleted shoots.
 */
export function filterEventsForIstDay<T extends EventDateFilterCandidate>(
  events: readonly T[],
  now: Date | number = new Date()
): T[] {
  const { startUtc, endUtc } = getIstDayBoundsUtc(now);
  const dayStartMs = startUtc.getTime();
  const dayEndMs = endUtc.getTime();

  return (events || []).filter((evt) => {
    if (!evt || evt.deletedAt) return false;

    const statusNorm = String(evt.status || '')
      .trim()
      .toUpperCase();
    if (BLOCKED_BOOKING_STATUSES.has(statusNorm)) {
      return false;
    }

    const startMs = new Date(evt.startDate).getTime();
    if (!Number.isFinite(startMs)) return false;

    const rawEndMs = evt.endDate ? new Date(evt.endDate).getTime() : startMs;
    const endMs = Number.isFinite(rawEndMs) && rawEndMs >= startMs ? rawEndMs : startMs;

    return startMs <= dayEndMs && endMs >= dayStartMs;
  });
}

export interface SafeClientEventLabelInput {
  title?: string | null;
  customerFirstName?: string | null;
  customerLastName?: string | null;
  companyName?: string | null;
  startDate?: Date | string | null;
  includeDate?: boolean;
}

function cleanText(val: unknown): string {
  return String(val || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Formats a privacy-safe client/event display label for public QR scanning.
 * Never consumes or outputs phone numbers, email addresses, amounts, or notes.
 */
export function buildSafeClientEventLabel(input: SafeClientEventLabelInput): string {
  const rawTitle = cleanText(input.title);
  const company = cleanText(input.companyName);
  const first = cleanText(input.customerFirstName);
  const last = cleanText(input.customerLastName);
  const clientName = company || cleanText(`${first} ${last}`);

  let base = rawTitle;
  if (!base || base.toLowerCase() === 'studio production') {
    base = clientName || 'Studio Event';
  } else if (clientName && first && !base.toLowerCase().includes(first.toLowerCase())) {
    base = `${clientName} — ${base}`;
  }

  const trimmedBase = base.slice(0, 96);
  if (input.includeDate && input.startDate) {
    const formattedDate = formatIstShortDate(input.startDate);
    if (formattedDate) {
      return `${trimmedBase} (${formattedDate})`;
    }
  }

  return trimmedBase;
}

export function canSendPromotionalOfferToGuestLead(input: {
  marketingOptIn: boolean | null | undefined;
  marketingOptedOutAt: Date | string | null | undefined;
  whatsappNumber: string | null | undefined;
}): boolean {
  if (input.marketingOptIn !== true) return false;
  if (input.marketingOptedOutAt !== null && input.marketingOptedOutAt !== undefined) {
    return false;
  }

  const digits = String(input.whatsappNumber || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return false;
  }

  return true;
}

export function resolveActiveMatchTokenAction(input: {
  storedHash: string | null | undefined;
  encryptedToken: string | null | undefined;
  expiresAt: Date | string | null | undefined;
  now?: Date | number;
}): { mode: 'RESEND' | 'ROTATE' } {
  const hasHash = Boolean(String(input.storedHash || '').trim());
  const hasEncrypted = Boolean(String(input.encryptedToken || '').trim());
  if (!hasHash || !hasEncrypted || !input.expiresAt) {
    return { mode: 'ROTATE' };
  }

  const expMs =
    input.expiresAt instanceof Date
      ? input.expiresAt.getTime()
      : new Date(input.expiresAt).getTime();
  const nowMs =
    input.now instanceof Date
      ? input.now.getTime()
      : typeof input.now === 'number'
      ? input.now
      : Date.now();

  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return { mode: 'ROTATE' };
  }

  return { mode: 'RESEND' };
}
