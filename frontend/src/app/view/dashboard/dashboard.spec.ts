import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ChartComponent } from '../../component/chart/chart.component';
import { DatasetConfig, EditingConfig } from '../../dashboard/dashboard.model';
import { Dashboard } from './dashboard';

interface Transaction {
  date: string;
  description: string;
  account: string;
  withdrawal: number | null;
  deposit: number | null;
}

const money = (value: number) => `$${value.toFixed(2)}`;

// Nothing like an activity on purpose: the dashboard must not assume what the data is about
const TRANSACTIONS: DatasetConfig<Transaction> = {
  id: 'transactions',
  label: 'Transactions',
  icon: 'fa-coins',
  noun: { one: 'transaction', many: 'transactions' },
  load: () =>
    of([
      {
        date: '2025-01-10',
        description: 'RENT',
        account: 'Chequing',
        withdrawal: 900,
        deposit: null,
      },
      { date: '2025-02-10', description: 'COFFEE', account: 'Card', withdrawal: 5, deposit: null },
    ]),
  date: (t) => t.date,
  title: (t) => t.description,
  measures: [
    { id: 'spent', label: 'Spending', format: money, value: (t) => t.withdrawal },
    { id: 'income', label: 'Income', format: money, value: (t) => t.deposit },
  ],
  dimensions: [{ id: 'account', label: 'Account', value: (t) => t.account }],
  columns: [
    { id: 'date', label: 'Date', value: (t) => t.date },
    { id: 'description', label: 'Description', value: (t) => t.description },
    { id: 'spent', label: 'Spent', value: (t) => t.withdrawal },
    { id: 'income', label: 'Income', value: (t) => t.deposit },
  ],
};

@Component({ selector: 'app-chart', template: '' })
class ChartStub {
  readonly option = input<unknown>();
  readonly label = input<string>();
}

