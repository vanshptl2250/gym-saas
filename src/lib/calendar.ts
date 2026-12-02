import { isValidIsoDate } from './date.ts';

export const CALENDAR_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const MONTH_TITLE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

export interface CalendarDayCell {
  dateIso: string;
  dayNumber: number;
  isToday: boolean;
  isFuture: boolean;
}

/**
 * Extracts `YYYY-MM` from an ISO date (`YYYY-MM-DD`).
 */
export function getIstMonthKey(isoDate: string): string {
  if (/^\d{4}-\d{2}/.test(isoDate)) {
    return isoDate.slice(0, 7);
  }
  return '2026-01';
}

/**
 * Shifts a `YYYY-MM` month key forward or backward by `deltaMonths`.
 */
export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
    return monthKey;
  }
  const shifted = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatCalendarMonthTitle(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
    return monthKey;
  }
  return MONTH_TITLE_FORMATTER.format(new Date(Date.UTC(y, m - 1, 15)));
}

/**
 * Builds Sun-Sat padded calendar grid cells for `YYYY-MM`.
 * Leading offset days before the 1st of the month are returned as `null`.
 */
export function buildCalendarMonthCells(
  monthKey: string,
  todayIst: string,
): Array<CalendarDayCell | null> {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return [];
  }

  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const validToday = isValidIsoDate(todayIst) ? todayIst : '';

  const cells: Array<CalendarDayCell | null> = [];
  for (let pad = 0; pad < firstWeekday; pad++) {
    cells.push(null);
  }

  const monthPrefix = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  for (let day = 1; day <= daysInMonth; day++) {
    const dateIso = `${monthPrefix}-${String(day).padStart(2, '0')}`;
    cells.push({
      dateIso,
      dayNumber: day,
      isToday: validToday !== '' && dateIso === validToday,
      isFuture: validToday !== '' && dateIso > validToday,
    });
  }

  return cells;
}
