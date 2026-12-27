import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { Column, Row } from '../../shared/dashboard/dashboard.model';
import { EmptyStateComponent } from '../empty-state/empty.state.component';
import { PaginationComponent } from '../pagination/pagination.component';
import { RowMenuComponent } from '../row-menu/row.menu.component';

/** Searchable, sortable, paged table of records */
@Component({
  selector: 'app-record-table',
  imports: [EmptyStateComponent, PaginationComponent, RowMenuComponent],
  templateUrl: './record.table.component.html',
  styleUrl: './record.table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordTableComponent {
  readonly rows = input.required<Row[]>();
  readonly columns = input.required<Column<any>[]>();
  /** Theme colour of a badge, by dimension id and value */
  readonly colorOf = input.required<(dimension: string, value: string) => string>();

  /** Gives every row a menu to edit or delete its record */
  readonly editable = input(false);
  /** Any value that changes along with the filters, which brings back the first page */
  readonly filter = input<unknown>();
  readonly edit = output<any>();
  readonly remove = output<any>();

  protected readonly search = signal('');
  protected readonly sortId = linkedSignal(() => this.columns()[0].id);
  protected readonly descending = signal(true);
  protected readonly pageSize = signal(20);

  protected readonly visibleColumns = computed(() =>
    this.columns().filter((column) => this.rows().some((row) => !isEmpty(column.value(row.raw)))),
  );

  protected readonly sorted = computed(() => {
    const term = this.search().trim().toLowerCase();
    const columns = this.visibleColumns();
    const rows = this.rows().filter((row) =>
      columns.some((column) => this.text(column, row).toLowerCase().includes(term)),
    );

    const column = columns.find((c) => c.id === this.sortId());
    if (!column) return rows;

    const direction = this.descending() ? -1 : 1;
    return rows
      .map((row) => ({ row, value: column.value(row.raw) }))
      .sort((a, b) => {
        // Empty cells stay at the end whichever way the column is sorted
        if (isEmpty(a.value) || isEmpty(b.value)) {
          return Number(isEmpty(a.value)) - Number(isEmpty(b.value));
        }
        return direction * compare(a.value!, b.value!);
      })
      .map(({ row }) => row);
  });

  /** Survives a reload of the records, so editing one does not lose the place in the table */
  private readonly pickedPage = linkedSignal({
    source: () => [this.filter(), this.search(), this.sortId(), this.descending(), this.pageSize()],
    computation: () => 0,
  });
  protected readonly pageIndex = computed(() =>
    Math.min(this.pickedPage(), Math.max(0, Math.ceil(this.sorted().length / this.pageSize()) - 1)),
  );

  protected readonly page = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.sorted().slice(start, start + this.pageSize());
  });

  protected sortBy(id: string): void {
    if (this.sortId() === id) {
      this.descending.update((descending) => !descending);
    } else {
      this.sortId.set(id);
      this.descending.set(true);
    }
  }

  protected setPage(index: number): void {
    this.pickedPage.set(index);
  }

  protected ariaSort(id: string): string | null {
    if (this.sortId() !== id) return null;
    return this.descending() ? 'descending' : 'ascending';
  }

  protected text(column: Column<any>, row: Row): string {
    const value = column.value(row.raw);
    if (isEmpty(value)) return '';
    return column.format ? column.format(row.raw) : String(value);
  }
}

function isEmpty(value: string | number | null): boolean {
  return value === null || value === '';
}

function compare(a: string | number, b: string | number): number {
  return typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a).localeCompare(String(b));
}
