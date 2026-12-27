import { Bucket, DashboardConfig, Dimension, Granularity, Measure, Row } from './dashboard.model';
import {
  addDays,
  addMonths,
  daysBetween,
  nextPeriod,
  periodStart,
  weekday,
} from './dashboard.dates';

export const COUNT_ID = 'count';
export const OTHER = 'Other';

/** Stands in when a dashboard has nothing to group by */
export const UNGROUPED: Dimension<any> = {
  id: 'ungrouped',
  label: 'Total',
  emptyLabel: 'All',
  colors: { All: '--accent' },
  value: () => '',
};

export interface DateRange {
  from: string;
  to: string;
}

export type RangePreset = '30d' | '90d' | '12m' | 'thisYear' | 'lastYear' | 'all' | 'custom';

export type Selection = Partial<Record<string, string[]>>;

export interface Group {
  name: string;
  rows: Row[];
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: number[]) => sum(values) / values.length;
const totalOf = (rows: Row[], measure: string) => sum(rows.map((row) => row.values[measure]));

/** The configured measures at least one record has, followed by the record count. */
export function availableMeasures<T>(config: DashboardConfig<T>, records: T[]): Measure<T>[] {
  const count: Measure<T> = {
    id: COUNT_ID,
    label: `Number of ${config.noun.many}`,
    decimals: 0,
    value: () => 1,
  };
  const used = config.measures.filter((m) => records.some((record) => m.value(record) !== null));
  return [...used, count];
}

