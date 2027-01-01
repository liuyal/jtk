import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  OnInit,
  TemplateRef,
  computed,
  inject,
  input,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ChartComponent } from '../../component/chart/chart.component';
import { EmptyStateComponent } from '../../component/empty-state/empty.state.component';
import { ErrorStateComponent } from '../../component/error-state/error.state.component';
import { FilterSelectComponent } from '../../component/filter-select/filter.select.component';
import { LoaderComponent } from '../../component/loader/loader.component';
import { ModalComponent } from '../../component/modal/modal.component';
import { RecordFormComponent } from '../../component/record-form/record.form.component';
import { RecordTableComponent } from '../../component/record-table/record.table.component';
import { StatTileComponent } from '../../component/stat-tile/stat.tile.component';
import {
  calendarOption,
  cumulativeOption,
  donutOption,
  groupColors,
  themeColor,
  trendOption,
  weekdayOption,
} from './dashboard.charts';
import {
  COUNT_ID,
  DateRange,
  RangePreset,
  Selection,
  UNGROUPED,
  availableMeasures,
  averageOf,
  cumulativeByYear,
  dailyTotals,
  dimensionOptions,
  filterRows,
  formatAverage,
  formatMeasure,
  groupRows,
  largest,
  movingAverage,
  percentChange,
  presetRange,
  previousRange,
  rowsBetween,
  toBuckets,
  toRows,
  trendOf,
  weekStreaks,
  weekdayAverages,
} from './dashboard.data';
import {
  addDays,
  addMonths,
  daysBetween,
  formatDate,
  formatPeriod,
  formatSpan,
  todayIso,
} from './dashboard.dates';
import { DashboardConfig, Dimension, Granularity } from './dashboard.model';

const GRANULARITIES: { id: Granularity; label: string; adverb: string; window: number }[] = [
  // `window` periods are compared with the ones before them, and smoothed in the trend chart
  { id: 'week', label: 'week', adverb: 'Weekly', window: 4 },
  { id: 'month', label: 'month', adverb: 'Monthly', window: 3 },
  { id: 'year', label: 'year', adverb: 'Yearly', window: 1 },
];

const PRESETS: { id: RangePreset; label: string }[] = [
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: '12m', label: 'Last 12 months' },
  { id: 'thisYear', label: 'This year' },
  { id: 'lastYear', label: 'Last year' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom' },
];

const UPCOMING_LIMIT = 5;

