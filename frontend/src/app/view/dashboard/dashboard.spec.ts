import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ChartComponent } from '../../component/chart/chart.component';
import { CreateConfig, DatasetConfig } from '../../dashboard/dashboard.model';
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

  describe('adding a record', () => {
    // jsdom has no modal dialogs
    beforeEach(() => {
      HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.open = true;
      };
    });

    const withCreate = (save: CreateConfig['save']): DatasetConfig => ({
      ...TRANSACTIONS,
      create: {
        save,
        fields: [
          { id: 'description', label: 'Description', type: 'text', required: true },
          { id: 'account', label: 'Account', type: 'select', options: ['Chequing', 'Card'] },
        ],
      },
    });

    async function fillIn(element: HTMLElement): Promise<void> {
      await click(element, '.tabs button', 'All transactions');
      element.querySelector<HTMLElement>('[aria-label="Add transaction"]')!.click();
      await fixture.whenStable();
      element.querySelector<HTMLInputElement>('dialog input')!.value = ' LUNCH ';
      element.querySelector('dialog form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
    }

    it('is only offered by datasets that support it', async () => {
      const element = await render(TRANSACTIONS);
      await click(element, '.tabs button', 'All transactions');
      expect(element.querySelector('[aria-label="Add transaction"]')).toBeNull();
    });

    it('saves the entered values, then closes and reloads', async () => {
      const save = vi.fn(() => of({}));
      const load = vi.fn(TRANSACTIONS.load);
      const element = await render({ ...withCreate(save), load });
      await fillIn(element);
      expect(save).toHaveBeenCalledWith({ description: 'LUNCH', account: 'Chequing' });
      expect(element.querySelector('dialog')).toBeNull();
      expect(load).toHaveBeenCalledTimes(2);
    });

    it('stays open with the reason when the server rejects it', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const detail = [{ loc: ['body', 'description'], msg: 'too long' }];
      const element = await render(withCreate(() => throwError(() => ({ error: { detail } }))));
      await fillIn(element);
      expect(element.querySelector('dialog [role=alert]')!.textContent).toBe(
        'description: too long',
      );
      expect(element.querySelector<HTMLInputElement>('dialog input')!.value).toBe(' LUNCH ');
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
