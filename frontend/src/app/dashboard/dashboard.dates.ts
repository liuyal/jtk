import { Granularity } from './dashboard.model';

// Dates are YYYY-MM-DD strings, which compare correctly as text. Arithmetic runs in UTC so that
// daylight saving changes never shift a day.

const DAY_MS = 86_400_000;

const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
const format = (date: Date) => date.toISOString().slice(0, 10);

/** Today in the user's own time zone */
export function todayIso(now = new Date()): string {
  return format(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

export function addDays(iso: string, days: number): string {
  return format(new Date(parse(iso).getTime() + days * DAY_MS));
}

/** Same day of the month `months` away, clamped to the length of that month */
export function addMonths(iso: string, months: number): string {
  const date = parse(iso);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
  date.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  return format(date);
}

/** Number of days in the inclusive range */
export function daysBetween(from: string, to: string): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / DAY_MS) + 1;
}

/** 0 = Monday … 6 = Sunday */
export function weekday(iso: string): number {
  return (parse(iso).getUTCDay() + 6) % 7;
}

export function periodStart(iso: string, granularity: Granularity): string {
  switch (granularity) {
    case 'week':
      return addDays(iso, -weekday(iso));
    case 'month':
      return `${iso.slice(0, 7)}-01`;
    case 'year':
      return `${iso.slice(0, 4)}-01-01`;
  }
}

export function nextPeriod(start: string, granularity: Granularity): string {
  switch (granularity) {
    case 'week':
      return addDays(start, 7);
    case 'month':
      return addMonths(start, 1);
    case 'year':
      return addMonths(start, 12);
  }
}

export function formatDate(iso: string, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(undefined, {
    ...(options ?? { day: 'numeric', month: 'short', year: 'numeric' }),
    timeZone: 'UTC',
  }).format(parse(iso));
}

/** "Oct 19 - 25", or "Sep 28 - Oct 04" across two months */
export function formatSpan(from: string, to: string): string {
  const month = (iso: string) => formatDate(iso, { month: 'short' });
  const end = from.slice(0, 7) === to.slice(0, 7) ? '' : `${month(to)} `;
  return `${month(from)} ${from.slice(8)} - ${end}${to.slice(8)}`;
}

export function formatPeriod(start: string, granularity: Granularity): string {
  switch (granularity) {
    case 'week':
      return `Week of ${formatDate(start)}`;
    case 'month':
      return formatDate(start, { month: 'short', year: 'numeric' });
    case 'year':
      return start.slice(0, 4);
  }
}