type Popup = { type: 'create' } | { type: 'edit' | 'delete'; record: unknown };

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** Template for a dashboard of any data. What is specific to that data lives in its config. */
@Component({
  selector: 'app-dashboard',
  imports: [
    ChartComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    FilterSelectComponent,
    LoaderComponent,
    ModalComponent,
    NgTemplateOutlet,
    RecordFormComponent,
    RecordTableComponent,
    StatTileComponent,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard implements OnInit {
  readonly config = input.required<DashboardConfig>();
  readonly extraTab = input<TemplateRef<unknown> | null>(null);
  readonly extraTabLabel = input('');
  readonly overview = input<TemplateRef<unknown> | null>(null);
  readonly defaultPreset = input<Exclude<RangePreset, 'custom'>>('all');

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly granularities = GRANULARITIES;
  protected readonly presets = PRESETS;

  protected readonly records = signal<unknown[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  private readonly today = signal(todayIso());

  protected readonly popup = signal<Popup | null>(null);
  protected readonly tab = signal<'overview' | 'records' | 'extra'>('overview');
  protected readonly selection = signal<Selection>({});
  protected readonly preset = signal<RangePreset>('all');
  private readonly customRange = signal<DateRange | null>(null);
  protected readonly granularity = signal<Granularity>('week');
  protected readonly trendLegend = signal<Record<string, boolean>>({});
  private readonly pickedMeasure = signal<string | null>(null);
  private readonly pickedGroup = signal<string | null>(null);

  // ---------- records ----------

  private readonly rows = computed(() => toRows(this.config(), this.records() ?? []));
  private readonly firstDate = computed(() => this.rows()[0]?.date ?? this.today());
  private readonly lastDate = computed(() => this.rows().at(-1)?.date ?? this.today());
  private readonly filtered = computed(() => filterRows(this.rows(), this.selection()));

  /** The range as picked, which may start before the first record or end in the future */
  protected readonly pickedRange = computed((): DateRange => {
    const preset = this.preset();
    if (preset !== 'custom') return presetRange(preset, this.today(), this.firstDate());
    const { from, to } = this.customRange()!;
    return from <= to ? { from, to } : { from: to, to: from };
  });

  /** The part statistics can cover: days before the first record would count as zeroes */
  protected readonly range = computed((): DateRange => {
    const { from, to } = this.pickedRange();
    return {
      from: from < this.firstDate() ? this.firstDate() : from,
      to: to > this.today() ? this.today() : to,
    };
  });

  protected readonly visible = computed(() => rowsBetween(this.filtered(), this.range()));
  protected readonly overviewContext = computed(() => ({
    $implicit: this.visible().map((row) => row.raw),
    allRecords: this.filtered().map((row) => row.raw),
    range: this.range(),
    openStart: this.range().from === this.firstDate(),
    today: this.today(),
  }));

  /** Unlike the statistics, the table includes planned records */
  protected readonly tableRows = computed(() => {
    const { from, to } = this.pickedRange();
    const end = this.preset() === 'all' && this.lastDate() > to ? this.lastDate() : to;
    return rowsBetween(this.filtered(), { from, to: end });
  });

  protected readonly upcoming = computed(() => {
    const planned = this.filtered().filter((row) => row.date > this.today());
    return {
      more: Math.max(0, planned.length - UPCOMING_LIMIT),
      items: planned.slice(0, UPCOMING_LIMIT).map((row) => ({
        title: row.title,
        date: formatDate(row.date),
        value: this.measure().id === COUNT_ID ? '' : this.format(row.values[this.measure().id]),
        countdown: `in ${plural(daysBetween(this.today(), row.date) - 1, 'day')}`,
      })),
    };
  });

  // ---------- options ----------

  protected readonly measures = computed(() => {
    const filtered = this.filtered();
    const records = filtered.length > 0 ? filtered.map((row) => row.raw) : this.records() ?? [];
    return availableMeasures(this.config(), records);
  });
  protected readonly measure = computed(
    () => this.measures().find((m) => m.id === this.pickedMeasure()) ?? this.measures()[0],
  );

  protected readonly filters = computed(() =>
    this.config()
      .dimensions.map((dimension) => ({
        dimension,
        options: dimensionOptions(this.rows(), dimension.id),
      }))
      .filter(({ options }) => options.length > 0),
  );

  protected readonly groupings = computed(() =>
    this.filters()
      .map(({ dimension }) => dimension)
      .filter((dimension) => !dimension.multi),
  );
  private readonly defaultGroup = computed(
    () =>
      this.groupings().find(({ id }) => id === this.config().defaultGroup) ??
      this.groupings()[0] ??
      UNGROUPED,
  );
  protected readonly group = computed(
    () => this.groupings().find(({ id }) => id === this.pickedGroup()) ?? this.defaultGroup(),
  );

  protected readonly isFiltered = computed(
    () =>
      this.preset() !== this.defaultPreset() ||
      Object.values(this.selection()).some((values) => values?.length),
  );

  /** Badge colours in the table */
  protected readonly colorOf = computed(() => {
    const colors = new Map<string, string>();
    for (const { dimension, options } of this.filters()) {
      const tokens = groupColors(
        dimension,
        options.map(({ value }) => value),
      );
      options.forEach(({ value }, i) =>
        colors.set(`${dimension.id}:${value}`, `var(${tokens[i]})`),
      );
    }
    return (dimension: string, value: string) => colors.get(`${dimension}:${value}`)!;
  });

  /** Sends the table back to its first page */
  protected readonly filterState = computed(() => [this.selection(), this.pickedRange()]);

  // ---------- popups ----------

  protected readonly form = computed(() => {
    const popup = this.popup();
    const { editing, noun } = this.config();
    if (!editing || !popup || popup.type === 'delete') return null;

    if (popup.type === 'create') {
      return {
        heading: `Add ${noun.one}`,
        record: null,
        save: this.inContext(editing.create),
      };
    }
    const { record } = popup;
    return {
      heading: `Edit ${noun.one}`,
      record: editing.toForm(record),
      save: this.inContext((values: Record<string, string>) => editing.update(record, values)),
    };
  });

  protected readonly deletion = computed(() => {
    const popup = this.popup();
    const { editing, noun, measures, date, title } = this.config();
    if (!editing || popup?.type !== 'delete') return null;

    const { record } = popup;
    const value = measures[0]?.value(record) ?? null;
    return {
      heading: `Delete ${noun.one}`,
      summary: [
        title(record),
        formatDate(date(record)),
        ...(value === null ? [] : [formatMeasure(measures[0], value)]),
      ].join(', '),
      run: this.inContext(() => editing.remove(record)),
    };
  });

  // ---------- statistics ----------

  private readonly buckets = computed(() => {
    const range = this.range();
    const openStart = range.from === this.firstDate();
    const split = (granularity: Granularity) =>
      toBuckets(this.visible(), this.measure().id, granularity, range, this.today(), openStart);
    return { week: split('week'), month: split('month'), year: split('year') };
  });

  private readonly averages = computed(() => {
    const buckets = this.buckets();
    const range = this.range();
    return {
      week: averageOf(buckets.week, range),
      month: averageOf(buckets.month, range),
      year: averageOf(buckets.year, range),
    };
  });

  protected readonly averageTiles = computed(() =>
    GRANULARITIES.map(({ id, label, adverb, window }) => {
      const average = this.averages()[id];
      // Looks back past the start of the range, so short ranges still get a trend
      const history = toBuckets(
        this.filtered(),
        this.measure().id,
        id,
        { from: this.firstDate(), to: this.range().to },
        this.today(),
        true,
      );
      const days = daysBetween(this.range().from, this.range().to);
      return {
        label: `${adverb} average`,
        value: average ? formatAverage(this.measure(), average.value) : '-',
        note: average?.periods
          ? `over ${plural(average.periods, `full ${label}`)}`
          : `projected from ${plural(days, 'day')}`,
        change: trendOf(history, window),
        changeNote:
          window === 1
            ? `last full ${label} vs the one before`
            : `last ${window} full ${label}s vs previous ${window}`,
      };
    }),
  );

  protected readonly total = computed(() => {
    const id = this.measure().id;
    const sum = (rows: { values: Record<string, number> }[]) =>
      rows.reduce((total, row) => total + row.values[id], 0);
    const total = sum(this.visible());

    // Only fair when the earlier range was recorded too, give or take a few days
    const previous = previousRange(this.pickedRange(), this.preset());
    const length = daysBetween(previous.from, previous.to);
    const comparable =
      this.preset() !== 'all' &&
      this.pickedRange().to <= this.today() &&
      daysBetween(previous.from, this.firstDate()) - 1 <= length * 0.1;

    return {
      value: this.format(total),
      change: comparable ? percentChange(total, sum(rowsBetween(this.filtered(), previous))) : null,
      changeNote: `vs ${formatDate(previous.from)} - ${formatDate(previous.to)}`,
      perRecord: formatAverage(this.measure(), total / this.visible().length),
    };
  });

  protected readonly activity = computed(() => {
    const active = new Set(this.visible().map((row) => row.date)).size;
    const days = daysBetween(this.range().from, this.range().to);
    return {
      share: `${Math.round((active / days) * 100)}%`,
      note: `${active} of ${plural(days, 'day')}`,
    };
  });

  protected readonly highlights = computed(() => {
    const id = this.measure().id;
    const { week, month } = this.buckets();
    const streaks = weekStreaks(week);
    const items: { icon: string; label: string; value: string; note: string }[] = [];
    const add = (icon: string, label: string, total: number | undefined, note: string) => {
      if (total) items.push({ icon, label, value: this.format(total), note });
    };

    const record = largest(this.visible(), (row) => row.values[id]);
    if (record && id !== COUNT_ID) {
      const label = `Largest ${this.config().noun.one}`;
      add('fa-trophy', label, record.values[id], `${record.title}, ${formatDate(record.date)}`);
    }
    const day = largest([...dailyTotals(this.visible(), id)], ([, total]) => total);
    if (day) add('fa-calendar-day', 'Best day', day[1], formatDate(day[0]));
    const bestWeek = largest(week, (bucket) => bucket.total);
    if (bestWeek) {
      add('fa-calendar-week', 'Best week', bestWeek.total, formatPeriod(bestWeek.start, 'week'));
    }
    const bestMonth = largest(month, (bucket) => bucket.total);
    if (bestMonth) {
      add('fa-calendar', 'Best month', bestMonth.total, formatPeriod(bestMonth.start, 'month'));
    }
    items.push({
      icon: 'fa-fire',
      label: 'Longest weekly streak',
      value: plural(streaks.longest, 'week'),
      note: `${plural(streaks.current, 'week')} at the end of this range`,
    });
    return items;
  });

  // ---------- charts ----------

  private readonly groups = computed(() => this.groupBy(this.group()));

  private groupBy(dimension: Dimension<any>) {
    const groups = groupRows(this.visible(), dimension, this.measure().id);
    const tokens = groupColors(
      dimension,
      groups.map(({ name }) => name),
    );
    return groups.map((group, i) => ({ ...group, color: themeColor(tokens[i]) }));
  }

  protected readonly trendChart = computed(() => {
    const granularity = this.granularity();
    const { window } = GRANULARITIES.find(({ id }) => id === granularity)!;
    const buckets = this.buckets()[granularity];
    const range = this.range();
    const selected = this.trendLegend();
    const series = this.groups().map(({ name, rows, color }) => ({
      name,
      color,
      values: toBuckets(rows, this.measure().id, granularity, range, this.today()).map(
        (bucket) => bucket.total,
      ),
    }));
    const selectedBuckets = buckets.map((bucket, index) => ({
      ...bucket,
      total: series.reduce(
        (sum, group) => sum + (selected[group.name] === false ? 0 : group.values[index]),
        0,
      ),
    }));

    const smoothed = movingAverage(
      selectedBuckets.map((bucket) => bucket.total),
      window,
    ).map((value, i) => (buckets[i].complete ? value : null));

    return trendOption({
      labels: buckets.map(({ start }) =>
        granularity === 'week'
          ? formatDate(start, { day: 'numeric', month: 'short', year: '2-digit' })
          : formatPeriod(start, granularity),
      ),
      headings: buckets.map(({ start, end }) =>
        granularity === 'week' ? formatSpan(start, end) : formatPeriod(start, granularity),
      ),
      series,
      selected,
      unfinished: buckets.map((bucket) => !bucket.complete),
      movingAverage:
        window > 1 && smoothed.some((value) => value !== null)
          ? { name: `${window} ${granularity} average`, values: smoothed }
          : null,
      average: averageOf(selectedBuckets, range)?.value ?? null,
      format: this.format,
    });
  });

  protected readonly breakdownChart = computed(() =>
    donutOption(
      this.groups()
        .map(({ name, rows, color }) => ({
          name,
          value: rows.reduce((sum, row) => sum + row.values[this.measure().id], 0),
          color,
        }))
        .filter(({ value }) => value > 0),
      this.format,
    ),
  );

  protected readonly weekdayChart = computed(() =>
    weekdayOption(weekdayAverages(this.visible(), this.measure().id, this.range()), (value) =>
      formatAverage(this.measure(), value),
    ),
  );

  /** Compares years, so it ignores the date range */
  protected readonly cumulativeChart = computed(() =>
    cumulativeOption(
      cumulativeByYear(this.filtered(), this.measure().id, this.today()),
      this.format,
    ),
  );

  protected readonly calendarRange = computed((): DateRange => {
    const { from, to } = this.range();
    const yearAgo = addDays(addMonths(to, -12), 1);
    return { from: from > yearAgo ? from : yearAgo, to };
  });

  /** Always split by the default group, whatever the other charts are grouped by */
  protected readonly calendarChart = computed(() => {
    const id = this.measure().id;
    const dimension = this.defaultGroup();
    const groups = dimension === UNGROUPED ? [] : this.groupBy(dimension);
    return calendarOption(
      dailyTotals(this.visible(), id),
      groups.map(({ name, color, rows }) => ({ name, color, totals: dailyTotals(rows, id) })),
      this.calendarRange(),
      this.format,
    );
  });

  // ---------- actions ----------

  ngOnInit(): void {
    this.preset.set(this.defaultPreset());
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    runInInjectionContext(this.injector, () => this.config().load())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (records) => {
          this.today.set(todayIso());
          this.records.set(records);
          this.failed.set(false);
          this.loading.set(false);
        },
        error: (error) => {
          console.error(`Could not load ${this.config().noun.many}:`, error);
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  protected onChanged(): void {
    this.popup.set(null);
    this.load();
  }

  /** Lets the functions of a config use `inject` */
  private inContext<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
    return (...args) => runInInjectionContext(this.injector, () => fn(...args));
  }

  protected setPreset(preset: RangePreset): void {
    // Custom starts out as whatever was shown before
    if (preset === 'custom') this.customRange.set(this.range());
    this.preset.set(preset);
  }

  protected setCustom(part: Partial<DateRange>): void {
    // A cleared date input reports an empty value; keep the last valid date then
    if (Object.values(part).every(Boolean)) {
      this.customRange.set({ ...this.pickedRange(), ...part });
    }
  }

  protected setFilter(id: string, values: string[]): void {
    this.selection.update((selection) => ({ ...selection, [id]: values }));
  }

  protected resetFilters(): void {
    this.selection.set({});
    this.preset.set(this.defaultPreset());
  }

  protected setMeasure(id: string): void {
    this.pickedMeasure.set(id);
  }

  protected setGroup(id: string): void {
    this.pickedGroup.set(id);
  }

  protected readonly formatDate = formatDate;
  protected readonly countId = COUNT_ID;

  private readonly format = (value: number) => formatMeasure(this.measure(), value);
}
