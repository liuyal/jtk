import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { EChartsCoreOption } from 'echarts/core';
import { ChartComponent } from '../../component/chart/chart.component';
import { EmptyStateComponent } from '../../component/empty-state/empty.state.component';
import { ErrorStateComponent } from '../../component/error-state/error.state.component';
import { LoaderComponent } from '../../component/loader/loader.component';
import { StatTileComponent } from '../../component/stat-tile/stat.tile.component';
import { themeColor } from '../../shared/dashboard/dashboard.charts';
import { presetRange } from '../../shared/dashboard/dashboard.data';
import { addDays, formatDate, todayIso } from '../../shared/dashboard/dashboard.dates';
import { TransactionBreakdown } from './transaction-breakdown';
import { formatAmount } from './transaction-format';
import { Transaction, TransactionService } from './transaction.service';
import { transactionFlows } from './transaction-flows';

type Period = 'all' | 'year' | '90d' | '12m';

const PERIODS: { id: Period; label: string }[] = [
  { id: 'all', label: 'All time' },
  { id: 'year', label: 'This year' },
  { id: '90d', label: 'Last 90 days' },
  { id: '12m', label: 'Last 12 months' },
];

function sankeyOption(
  flows: ReturnType<typeof transactionFlows>,
  format: (amount: number) => string,
): EChartsCoreOption {
  const colors = {
    income: themeColor('--good'),
    account: themeColor('--blue'),
    expense: themeColor('--accent'),
  };
  const nodes = new Map<string, { name: string; depth: number; itemStyle: { color: string } }>();
  const nodeColor = (name: string) =>
    name.startsWith('Income ·')
      ? colors.income
      : name.startsWith('Expense ·')
        ? colors.expense
        : colors.account;

  for (const flow of flows) {
    for (const name of [flow.source, flow.target]) {
      if (!nodes.has(name)) {
        const depth = name.startsWith('Income ·') ? 0 : name.startsWith('Account ·') ? 1 : 2;
        nodes.set(name, { name, depth, itemStyle: { color: nodeColor(name) } });
      }
    }
  }

  return {
    backgroundColor: 'transparent',
    textStyle: { color: themeColor('--text-dim') },
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: themeColor('--bg-inset'),
      borderColor: themeColor('--line'),
      textStyle: { color: themeColor('--text') },
      valueFormatter: (value: unknown) => format(Number(value)),
    },
    series: [
      {
        type: 'sankey',
        data: [...nodes.values()],
        links: flows,
        left: 12,
        right: 112,
        top: 16,
        bottom: 16,
        nodeAlign: 'justify',
        nodeWidth: 18,
        nodeGap: 18,
        layoutIterations: 32,
        emphasis: { focus: 'adjacency' },
        levels: [{ depth: 2, label: { width: 100 } }],
        label: {
          color: themeColor('--text'),
          fontSize: 12,
          width: 160,
          overflow: 'truncate',
          formatter: ({ name }: { name: string }) => name.replace(/^(Income|Expense|Account) · /, ''),
        },
        lineStyle: { color: 'gradient', opacity: 0.32, curveness: 0.5 },
        itemStyle: { borderColor: themeColor('--bg-raised'), borderWidth: 1 },
      },
    ],
  };
}

