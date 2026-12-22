import { z } from 'zod';

const TIME_PATTERN = /^(?:[01]?\d|2[0-3]):[0-5]\d(?:\s?(?:AM|PM))?$/i;

/**
 * Validates and returns a strict HTTPS URL (rejecting http:, javascript:, data:, etc.),
 * or null if empty/invalid.
 */
export function sanitizeHttpsUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Normalizes `HH:mm` or `hh:mm AM/PM` into 24-hour `HH:mm` string for consistent sorting & `<input type="time">`.
 */
export function normalizeTo24HourTime(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hh = parseInt(ampmMatch[1], 10);
    const mm = parseInt(ampmMatch[2], 10);
    const period = ampmMatch[3].toUpperCase();
    if (hh < 1 || hh > 12 || mm > 59) return trimmed;
    if (period === 'PM' && hh < 12) hh += 12;
    if (period === 'AM' && hh === 12) hh = 0;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  const h24Match = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (h24Match) {
    const hh = parseInt(h24Match[1], 10);
    const mm = parseInt(h24Match[2], 10);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }

  return trimmed;
}

/**
 * Formats stored `HH:mm` or `hh:mm AM/PM` consistently as `09:30 AM` / `06:00 PM`.
 */
export function formatTimeDisplay(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const normalized = normalizeTo24HourTime(trimmed);
  const match = normalized.match(/^(\d{2}):(\d{2})$/);
  if (!match) return trimmed;

  const hh24 = parseInt(match[1], 10);
  const mm = match[2];
  if (Number.isNaN(hh24)) return trimmed;

  const period = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  return `${String(hh12).padStart(2, '0')}:${mm} ${period}`;
}

export function hasExplicitMapPin(googleMapsUrl?: string | null): boolean {
  return Boolean(sanitizeHttpsUrl(googleMapsUrl));
}