export function toRows<T>(config: DashboardConfig<T>, records: T[]): Row<T>[] {
  return records
    .map((raw) => ({
      raw,
      date: config.date(raw),
      title: config.title(raw),
      values: {
        ...Object.fromEntries(config.measures.map((m) => [m.id, m.value(raw) ?? 0])),
        [COUNT_ID]: 1,
      },
      tags: Object.fromEntries(
        config.dimensions.map((d) => [d.id, [d.value(raw)].flat().filter((tag) => tag !== '')]),
      ),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function formatMeasure(measure: Measure<any>, value: number): string {
  if (measure.format) return measure.format(value);
  const text = value.toLocaleString(undefined, { maximumFractionDigits: measure.decimals ?? 1 });
  return measure.unit ? `${text} ${measure.unit}` : text;
}

/** Averages of whole numbers still need a decimal, e.g. 4.3 sessions a week */
export function formatAverage(measure: Measure<any>, value: number): string {
  return formatMeasure({ ...measure, decimals: Math.max(1, measure.decimals ?? 1) }, value);
}

// ---------- filtering ----------

/** Values within one dimension widen the result, separate dimensions narrow it. */
export function filterRows(rows: Row[], selection: Selection): Row[] {
  const active = Object.entries(selection).filter(([, values]) => values?.length);
  return rows.filter((row) =>
    active.every(([id, values]) => values!.some((value) => row.tags[id].includes(value))),
  );
}

export function rowsBetween(rows: Row[], { from, to }: DateRange): Row[] {
  return rows.filter((row) => row.date >= from && row.date <= to);
}

/** Every value of a dimension with its record count, most used first */
export function dimensionOptions(rows: Row[], id: string): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const tag of rows.flatMap((row) => row.tags[id])) {
    counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function presetRange(
  preset: Exclude<RangePreset, 'custom'>,
  today: string,
  first: string,
): DateRange {
  const year = Number(today.slice(0, 4));
  switch (preset) {
    case '30d':
      return { from: addDays(today, -29), to: today };
    case '90d':
      return { from: addDays(today, -89), to: today };
    case '12m':
      return { from: addDays(addMonths(today, -12), 1), to: today };
    case 'thisYear':
      return { from: `${year}-01-01`, to: today };
    case 'lastYear':
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
    case 'all':
      return { from: first < today ? first : today, to: today };
  }
}

/** Range the current one is compared to: the same dates a year ago, or the days just before it */
export function previousRange(range: DateRange, preset: RangePreset): DateRange {
  if (preset === 'thisYear' || preset === 'lastYear' || preset === '12m') {
    return { from: addMonths(range.from, -12), to: addMonths(range.to, -12) };
  }
  const days = daysBetween(range.from, range.to);
  return { from: addDays(range.from, -days), to: addDays(range.from, -1) };
}

// ---------- periods ----------

/**
 * Splits the range into calendar weeks, months or years, including empty ones.
 *
 * A period is only `complete` when the range covers all of it. With `openStart` the range starts at
 * the first record ever, so a first period missing just a few days still counts as complete.
 */
export function toBuckets(
  rows: Row[],
  measure: string,
  granularity: Granularity,
  range: DateRange,
  today: string,
  openStart = false,
): Bucket[] {
  const buckets: Bucket[] = [];
  const byStart = new Map<string, Bucket>();
  const last = range.to < today ? range.to : today;

  for (let start = periodStart(range.from, granularity); start <= last;) {
    const next = nextPeriod(start, granularity);
    const end = addDays(next, -1);
    const missing = range.from > start ? daysBetween(start, range.from) - 1 : 0;
    const allowed = openStart ? daysBetween(start, end) * 0.1 : 0;
    // Today can still gain records, so its period is not over yet
    const complete = missing <= allowed && end <= range.to && end < today;
    const bucket = { start, end, total: 0, count: 0, complete };
    buckets.push(bucket);
    byStart.set(start, bucket);
    start = next;
  }

  for (const row of rows) {
    if (row.date < range.from || row.date > last) continue;
    const bucket = byStart.get(periodStart(row.date, granularity))!;
    bucket.total += row.values[measure];
    bucket.count += 1;
  }
  return buckets;
}

export interface PeriodAverage {
  value: number;
  /** Number of complete periods averaged, 0 when the value is projected */
  periods: number;
}

/**
 * Average total of the complete periods. Without any, the daily rate over the range is projected
 * onto a full period instead, since averaging unfinished periods would come out too low.
 */
export function averageOf(buckets: Bucket[], range: DateRange): PeriodAverage | null {
  if (buckets.length === 0) return null;
  const complete = buckets.filter((bucket) => bucket.complete);
  if (complete.length > 0) {
    return { value: mean(complete.map((bucket) => bucket.total)), periods: complete.length };
  }
  const { start, end } = buckets[buckets.length - 1];
  const perDay = sum(buckets.map((bucket) => bucket.total)) / daysBetween(range.from, range.to);
  return { value: perDay * daysBetween(start, end), periods: 0 };
}

/** Relative change in percent, or null when there is nothing to compare with */
export function percentChange(current: number, previous: number): number | null {
  return previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100;
}

/** Change of the latest `size` complete periods against the `size` before them */
export function trendOf(buckets: Bucket[], size: number): number | null {
  const totals = buckets.filter((bucket) => bucket.complete).map((bucket) => bucket.total);
  if (totals.length < size * 2) return null;
  return percentChange(sum(totals.slice(-size)), sum(totals.slice(-size * 2, -size)));
}

/** Average of each value and the ones before it; null until the window is filled */
export function movingAverage(values: number[], size: number): (number | null)[] {
  return values.map((_, i) => (i + 1 < size ? null : mean(values.slice(i + 1 - size, i + 1))));
}

// ---------- breakdowns ----------

/** Groups rows by dimension value, largest first, merging everything past `max` into "Other" */
export function groupRows(
  rows: Row[],
  dimension: Dimension<any>,
  measure: string,
  max = 7,
): Group[] {
  const byName = new Map<string, Row[]>();
  for (const row of rows) {
    const name = row.tags[dimension.id]?.[0] ?? dimension.emptyLabel ?? 'None';
    const group = byName.get(name);
    if (group) group.push(row);
    else byName.set(name, [row]);
  }
  const groups = [...byName]
    .map(([name, grouped]) => ({ name, rows: grouped }))
    .sort((a, b) => totalOf(b.rows, measure) - totalOf(a.rows, measure));

  if (groups.length <= max) return groups;
  const rest = groups.slice(max - 1).flatMap((group) => group.rows);
  return [...groups.slice(0, max - 1), { name: OTHER, rows: rest }];
}

/** Average total per weekday, Monday first, counting days without records as zero */
export function weekdayAverages(rows: Row[], measure: string, range: DateRange): number[] {
  const totals = Array<number>(7).fill(0);
  const days = Array<number>(7).fill(0);
  for (let day = range.from; day <= range.to; day = addDays(day, 1)) days[weekday(day)] += 1;
  for (const row of rows) totals[weekday(row.date)] += row.values[measure];
  return totals.map((total, i) => (days[i] === 0 ? 0 : total / days[i]));
}

export function dailyTotals(rows: Row[], measure: string): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.date, (totals.get(row.date) ?? 0) + row.values[measure]);
  }
  return totals;
}

/** Running total through each year as [day in the leap year 2000, total], so years line up */
export function cumulativeByYear(
  rows: Row[],
  measure: string,
  today: string,
): { year: string; points: [string, number][] }[] {
  const years = new Map<string, [string, number][]>();
  for (const [date, total] of dailyTotals(rows, measure)) {
    if (date > today) continue;
    const year = date.slice(0, 4);
    const points = years.get(year) ?? [['2000-01-01', 0]];
    points.push([`2000${date.slice(4)}`, points[points.length - 1][1] + total]);
    years.set(year, points);
  }
  for (const [year, points] of years) {
    const end = today.startsWith(year) ? `2000${today.slice(4)}` : '2000-12-31';
    points.push([end, points[points.length - 1][1]]);
  }
  return [...years].map(([year, points]) => ({ year, points }));
}

/** Longest and current run of weeks with records. An empty current week does not end a run yet. */
export function weekStreaks(weeks: Bucket[]): { longest: number; current: number } {
  let longest = 0;
  let run = 0;
  weeks.forEach((week, i) => {
    const pending = i === weeks.length - 1 && !week.complete;
    if (week.count > 0) run += 1;
    else if (!pending) run = 0;
    longest = Math.max(longest, run);
  });
  return { longest, current: run };
}

export function largest<T>(items: T[], value: (item: T) => number): T | null {
  return items.reduce<T | null>(
    (best, item) => (best === null || value(item) > value(best) ? item : best),
    null,
  );
}