@Component({
  selector: 'app-transaction-flow',
  imports: [
    ChartComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    LoaderComponent,
    StatTileComponent,
  ],
  template: `
    <div class="flow-page">
      <header class="page-head">
        <div>
          <h1>Cash Flow</h1>
        </div>
        <div class="actions">
          <label class="field">
            Period
            <select (change)="setPeriod($event)">
              @for (option of periods; track option.id) {
                <option [value]="option.id" [selected]="option.id === period()">
                  {{ option.label }}
                </option>
              }
            </select>
          </label>
          <label class="field">
            Breakdown by
            <select (change)="setBreakdown($event)">
              <option value="category" [selected]="breakdown() === 'category'">Category</option>
              <option value="subcategory" [selected]="breakdown() === 'subcategory'">
                Subcategory
              </option>
            </select>
          </label>
          <button type="button" class="btn btn-small" [disabled]="loading()" (click)="load()">
            <i class="fa-solid fa-rotate-right" [class.fa-spin]="loading()" aria-hidden="true"></i>
            Refresh
          </button>
        </div>
      </header>

      @if (failed() && records() === null) {
        <app-error-state message="Could not load transactions">
          <button type="button" class="btn" [disabled]="loading()" (click)="load()">Try again</button>
        </app-error-state>
      } @else if (records() === null) {
        <app-loader></app-loader>
      } @else {
        @if (failed()) {
          <p class="stale" role="alert">Refresh failed, showing earlier data.</p>
        }
        <div class="tiles">
          <app-stat-tile label="Income" [value]="formatAmount(income())"></app-stat-tile>
          <app-stat-tile label="Expenses" [value]="formatAmount(expenses())"></app-stat-tile>
          <app-stat-tile
            label="Net cash flow"
            [value]="formatAmount(income() - expenses())"
          ></app-stat-tile>
          <app-stat-tile
            label="Transactions"
            [value]="visible().length.toLocaleString()"
          ></app-stat-tile>
        </div>

        <section class="section chart-card">
          <div class="section-head">
            <div>
              <h2>Money movement</h2>
              <p class="hint">
                Links represent recorded transactions, not how income was allocated.
                Transfers and reviews are excluded; smaller {{ breakdown() }} groups are combined.
              </p>
            </div>
            <span class="eyebrow">{{ rangeLabel() }}</span>
          </div>
          @if (flows().length) {
            <div class="chart" [style.height.px]="chartHeight()">
              <app-chart
                [option]="chartOption()"
                label="Transaction cash flow Sankey diagram"
              ></app-chart>
            </div>
          } @else {
            <app-empty-state message="No income or expenses in this period"></app-empty-state>
          }
        </section>
      }
    </div>
  `,
  styleUrl: './transaction-flow.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionFlow {
  protected readonly periods = PERIODS;
  protected readonly formatAmount = formatAmount;
  protected readonly period = signal<Period>('12m');
  protected readonly breakdown = signal<TransactionBreakdown>('category');
  protected readonly records = signal<Transaction[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);

  private readonly service = inject(TransactionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly today = todayIso();
  private readonly last12Months = presetRange('12m', this.today, this.today);

  protected readonly visible = computed(() => {
    const transactions = (this.records() ?? []).filter(
      (transaction) =>
        transaction.transaction_type === 'INCOME' || transaction.transaction_type === 'EXPENSE',
    );
    switch (this.period()) {
      case 'all':
        return transactions;
      case 'year':
        return transactions.filter(
          (transaction) =>
            transaction.date >= `${this.today.slice(0, 4)}-01-01` &&
            transaction.date <= this.today,
        );
      case '90d':
        return transactions.filter(
          (transaction) =>
            transaction.date >= addDays(this.today, -89) && transaction.date <= this.today,
        );
      case '12m':
        return transactions.filter(
          (transaction) =>
            transaction.date >= this.last12Months.from &&
            transaction.date <= this.last12Months.to,
        );
    }
  });

  protected readonly income = computed(() =>
    this.visible()
      .filter((transaction) => transaction.transaction_type === 'INCOME')
      .reduce((sum, transaction) => sum + transaction.amount, 0),
  );
  protected readonly expenses = computed(() =>
    this.visible()
      .filter((transaction) => transaction.transaction_type === 'EXPENSE')
      .reduce((sum, transaction) => sum + transaction.amount, 0),
  );
  protected readonly flows = computed(() => transactionFlows(this.visible(), this.breakdown()));
  protected readonly chartHeight = computed(() => {
    const nodes = new Set(this.flows().flatMap(({ source, target }) => [source, target]));
    const count = (prefix: string) => [...nodes].filter((name) => name.startsWith(prefix)).length;
    return Math.max(520, Math.max(count('Income ·'), count('Account ·'), count('Expense ·')) * 57);
  });
  protected readonly chartOption = computed(() => sankeyOption(this.flows(), formatAmount));
  protected readonly rangeLabel = computed(() => {
    switch (this.period()) {
      case 'all':
        return 'All dates';
      case 'year':
        return this.today.slice(0, 4);
      case '90d':
        return `${formatDate(addDays(this.today, -89))} – ${formatDate(this.today)}`;
      case '12m':
        return `${formatDate(this.last12Months.from)} – ${formatDate(this.last12Months.to)}`;
    }
  });

  constructor() {
    this.load();
  }

  protected setPeriod(event: Event): void {
    this.period.set((event.target as HTMLSelectElement).value as Period);
  }

  protected setBreakdown(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'category' || value === 'subcategory') this.breakdown.set(value);
    else console.error('Invalid transaction breakdown:', value);
  }

  protected load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service
      .getForDashboard()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (transactions) => {
          this.records.set(transactions);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          console.error('Could not load transactions', error);
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }
}