export function buildGoogleMapsUrl({
  googleMapsUrl,
  venue,
  address,
}: {
  googleMapsUrl?: string | null;
  venue?: string | null;
  address?: string | null;
}): string | null {
  const safePin = sanitizeHttpsUrl(googleMapsUrl);
  if (safePin) return safePin;

  const query = [venue?.trim(), address?.trim()].filter(Boolean).join(', ');
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

const optionalTrimmedString = (max: number, label: string) =>
  z
    .string()
    .max(max, `${label} cannot exceed ${max} characters`)
    .optional()
    .nullable()
    .transform((val) => {
      if (val === null || val === undefined) return null;
      const t = val.trim();
      return t.length > 0 ? t : null;
    });

export const updateSubEventVenueScheduleSchema = z.object({
  subEventId: z.string().uuid('Invalid Sub-Event ID'),
  callTime: z
    .string()
    .trim()
    .min(1, 'Call Time is required')
    .max(20, 'Invalid Call Time')
    .refine((v) => TIME_PATTERN.test(v), 'Call Time must be HH:MM (e.g. 09:30)')
    .transform((v) => normalizeTo24HourTime(v)),
  packUpTime: z
    .string()
    .trim()
    .min(1, 'Pack-up Time is required')
    .max(20, 'Invalid Pack-up Time')
    .refine((v) => TIME_PATTERN.test(v), 'Pack-up Time must be HH:MM (e.g. 18:00)')
    .transform((v) => normalizeTo24HourTime(v)),
  eventStartTime: z
    .string()
    .max(20, 'Invalid Event / Muhurat Time')
    .optional()
    .nullable()
    .transform((val) => {
      if (!val) return null;
      const t = val.trim();
      return t.length > 0 ? normalizeTo24HourTime(t) : null;
    })
    .refine((val) => val === null || TIME_PATTERN.test(val), 'Event / Muhurat Time must be HH:MM'),
  venue: optionalTrimmedString(200, 'Venue Name'),
  address: optionalTrimmedString(500, 'Venue Address'),
  googleMapsUrl: z
    .string()
    .max(1000, 'Google Maps link is too long')
    .optional()
    .nullable()
    .transform((val) => {
      if (!val) return null;
      const t = val.trim();
      return t.length > 0 ? t : null;
    })
    .refine(
      (val) => val === null || sanitizeHttpsUrl(val) !== null,
      'Google Maps Link must be a valid https:// URL'
    ),
  crewReportingNote: optionalTrimmedString(1000, 'Crew Reporting Note'),
});

export type UpdateSubEventVenueScheduleInput = z.infer<typeof updateSubEventVenueScheduleSchema>;

const normStr = (val?: string | null): string => (val ?? '').trim();

/**
 * Compares existing SubEvent schedule/venue fields against normalized incoming values.
 * Returns true ONLY if at least one of the 7 shoot-critical fields actually changed.
 */
export function hasSubEventScheduleOrLocationChanged(
  existing: {
    startTime?: string | null;
    endTime?: string | null;
    eventStartTime?: string | null;
    locationVenue?: string | null;
    venueAddress?: string | null;
    googleMapsUrl?: string | null;
    crewReportingNote?: string | null;
  },
  incoming: {
    callTime: string;
    packUpTime: string;
    eventStartTime?: string | null;
    venue?: string | null;
    address?: string | null;
    googleMapsUrl?: string | null;
    crewReportingNote?: string | null;
  }
): boolean {
  if (normalizeTo24HourTime(existing.startTime) !== normalizeTo24HourTime(incoming.callTime)) {
    return true;
  }
  if (normalizeTo24HourTime(existing.endTime) !== normalizeTo24HourTime(incoming.packUpTime)) {
    return true;
  }
  if (normalizeTo24HourTime(existing.eventStartTime) !== normalizeTo24HourTime(incoming.eventStartTime)) {
    return true;
  }
  if (normStr(existing.locationVenue) !== normStr(incoming.venue)) {
    return true;
  }
  if (normStr(existing.venueAddress) !== normStr(incoming.address)) {
    return true;
  }
  if (normStr(existing.googleMapsUrl) !== normStr(incoming.googleMapsUrl)) {
    return true;
  }
  if (normStr(existing.crewReportingNote) !== normStr(incoming.crewReportingNote)) {
    return true;
  }
  return false;
}

/**
 * Accurate Call Sheet staleness detector:
 * True ONLY when a CallSheet exists AND SubEvent.scheduleUpdatedAt was stamped AFTER the latest CallSheet dispatch/update.
 */
export function hasCallSheetDetailsChanged(
  subEvent: { scheduleUpdatedAt?: Date | string | null } | null | undefined,
  callSheet: { updatedAt?: Date | string | null; createdAt?: Date | string | null } | null | undefined
): boolean {
  if (!subEvent?.scheduleUpdatedAt || !callSheet) return false;
  const scheduleMs = new Date(subEvent.scheduleUpdatedAt).getTime();
  const csRef = callSheet.updatedAt || callSheet.createdAt;
  const csMs = csRef ? new Date(csRef).getTime() : 0;
  return Number.isFinite(scheduleMs) && Number.isFinite(csMs) && scheduleMs > 0 && csMs > 0 && scheduleMs > csMs;
}

export interface CrewCallSheetTextParams {
  studioName: string;
  bookingTitle: string;
  bookingNumber: string;
  clientName: string;
  clientPhone?: string | null;
  functionName: string;
  shootDateFormatted: string;
  callTime?: string | null;
  packUpTime?: string | null;
  eventStartTime?: string | null;
  venue?: string | null;
  venueAddress?: string | null;
  googleMapsUrl?: string | null;
  crewReportingNote?: string | null;
  assignmentNote?: string | null;
  roleLabel?: string | null;
  recipientName?: string | null;
  crewRosterLines?: string;
  tailoredGearSection?: string;
  specialNotes?: string | null;
  dressCode?: string | null;
  leadDirectorName?: string | null;
  magicLinkUrl?: string | null;
}

export function buildCrewCallSheetText(params: CrewCallSheetTextParams): string {
  const callFormatted = formatTimeDisplay(params.callTime) || '09:00 AM';
  const packUpFormatted = formatTimeDisplay(params.packUpTime) || '06:00 PM';
  const muhuratFormatted = formatTimeDisplay(params.eventStartTime);
  const fullVenue = [params.venue?.trim(), params.venueAddress?.trim()].filter(Boolean).join(' — ');
  const mapsUrl = buildGoogleMapsUrl({
    googleMapsUrl: params.googleMapsUrl,
    venue: params.venue,
    address: params.venueAddress,
  });

  const combinedNotes: string[] = [];
  if (params.crewReportingNote?.trim()) {
    combinedNotes.push(`Reporting Instruction: ${params.crewReportingNote.trim()}`);
  }
  if (params.assignmentNote?.trim()) {
    combinedNotes.push(`Your Note: ${params.assignmentNote.trim()}`);
  }
  if (params.specialNotes?.trim()) {
    combinedNotes.push(params.specialNotes.trim());
  }

  const lines: string[] = [
    `🎬 *${params.studioName.toUpperCase()} — SHOOT CALL SHEET*`,
    `━━━━━━━━━━━━━━━━━━━━━━━━`,
    `📌 *Function:* ${params.functionName}`,
    `🗂️ *Project:* ${params.bookingTitle} (#${params.bookingNumber})`,
    `👤 *Client:* ${params.clientName}${params.clientPhone ? ` (${params.clientPhone})` : ''}`,
    `📅 *Date:* ${params.shootDateFormatted}`,
    `⏰ *Call Time:* *${callFormatted}*  |  *Pack-up:* *${packUpFormatted}*`,
  ];

  if (muhuratFormatted) {
    lines.push(`🪔 *Event / Muhurat Time:* ${muhuratFormatted}`);
  }

  lines.push(`📍 *Venue:* ${fullVenue || 'To be confirmed'}`);
  lines.push(`🗺️ *Google Maps:* ${mapsUrl || 'Shared upon arrival'}`);

  if (params.roleLabel) {
    lines.push(
      `🎯 *Your Role:* ${params.roleLabel}${params.recipientName ? ` (${params.recipientName})` : ''}`
    );
  }
  lines.push(`👔 *Dress Code:* ${params.dressCode || 'All Black Professional'}`);
  lines.push(`🎬 *Lead Director:* ${params.leadDirectorName || 'Studio Production Desk'}`);

  if (params.crewRosterLines) {
    lines.push('', `👥 *CREW ROSTER:*`, params.crewRosterLines);
  }

  if (params.tailoredGearSection) {
    lines.push('', params.tailoredGearSection.trim());
  }

  if (combinedNotes.length > 0) {
    lines.push('', `⚠️ *Crew Reporting Notes:*`, combinedNotes.map((n) => `  • ${n}`).join('\n'));
  } else {
    lines.push(
      '',
      `⚠️ *Crew Reporting Notes:* Arrive 15–30 mins prior to Call Time. Ensure dual card backups.`
    );
  }

  if (params.magicLinkUrl) {
    lines.push('', `🪪 *Digital Crew Pass (Check-in & Card Log):* ${params.magicLinkUrl}`);
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━`, `_Generated via FRAMIQ Shoot Logistics_`);
  return lines.join('\n');
}
