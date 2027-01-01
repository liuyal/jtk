import type { EChartsCoreOption } from 'echarts/core';
import { DateRange, OTHER } from './dashboard.data';
import { formatDate } from './dashboard.dates';
import { Dimension } from './dashboard.model';

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

type Format = (value: number) => string;

const PALETTE = [
  '--accent',
  '--blue',
  '--warn',
  '--good',
  '--violet',
  '--teal',
  '--rose',
  '--info',
];

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Theme token per group. Only repeats when there are more groups than palette colours. */
export function groupColors(dimension: Dimension<any>, names: string[]): string[] {
  const fixed = names.map((name) => {
    if (dimension.colors?.[name]) return dimension.colors[name];
    if (name === OTHER) return '--text-faint';
    return name === dimension.emptyLabel ? '--btn-border-hover' : undefined;
  });
  const free = PALETTE.filter((token) => !fixed.includes(token));
  let next = 0;
  return fixed.map((token) => token ?? free[next++ % free.length]);
}

// Canvas cannot resolve CSS variables, so read the theme values up front
export function themeColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function baseOption(): EChartsCoreOption {
  return {
    backgroundColor: 'transparent',
    textStyle: { color: themeColor('--text-dim') },
  };
}

function legend() {
  return { type: 'scroll', top: 0, textStyle: { color: themeColor('--text-dim') } };
}

function tooltip() {
  return {
    confine: true,
    backgroundColor: themeColor('--bg-inset'),
    borderColor: themeColor('--line'),
    textStyle: { color: themeColor('--text') },
  };
}

function valueAxis() {
  return {
    type: 'value',
    axisLabel: { color: themeColor('--text-dim') },
    splitLine: { lineStyle: { color: themeColor('--line-soft') } },
  };
}

function axisStyle() {
  return {
    axisLabel: { color: themeColor('--text-dim') },
    axisLine: { lineStyle: { color: themeColor('--line') } },
    axisTick: { show: false },
  };
}

/** Stacked bars per period with a moving average on top. Unfinished periods are faded. */
export function trendOption(data: {
  labels: string[];
  /** Tooltip headings, where there is room for more than the axis labels */
  headings: string[];
  series: ChartSeries[];
  selected: Record<string, boolean>;
  unfinished: boolean[];
  movingAverage: { name: string; values: (number | null)[] } | null;
  average: number | null;
  format: Format;
}): EChartsCoreOption {
  const { labels, headings, series, selected, unfinished, movingAverage, average, format } = data;
  const totals = labels.map((_, i) =>
    series.reduce((sum, s) => sum + (selected[s.name] === false ? 0 : s.values[i]), 0),
  );

  const bars = series.map((s) => ({
    name: s.name,
    type: 'bar',
    stack: 'total',
    barMaxWidth: 36,
    itemStyle: { color: s.color },
    data: s.values.map((value, i) => ({
      value,
      itemStyle: { opacity: unfinished[i] ? 0.45 : 1 },
    })),
  }));

  const lines: object[] = [];
  if (movingAverage) {
    lines.push({
      name: movingAverage.name,
      type: 'line',
      smooth: true,
      symbol: 'none',
      lineStyle: { width: 2, color: themeColor('--amber') },
      itemStyle: { color: themeColor('--amber') },
      data: movingAverage.values,
    });
  }

  // Invisible: only adds the period total to the tooltip and carries the average line
  lines.push({
    name: 'Total',
    type: 'line',
    symbol: 'none',
    lineStyle: { opacity: 0 },
    itemStyle: { color: themeColor('--text-dim') },
    data: totals,
    markLine: {
      silent: true,
      symbol: 'none',
      lineStyle: { color: themeColor('--text-faint'), type: 'dashed' },
      label: {
        position: 'insideEndTop',
        color: themeColor('--text-dim'),
        formatter: ({ value }: { value: number }) => `avg ${format(value)}`,
      },
      data: average === null ? [] : [{ yAxis: average }],
    },
  });

  return {
    ...baseOption(),
    legend: {
      ...legend(),
      data: [...series.map((s) => s.name), ...(movingAverage ? [movingAverage.name] : [])],
      selected,
    },
    grid: { top: 40, left: 8, right: 12, bottom: 4, containLabel: true },
    tooltip: {
      ...tooltip(),
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
        // Also provides the heading of the tooltip
        label: { formatter: ({ value }: { value: string }) => headings[labels.indexOf(value)] },
      },
      // The moving average has gaps, which arrive as undefined
      valueFormatter: (value?: number | null) => (typeof value === 'number' ? format(value) : '-'),
    },
    xAxis: { type: 'category', data: labels, ...axisStyle() },
    yAxis: valueAxis(),
    series: [...bars, ...lines],
  };
}

