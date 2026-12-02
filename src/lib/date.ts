/**
 * Deterministic India-timezone (Asia/Kolkata) calendar date and duration helpers.
 */

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const INDIA_READABLE_DATE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const INDIA_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const INDIA_TIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const INDIA_WEEKDAY_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
});

const INDIA_DAY_MONTH_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
});

const INDIA_HOUR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  hour12: false,
});

export function getTodayIstIso(now: Date = new Date()): string {
  return IST_DATE_FORMATTER.format(now);
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  if (!isValidIsoDate(isoDate)) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  if (!Number.isInteger(days)) {
    throw new Error(`Days must be an integer: ${days}`);
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function diffIsoDatesInDays(fromIso: string, toIso: string): number {
  if (!isValidIsoDate(fromIso) || !isValidIsoDate(toIso)) {
    throw new Error(`Invalid ISO date range: ${fromIso} -> ${toIso}`);
  }
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Inclusive plan expiry rule:
 * A plan of `durationDays` starting on `startDate` covers `durationDays` calendar days
 * ending on `startDate + (durationDays - 1)`.
 * Example: 30 days starting 2026-12-01 ends 2026-12-30 inclusive.
 */
export function calculateMembershipEndDate(startDateIso: string, durationDays: number): string {
  if (!Number.isInteger(durationDays) || durationDays < 1) {
    throw new Error('Plan duration must be at least 1 day.');
  }
  return addDaysToIsoDate(startDateIso, durationDays - 1);
}

/**
 * Suggested start date when renewing a member's latest membership:
 * - If existing membership is active or upcoming (end_date >= today), start the day after existing end_date
 *   so days are preserved without overlap or gaps.
 * - Otherwise start today (IST).
 */
export function suggestRenewalStartDate(latestEndDateIso: string | null, todayIst: string): string {
  if (!latestEndDateIso) {
    return todayIst;
  }
  if (latestEndDateIso >= todayIst) {
    return addDaysToIsoDate(latestEndDateIso, 1);
  }
  return todayIst;
}

export function formatIndiaDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) {
    return isoDate;
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  return INDIA_READABLE_DATE_FORMATTER.format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
}

export function formatIndiaDateTime(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
  return INDIA_DATETIME_FORMATTER.format(parsed);
}

export function formatIndiaTime(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
  return INDIA_TIME_FORMATTER.format(parsed);
}

export function toIstDateFromTimestamp(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return getTodayIstIso();
  }
  return IST_DATE_FORMATTER.format(parsed);
}

export function formatIndiaWeekday(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return INDIA_WEEKDAY_FORMATTER.format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
}

export function formatIndiaShortDay(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return INDIA_DAY_MONTH_FORMATTER.format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
}

export function getIstGreeting(now: Date = new Date()): string {
  const hour = Number.parseInt(INDIA_HOUR_FORMATTER.format(now), 10);
  if (Number.isFinite(hour)) {
    if (hour >= 4 && hour < 12) return 'Good Morning!';
    if (hour >= 12 && hour < 17) return 'Good Afternoon!';
  }
  return 'Good Evening!';
}

/**
 * Builds an ISO-8601 UTC timestamp whose IST (Asia/Kolkata) calendar date equals `dateIso`.
 * Uses live current time for today, or 09:00 AM IST for backdated check-ins.
 */
export function buildIstCheckinTimestamp(
  dateIso: string,
  todayIst: string = getTodayIstIso(),
  now: Date = new Date(),
): string {
  if (!isValidIsoDate(dateIso)) {
    throw new Error(`Invalid check-in date: ${dateIso}`);
  }
  if (dateIso === todayIst) {
    return now.toISOString();
  }
  return new Date(`${dateIso}T09:00:00+05:30`).toISOString();
}

export function validateAttendanceDate(
  dateIso?: string,
  todayIst: string = getTodayIstIso(),
): { ok: true; dateIso: string } | { ok: false; error: string } {
  const targetDate = dateIso?.trim() || todayIst;
  if (!isValidIsoDate(targetDate)) {
    return { ok: false, error: 'Select a valid attendance date.' };
  }
  if (targetDate > todayIst) {
    return { ok: false, error: 'Attendance cannot be marked for a future date.' };
  }
  return { ok: true, dateIso: targetDate };
}
