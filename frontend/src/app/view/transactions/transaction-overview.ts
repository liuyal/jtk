import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { EChartsCoreOption } from 'echarts/core';
import { ChartComponent } from '../../component/chart/chart.component';
import { EmptyStateComponent } from '../../component/empty-state/empty.state.component';
import { groupColors, themeColor, WEEKDAYS } from '../../shared/dashboard/dashboard.charts';
import {
  averageOf,
  DateRange,
  groupRows,
  OTHER,
  toBuckets,
  toRows,
  weekdayAverages,
} from '../../shared/dashboard/dashboard.data';
import { formatDate, formatPeriod } from '../../shared/dashboard/dashboard.dates';
import { Dimension, Granularity, Row } from '../../shared/dashboard/dashboard.model';
import { breakdownLabel, TransactionBreakdown } from './transaction-breakdown';
import { formatAmount } from './transaction-format';
import { Transaction } from './transaction.service';
import { TRANSACTIONS_CONFIG } from './transactions.config';

interface DirectionSeries {
  name: string;
  color: string;
  values: number[];
  stack?: string;
}

type Grouping = 'direction' | TransactionBreakdown;

function comparisonChart(
  labels: string[],
  series: DirectionSeries[],
  horizontal = false,
): EChartsCoreOption {
  const categoryAxis = {
    type: 'category',
    data: labels,
    inverse: horizontal,
    axisLabel: { color: themeColor('--text-dim'), hideOverlap: !horizontal },
    axisLine: { lineStyle: { color: themeColor('--line') } },
    axisTick: { show: false },
  };
  const valueAxis = {
    type: 'value',
    axisLabel: { color: themeColor('--text-dim') },
    splitLine: { lineStyle: { color: themeColor('--line-soft') } },
  };

  return {
    backgroundColor: 'transparent',
    textStyle: { color: themeColor('--text-dim') },
    legend: { type: 'scroll', top: 0, textStyle: { color: themeColor('--text-dim') } },
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: { type: 'shadow' },
      backgroundColor: themeColor('--bg-inset'),
      borderColor: themeColor('--line'),
      textStyle: { color: themeColor('--text') },
      valueFormatter: (value: unknown) =>
        typeof value === 'number' ? formatAmount(value) : '-',
    },
    grid: { top: 40, left: 8, right: 16, bottom: 4, containLabel: true },
    xAxis: horizontal ? valueAxis : categoryAxis,
    yAxis: horizontal ? categoryAxis : valueAxis,
    series: series.map(({ name, color, values, stack }) => ({
      name,
      type: 'bar',
      stack,
      barMaxWidth: 28,
      itemStyle: { color },
      data: values,
    })),
  };
}

