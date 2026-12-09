import type { Lang } from '../i18n/translations';

/** Business timezone for Mabrouk (Morocco). */
export const BUSINESS_TZ = 'Africa/Casablanca';

const HAS_CLOCK_TIME = /T\d{2}:\d{2}/;

/** True when value looks like a full datetime (not date-only YYYY-MM-DD). */
export function hasClockTime(value: string): boolean {
  return HAS_CLOCK_TIME.test(value);
}

/**
 * Pick the best Airtable timestamp from candidates.
 * Prefer full ISO datetimes over date-only fields (e.g. createdTime
 * formatted as date → "2026-12-09" parses as UTC midnight → 01:00 in Morocco).
 */
export function pickAirtableTimestamp(
  ...candidates: Array<string | null | undefined>
): string {
  const values = candidates.map((c) => (c == null ? '' : String(c).trim())).filter(Boolean);
  const withTime = values.find(hasClockTime);
  if (withTime) return withTime;
  return values[0] || '';
}

function localeFor(lang: Lang): string {
  return lang === 'fr' ? 'fr-FR' : 'en-GB';
}

export function formatDate(iso: string, lang: Lang = 'en') {
  try {
    return new Date(iso).toLocaleString(localeFor(lang), {
      timeZone: BUSINESS_TZ,
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/** Full date + time for order batch headers, e.g. "9 December 2026, 14:30" */
export function formatOrderDateTime(iso: string, lang: Lang = 'en') {
  try {
    return new Date(iso).toLocaleString(localeFor(lang), {
      timeZone: BUSINESS_TZ,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