describe('Dashboard', () => {
  let fixture: ComponentFixture<Dashboard>;

  async function render(dataset: DatasetConfig): Promise<HTMLElement> {
    TestBed.overrideComponent(Dashboard, {
      remove: { imports: [ChartComponent] },
      add: { imports: [ChartStub] },
    });
    fixture = TestBed.createComponent(Dashboard);
    fixture.componentRef.setInput('dataset', dataset);
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  async function click(element: HTMLElement, selector: string, text: string): Promise<void> {
    const match = [...element.querySelectorAll<HTMLElement>(selector)].find((candidate) =>
      candidate.textContent!.includes(text),
    );
    match!.click();
    await fixture.whenStable();
  }

  const tile = (element: HTMLElement) => element.querySelector('app-stat-tile strong')!.textContent;

  it('shows a dataset it knows nothing about', async () => {
    const element = await render(TRANSACTIONS);
    expect(tile(element)).toBe('$905.00');
    // Income is left out, as no transaction has any
    const measures = [...element.querySelectorAll('.toolbar option')].map((o) =>
      o.textContent!.trim(),
    );
    expect(measures).toEqual(['Spending', 'Number of transactions']);
  });

  it('applies filters to the statistics and the table', async () => {
    const element = await render(TRANSACTIONS);
    await click(element, 'app-filter-select > button', 'Account');
    await click(element, '.panel label', 'Card');
    expect(tile(element)).toBe('$5.00');

    await click(element, '.tabs button', 'All transactions');
    expect(element.querySelectorAll('tbody tr')).toHaveLength(1);

    await click(element, 'button', 'Reset');
    expect(element.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('sorts the table by a clicked column', async () => {
    const element = await render(TRANSACTIONS);
    await click(element, '.tabs button', 'All transactions');
    const first = () => element.querySelector('tbody tr')!.textContent;
    expect(first()).toContain('COFFEE');
    await click(element, 'th button', 'Spent');
    expect(first()).toContain('RENT');
    await click(element, 'th button', 'Spent');
    expect(first()).toContain('COFFEE');
  });

  it('works without anything to group by', async () => {
    const element = await render({ ...TRANSACTIONS, dimensions: [] });
    expect(tile(element)).toBe('$905.00');
    expect(element.textContent).not.toContain('Group by');
  });

  describe('editing records', () => {
    // jsdom has no modal dialogs
    beforeEach(() => {
      HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.open = true;
      };
    });

    const editing = {
      fields: [
        { id: 'description', label: 'Description', type: 'text', required: true },
        { id: 'account', label: 'Account', type: 'select', options: ['Chequing', 'Card'] },
      ],
      toForm: ({ description, account }) => ({ description, account }),
      create: vi.fn(() => of({})),
      update: vi.fn(() => of({})),
      remove: vi.fn(() => of({})),
    } satisfies EditingConfig<Transaction>;

    const load = vi.fn(TRANSACTIONS.load);
    const editable: DatasetConfig<Transaction> = { ...TRANSACTIONS, load, editing };

    beforeEach(() => vi.clearAllMocks());

    async function openTable(dataset: DatasetConfig): Promise<HTMLElement> {
      const element = await render(dataset);
      await click(element, '.tabs button', 'All transactions');
      return element;
    }

    async function submit(element: HTMLElement, description?: string): Promise<void> {
      if (description) {
        element.querySelector<HTMLInputElement>('dialog input')!.value = description;
      }
      element.querySelector('dialog form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
    }

    it('is only offered by datasets that support it', async () => {
      const element = await openTable(TRANSACTIONS);
      expect(element.querySelector('[aria-label="Add transaction"]')).toBeNull();
      expect(element.querySelector('app-row-menu')).toBeNull();
    });

    it('adds a record, then closes and reloads', async () => {
      const element = await openTable(editable);
      await click(element, '[aria-label="Add transaction"]', '');
      await submit(element, ' LUNCH ');
      expect(editing.create).toHaveBeenCalledWith({ description: 'LUNCH', account: 'Chequing' });
      expect(element.querySelector('dialog')).toBeNull();
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('edits the record of the row, starting from its values', async () => {
      const element = await openTable(editable);
      await click(element, 'app-row-menu .menu button', 'Edit');
      expect(element.querySelector<HTMLInputElement>('dialog input')!.value).toBe('COFFEE');
      await submit(element, 'TEA');
      expect(editing.update).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'COFFEE' }),
        { description: 'TEA', account: 'Card' },
      );
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('deletes only after confirmation', async () => {
      const element = await openTable(editable);
      await click(element, 'app-row-menu .menu button', 'Delete');
      expect(element.querySelector('dialog')!.textContent).toContain('COFFEE, Feb 10, 2025, $5.00');
      expect(editing.remove).not.toHaveBeenCalled();
      await submit(element);
      expect(editing.remove).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'COFFEE' }),
      );
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('stays open with the reason when the server rejects it', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const detail = [{ loc: ['body', 'description'], msg: 'too long' }];
      editing.create.mockReturnValueOnce(throwError(() => ({ error: { detail } })));
      const element = await openTable(editable);
      await click(element, '[aria-label="Add transaction"]', '');
      await submit(element, 'LUNCH');
      expect(element.querySelector('dialog [role=alert]')!.textContent).toBe(
        'description: too long',
      );
      expect(element.querySelector<HTMLInputElement>('dialog input')!.value).toBe('LUNCH');
    });

    it('keeps the page of the table after a change, but not after filtering', async () => {
      const many = Array.from({ length: 45 }, (_, i) => ({
        date: '2025-01-10',
        description: `ITEM ${i}`,
        account: i % 2 ? 'Card' : 'Chequing',
        withdrawal: 1,
        deposit: null,
      }));
      const element = await openTable({ ...editable, load: () => of([...many]) });
      const page = () => element.querySelector('.pagination-pages-btn.active')!.textContent!.trim();

      await click(element, '.pagination-pages-btn', '2');
      await click(element, 'app-row-menu .menu button', 'Edit');
      await submit(element);
      expect(page()).toBe('2');

      await click(element, 'app-filter-select > button', 'Account');
      await click(element, '.panel label', 'Card');
      expect(page()).toBe('1');
    });
  });

  it('offers a retry when loading fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let attempts = 0;
    const element = await render({
      ...TRANSACTIONS,
      load: () => (attempts++ === 0 ? throwError(() => new Error()) : TRANSACTIONS.load()),
    });
    expect(element.textContent).toContain('Could not load transactions');
    await click(element, 'button', 'Try again');
    expect(tile(element)).toBe('$905.00');
  });
});