@Component({
  selector: 'app-transaction-overview',
  imports: [ChartComponent, EmptyStateComponent],
  template: `
    @if (rows().length === 0) {
      <app-empty-state message="No income or expenses match these filters"></app-empty-state>
    } @else {
      <div class="metrics">
        @for (metric of metrics(); track metric.label) {
          <section class="section metric">
            <h3>{{ metric.label }}</h3>
            <div><span>Income</span><strong>{{ metric.income }}</strong></div>
            <div><span>Expenses</span><strong>{{ metric.expenses }}</strong></div>
            @if (metric.note) {
              <p class="hint">{{ metric.note }}</p>
            }
          </section>
        }
      </div>

      <div class="grid">
        <section class="section card wide">
          <div class="section-head">
            <h3>Income and expense trend</h3>
            <div class="actions">
              <label class="field">
                Group by
                <select (change)="setTrendGrouping($event)">
                  <option value="direction" [selected]="trendGrouping() === 'direction'">
                    Direction
                  </option>
                  <option value="category" [selected]="trendGrouping() === 'category'">
                    Category
                  </option>
                  <option value="subcategory" [selected]="trendGrouping() === 'subcategory'">
                    Subcategory
                  </option>
                </select>
              </label>
              <div class="tabs" role="group" aria-label="Interval">
                @for (option of granularities; track option.id) {
                  <button
                    type="button"
                    class="btn btn-small"
                    [class.active]="granularity() === option.id"
                    [attr.aria-pressed]="granularity() === option.id"
                    (click)="granularity.set(option.id)"
                  >{{ option.label }}</button>
                }
              </div>
            </div>
          </div>
          @if (trendGrouping() !== 'direction') {
            <p class="hint">Smaller groups are combined.</p>
          }
          <div class="chart">
            <app-chart [option]="trendChart()" label="Income and expenses by period"></app-chart>
          </div>
        </section>

        <section class="section card wide category">
          <div class="section-head">
            <h3>Income and expenses by {{ breakdown() }}</h3>
            <label class="field">
              Breakdown by
              <select (change)="setBreakdown($event)">
                <option value="category" [selected]="breakdown() === 'category'">Category</option>
                <option value="subcategory" [selected]="breakdown() === 'subcategory'">
                  Subcategory
                </option>
              </select>
            </label>
          </div>
          <div class="chart" [style.height.px]="categoryHeight()">
            <app-chart
              [option]="categoryChart()"
              [label]="'Income and expenses by ' + breakdown()"
            ></app-chart>
          </div>
        </section>

        <section class="section card wide">
          <div class="section-head">
            <h3>Average by weekday</h3>
            <label class="field">
              Weekday breakdown
              <select (change)="setWeekdayGrouping($event)">
                <option value="direction" [selected]="weekdayGrouping() === 'direction'">
                  Direction
                </option>
                <option value="category" [selected]="weekdayGrouping() === 'category'">
                  Category
                </option>
                <option value="subcategory" [selected]="weekdayGrouping() === 'subcategory'">
                  Subcategory
                </option>
              </select>
            </label>
          </div>
          @if (weekdayGrouping() !== 'direction') {
            <p class="hint">Smaller groups are combined.</p>
          }
          <div class="chart">
            <app-chart
              [option]="weekdayChart()"
              label="Average income and expenses by weekday"
            ></app-chart>
          </div>
        </section>
      </div>
    }
  `,
  styleUrl: './transaction-overview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionOverview {
  readonly records = input.required<Transaction[]>();
  readonly range = input.required<DateRange>();
  readonly openStart = input.required<boolean>();
  readonly today = input.required<string>();

  protected readonly granularities: { id: Granularity; label: string }[] = [
    { id: 'week', label: 'Weekly' },
    { id: 'month', label: 'Monthly' },
    { id: 'year', label: 'Yearly' },
  ];
  protected readonly granularity = signal<Granularity>('week');
  protected readonly trendGrouping = signal<Grouping>('direction');
  protected readonly breakdown = signal<TransactionBreakdown>('category');
  protected readonly weekdayGrouping = signal<Grouping>('direction');

  private readonly relevant = (transactions: Transaction[]) =>
    transactions.filter(
      (transaction) =>
        transaction.transaction_type === 'INCOME' || transaction.transaction_type === 'EXPENSE',
    );
  protected readonly rows = computed(() => toRows(TRANSACTIONS_CONFIG, this.relevant(this.records())));
  private readonly incomeRows = computed(() =>
    this.rows().filter(({ raw }) => raw.transaction_type === 'INCOME'),
  );
  private readonly expenseRows = computed(() =>
    this.rows().filter(({ raw }) => raw.transaction_type === 'EXPENSE'),
  );
  private readonly totals = computed(() => ({
    income: this.incomeRows().reduce((sum, row) => sum + row.raw.amount, 0),
    expenses: this.expenseRows().reduce((sum, row) => sum + row.raw.amount, 0),
  }));

  protected readonly metrics = computed(() => {
    const { income, expenses } = this.totals();
    const average = (id: 'income' | 'expenses', granularity: Granularity) =>
      averageOf(
        toBuckets(this.rows(), id, granularity, this.range(), this.today(), this.openStart()),
        this.range(),
      );
    const periods = this.granularities.map(({ id, label }) => {
      const incomeAverage = average('income', id);
      const expenseAverage = average('expenses', id);
      return {
        label: `${label} average`,
        income: incomeAverage ? formatAmount(incomeAverage.value) : '-',
        expenses: expenseAverage ? formatAmount(expenseAverage.value) : '-',
        note: incomeAverage?.periods
          ? `Over ${incomeAverage.periods.toLocaleString()} full ${id}${incomeAverage.periods === 1 ? '' : 's'}`
          : 'Projected from the selected period',
      };
    });
    return [
      { label: 'Total', income: formatAmount(income), expenses: formatAmount(expenses), note: '' },
      ...periods,
      {
        label: 'Average per transaction',
        income: this.incomeRows().length ? formatAmount(income / this.incomeRows().length) : '-',
        expenses: this.expenseRows().length
          ? formatAmount(expenses / this.expenseRows().length)
          : '-',
        note: 'Each direction uses its own transaction count',
      },
    ];
  });

  private readonly seriesColors = () => ({
    income: themeColor('--good'),
    expenses: themeColor('--accent'),
  });

  private groups(rows: Row<Transaction>[], dimension: Dimension<Transaction>, measure: string) {
    const limit = 7;
    const distinct = new Set(
      rows.map((row) => row.tags[dimension.id]?.[0] ?? dimension.emptyLabel ?? 'None'),
    );
    const groups = groupRows(rows, dimension, measure, limit);
    const last = groups.at(-1);
    if (last?.name === OTHER && distinct.size > limit) {
      let label = `${OTHER} (grouped)`;
      while (groups.some(({ name }) => name === label)) label += ' (grouped)';
      groups[groups.length - 1] = { ...last, name: label };
    }
    return groups;
  }

  private groupedSeries(
    grouping: TransactionBreakdown,
    values: (rows: Row<Transaction>[], measure: string) => number[],
  ): DirectionSeries[] {
    const dimension = TRANSACTIONS_CONFIG.dimensions.find(({ id }) => id === grouping)!;
    const directions = [
      { name: 'Income', id: 'income', rows: this.incomeRows() },
      { name: 'Expenses', id: 'expenses', rows: this.expenseRows() },
    ];
    return directions.flatMap(({ name, id, rows }) => {
      const categories = this.groups(rows, dimension, id);
      const tokens = groupColors(dimension, categories.map((category) => category.name));
      return categories.map((category, index) => ({
        name: `${name} · ${category.name}`,
        color: themeColor(tokens[index]),
        stack: id,
        values: values(category.rows, id),
      }));
    });
  }

  protected readonly trendChart = computed(() => {
    const granularity = this.granularity();
    const income = toBuckets(
      this.rows(),
      'income',
      granularity,
      this.range(),
      this.today(),
      this.openStart(),
    );
    const expenses = toBuckets(
      this.rows(),
      'expenses',
      granularity,
      this.range(),
      this.today(),
      this.openStart(),
    );
    const colors = this.seriesColors();
    let series: DirectionSeries[] = [
      { name: 'Income', color: colors.income, values: income.map(({ total }) => total) },
      { name: 'Expenses', color: colors.expenses, values: expenses.map(({ total }) => total) },
    ];
    const grouping = this.trendGrouping();
    if (grouping !== 'direction') {
      series = this.groupedSeries(grouping, (rows, id) =>
        toBuckets(rows, id, granularity, this.range(), this.today(), this.openStart()).map(
          ({ total }) => total,
        ),
      );
    }
    return comparisonChart(
      income.map(({ start }) =>
        granularity === 'week'
          ? formatDate(start, { day: 'numeric', month: 'short', year: '2-digit' })
          : formatPeriod(start, granularity),
      ),
      series,
    );
  });

  protected setTrendGrouping(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'direction' || value === 'category' || value === 'subcategory') {
      this.trendGrouping.set(value);
    } else console.error('Invalid trend grouping:', value);
  }

  protected setBreakdown(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'category' || value === 'subcategory') this.breakdown.set(value);
    else console.error('Invalid transaction breakdown:', value);
  }

  protected setWeekdayGrouping(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'direction' || value === 'category' || value === 'subcategory') {
      this.weekdayGrouping.set(value);
    } else console.error('Invalid weekday grouping:', value);
  }

  private readonly categoryTotals = computed(() => {
    const totals = new Map<string, { income: number; expenses: number }>();
    for (const { raw } of this.rows()) {
      const category = breakdownLabel(raw, this.breakdown());
      const amounts = totals.get(category) ?? { income: 0, expenses: 0 };
      if (raw.transaction_type === 'INCOME') amounts.income += raw.amount;
      else amounts.expenses += raw.amount;
      totals.set(category, amounts);
    }
    return [...totals].sort(([a], [b]) => a.localeCompare(b));
  });
  protected readonly categoryHeight = computed(() =>
    Math.max(300, this.categoryTotals().length * 36 + 60),
  );
  protected readonly categoryChart = computed(() => {
    const categories = this.categoryTotals();
    const colors = this.seriesColors();
    return comparisonChart(
      categories.map(([category]) => category),
      [
        {
          name: 'Income',
          color: colors.income,
          values: categories.map(([, amounts]) => amounts.income),
        },
        {
          name: 'Expenses',
          color: colors.expenses,
          values: categories.map(([, amounts]) => amounts.expenses),
        },
      ],
      true,
    );
  });

  protected readonly weekdayChart = computed(() => {
    const colors = this.seriesColors();
    let series: DirectionSeries[] = [
      {
        name: 'Income',
        color: colors.income,
        values: weekdayAverages(this.rows(), 'income', this.range()),
      },
      {
        name: 'Expenses',
        color: colors.expenses,
        values: weekdayAverages(this.rows(), 'expenses', this.range()),
      },
    ];
    const grouping = this.weekdayGrouping();
    if (grouping !== 'direction') {
      series = this.groupedSeries(grouping, (rows, measure) =>
        weekdayAverages(rows, measure, this.range()),
      );
    }
    return comparisonChart(WEEKDAYS, series);
  });
}