export function donutOption(
  slices: { name: string; value: number; color: string }[],
  format: Format,
): EChartsCoreOption {
  return {
    ...baseOption(),
    legend: legend(),
    tooltip: { ...tooltip(), trigger: 'item', valueFormatter: format },
    series: [
      {
        type: 'pie',
        radius: ['45%', '70%'],
        center: ['50%', '56%'],
        label: { color: themeColor('--text'), formatter: '{d}%' },
        data: slices.map(({ name, value, color }) => ({ name, value, itemStyle: { color } })),
      },
    ],
  };
}

export function weekdayOption(values: number[], format: Format): EChartsCoreOption {
  return {
    ...baseOption(),
    grid: { top: 12, left: 8, right: 12, bottom: 4, containLabel: true },
    tooltip: {
      ...tooltip(),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      valueFormatter: format,
    },
    xAxis: { type: 'category', data: WEEKDAYS, ...axisStyle() },
    yAxis: valueAxis(),
    series: [
      {
        name: 'Average',
        type: 'bar',
        barMaxWidth: 36,
        itemStyle: { color: themeColor('--accent') },
        data: values,
      },
    ],
  };
}

/** One running-total line per year, all drawn on the same January to December axis */
export function cumulativeOption(
  years: { year: string; points: [string, number][] }[],
  format: Format,
): EChartsCoreOption {
  return {
    ...baseOption(),
    legend: legend(),
    grid: { top: 40, left: 8, right: 16, bottom: 4, containLabel: true },
    tooltip: {
      ...tooltip(),
      trigger: 'axis',
      valueFormatter: format,
      axisPointer: {
        label: { formatter: ({ value }: { value: number }) => monthDay(value) },
      },
    },
    xAxis: {
      type: 'time',
      min: '2000-01-01',
      max: '2000-12-31',
      ...axisStyle(),
      axisLabel: { color: themeColor('--text-dim'), formatter: '{MMM}', hideOverlap: true },
    },
    yAxis: valueAxis(),
    // Newest year first, so it always has the accent colour
    series: [...years].reverse().map(({ year, points }, i) => ({
      name: year,
      type: 'line',
      step: 'end',
      symbol: 'none',
      lineStyle: { width: i === 0 ? 2.5 : 1.5 },
      itemStyle: { color: themeColor(PALETTE[i % PALETTE.length]) },
      areaStyle: i === 0 ? { opacity: 0.12 } : undefined,
      data: points,
    })),
  };
}

function monthDay(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Tooltip in the style of the ECharts default. Built from text nodes, as names are user input. */
function tooltipContent(
  heading: string,
  items: { name: string; value: string; color: string }[],
): HTMLElement {
  const element = (style: string, ...children: (string | HTMLElement)[]) => {
    const node = document.createElement('div');
    node.style.cssText = style;
    node.append(...children);
    return node;
  };

  return element(
    '',
    heading,
    ...items.map(({ name, value, color }) =>
      element(
        'display: flex; align-items: center; gap: 6px; margin-top: 6px',
        element(`width: 10px; height: 10px; border-radius: 50%; background: ${color}`),
        name,
        element('margin-left: auto; padding-left: 20px; font-weight: 600', value),
      ),
    ),
  );
}

/** One cell per day, coloured by its total. The tooltip splits the total into the given groups. */
export function calendarOption(
  totals: Map<string, number>,
  groups: { name: string; color: string; totals: Map<string, number> }[],
  { from, to }: DateRange,
  format: Format,
): EChartsCoreOption {
  const days = [...totals].filter(([date, value]) => date >= from && date <= to && value > 0);
  // One exceptional day would otherwise wash out all the others
  const sorted = days.map(([, value]) => value).sort((a, b) => a - b);
  const cap = sorted[Math.floor((sorted.length - 1) * 0.95)] ?? 1;

  return {
    ...baseOption(),
    tooltip: {
      ...tooltip(),
      formatter: ({ value: [date, , total] }: { value: [string, number, number] }) =>
        tooltipContent(formatDate(date), [
          ...groups
            .filter((group) => group.totals.get(date))
            .map(({ name, color, totals: byDay }) => ({
              name,
              color,
              value: format(byDay.get(date)!),
            })),
          { name: 'Total', color: themeColor('--text-dim'), value: format(total) },
        ]),
    },
    visualMap: {
      show: false,
      min: 0,
      max: cap,
      dimension: 1,
      inRange: { color: [themeColor('--accent-soft'), themeColor('--accent')] },
    },
    calendar: {
      top: 22,
      left: 36,
      right: 4,
      bottom: 4,
      range: [from, to],
      cellSize: ['auto', 'auto'],
      splitLine: { lineStyle: { color: themeColor('--btn-border-hover'), width: 1 } },
      itemStyle: {
        color: themeColor('--bg-inset'),
        borderColor: themeColor('--bg-raised'),
        borderWidth: 3,
      },
      dayLabel: { firstDay: 1, color: themeColor('--text-faint') },
      monthLabel: { color: themeColor('--text-dim') },
      yearLabel: { show: false },
    },
    series: [
      {
        type: 'heatmap',
        coordinateSystem: 'calendar',
        data: days.map(([date, value]) => [date, Math.min(value, cap), value]),
      },
    ],
  };
}
