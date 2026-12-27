import {
  averageOf,
  cumulativeByYear,
  filterRows,
  groupRows,
  movingAverage,
  presetRange,
  previousRange,
  toBuckets,
  trendOf,
  weekStreaks,
  weekdayAverages,
} from './dashboard.data';
import { groupColors } from './dashboard.charts';
import { addMonths, periodStart } from './dashboard.dates';
import { Bucket, Row } from './dashboard.model';

const row = (date: string, km: number, tags: Record<string, string[]> = {}): Row => ({
  raw: {},
  date,
  title: '',
  values: { km },
  tags,
});

const bucket = (total: number, complete = true): Bucket => ({
  start: '',
  end: '',
  total,
  count: total > 0 ? 1 : 0,
  complete,
});

describe('dates', () => {
  it('starts weeks on Monday, across a year boundary', () => {
    expect(periodStart('2026-01-01', 'week')).toBe('2025-12-29');
    expect(periodStart('2026-01-04', 'week')).toBe('2025-12-29');
    expect(periodStart('2026-01-05', 'week')).toBe('2026-01-05');
  });

  it('clamps to the end of shorter months', () => {
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28');
  });
});

describe('period averages', () => {
  const range = { from: '2026-01-01', to: '2026-03-10' };

  it('counts empty months and leaves out the unfinished one', () => {
    const rows = [row('2026-01-10', 30), row('2026-03-05', 99)];
    const months = toBuckets(rows, 'km', 'month', range, '2026-03-10');

    expect(months.map((m) => [m.total, m.complete])).toEqual([
      [30, true],
      [0, true],
      [99, false],
    ]);
    expect(averageOf(months, range)).toEqual({ value: 15, periods: 2 });
  });

  it('treats a period ending today as unfinished', () => {
    const january = { from: '2026-01-01', to: '2026-01-31' };
    expect(toBuckets([], 'km', 'month', january, '2026-01-31')[0].complete).toBe(false);
    expect(toBuckets([], 'km', 'month', january, '2026-02-01')[0].complete).toBe(true);
  });

  it('projects the daily rate when no period is complete', () => {
    const rows = [row('2026-01-01', 69)];
    const years = toBuckets(rows, 'km', 'year', range, '2026-03-10');
    // 69 km in 69 days is 1 km a day
    expect(averageOf(years, range)).toEqual({ value: 365, periods: 0 });
  });

  it('ignores records dated in the future', () => {
    const open = { from: '2026-01-01', to: '2026-12-31' };
    const months = toBuckets([row('2026-05-01', 42)], 'km', 'month', open, '2026-02-10');
    expect(months.map((m) => m.total)).toEqual([0, 0]);
  });

  it('accepts a nearly complete first period only when records start there', () => {
    const late = { from: '2026-01-03', to: '2026-02-28' };
    const first = (openStart: boolean) =>
      toBuckets([], 'km', 'month', late, '2026-03-10', openStart)[0].complete;
    expect(first(true)).toBe(true);
    expect(first(false)).toBe(false);
  });
});

describe('trends', () => {
  it('compares the latest complete periods with the ones before', () => {
    const buckets = [bucket(10), bucket(10), bucket(15), bucket(15), bucket(1, false)];
    expect(trendOf(buckets, 2)).toBe(50);
    expect(trendOf(buckets, 3)).toBeNull();
    expect(trendOf([bucket(0), bucket(5)], 1)).toBeNull();
  });

  it('leaves the moving average empty until its window is filled', () => {
    expect(movingAverage([2, 4, 6], 2)).toEqual([null, 3, 5]);
  });

  it('compares year based presets with the year before', () => {
    const thisYear = presetRange('thisYear', '2026-12-26', '2020-01-01');
    expect(previousRange(thisYear, 'thisYear')).toEqual({ from: '2025-01-01', to: '2025-12-26' });
    const month = presetRange('30d', '2026-12-30', '2020-01-01');
    expect(previousRange(month, '30d')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });
});

describe('filters and breakdowns', () => {
  const rows = [
    row('2026-01-05', 5, { type: ['RUN'], label: ['A', 'B'] }),
    row('2026-01-06', 20, { type: ['BIKE'], label: [] }),
    row('2026-01-12', 10, { type: ['RUN'], label: ['B'] }),
  ];

  it('widens within a dimension and narrows across dimensions', () => {
    expect(filterRows(rows, { type: ['RUN', 'BIKE'] })).toHaveLength(3);
    expect(filterRows(rows, { type: ['RUN'], label: ['A'] })).toEqual([rows[0]]);
    expect(filterRows(rows, { type: [] })).toHaveLength(3);
  });

  it('merges the smallest groups into Other without losing records', () => {
    const many = ['a', 'b', 'c', 'd'].map((name, i) => row('2026-01-01', 10 - i, { type: [name] }));
    const groups = groupRows(many, { id: 'type', label: '', value: () => '' }, 'km', 3);
    expect(groups.map((g) => [g.name, g.rows.length])).toEqual([
      ['a', 1],
      ['b', 1],
      ['Other', 2],
    ]);
  });

  it('never gives two shown groups the same colour', () => {
    const dimension = { id: '', label: '', value: () => '', colors: { b: '--accent' } };
    const colors = groupColors(dimension, ['a', 'b', 'c', 'd', 'e', 'f', 'Other']);
    expect(colors[1]).toBe('--accent');
    expect(new Set(colors).size).toBe(7);
  });

  it('averages weekdays over every such day in the range', () => {
    const averages = weekdayAverages(rows, 'km', { from: '2026-01-05', to: '2026-01-18' });
    expect(averages).toEqual([7.5, 10, 0, 0, 0, 0, 0]);
  });

  it('extends the running total of the current year to today only', () => {
    const years = cumulativeByYear(
      [row('2025-06-01', 5), row('2026-01-05', 7)],
      'km',
      '2026-02-01',
    );
    expect(years.map(({ points }) => points.at(-1))).toEqual([
      ['2000-12-31', 5],
      ['2000-02-01', 7],
    ]);
  });

  it('keeps a streak alive while the current week is still empty', () => {
    expect(weekStreaks([bucket(1), bucket(1), bucket(0, false)])).toEqual({
      longest: 2,
      current: 2,
    });
    expect(weekStreaks([bucket(1), bucket(1), bucket(0)])).toEqual({ longest: 2, current: 0 });
  });
});
