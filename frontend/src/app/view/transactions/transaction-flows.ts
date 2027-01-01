import { Transaction } from './transaction.service';
import { breakdownLabel, TransactionBreakdown } from './transaction-breakdown';

export interface TransactionFlow {
  source: string;
  target: string;
  value: number;
}

/** Returns acyclic account-to-category flows suitable for a Sankey layout. */
export function transactionFlows(
  transactions: Transaction[],
  breakdown: TransactionBreakdown,
): TransactionFlow[] {
  const totals = new Map<string, TransactionFlow>();
  const categories = {
    INCOME: new Map<string, number>(),
    EXPENSE: new Map<string, number>(),
  };

  for (const transaction of transactions) {
    const type = transaction.transaction_type;
    if (
      (type !== 'INCOME' && type !== 'EXPENSE') ||
      !Number.isFinite(transaction.amount) ||
      transaction.amount <= 0
    ) {
      continue;
    }
    const category = breakdownLabel(transaction, breakdown);
    const direction = categories[type];
    direction.set(category, (direction.get(category) ?? 0) + transaction.amount);
  }

  const topCategories = (totals: Map<string, number>) =>
    new Set(
      [...totals]
        .sort(([a, aTotal], [b, bTotal]) => bTotal - aTotal || a.localeCompare(b))
        .slice(0, 7)
        .map(([category]) => category),
    );
  const top = {
    INCOME: topCategories(categories.INCOME),
    EXPENSE: topCategories(categories.EXPENSE),
  };
  const otherLabel = (totals: Map<string, number>) => {
    let label = breakdown === 'category' ? 'Other categories' : 'Other subcategories';
    while (totals.has(label)) label += ' (grouped)';
    return label;
  };
  const other = {
    INCOME: otherLabel(categories.INCOME),
    EXPENSE: otherLabel(categories.EXPENSE),
  };

  for (const transaction of transactions) {
    if (!Number.isFinite(transaction.amount) || transaction.amount <= 0) continue;
    const type = transaction.transaction_type;
    if (type !== 'INCOME' && type !== 'EXPENSE') continue;
    const rawCategory = breakdownLabel(transaction, breakdown);
    const category = top[type].has(rawCategory) ? rawCategory : other[type];
    const accountFrom = transaction.from_account || 'Unassigned account';
    const accountTo = transaction.to_account || 'Unassigned account';
    const source = type === 'INCOME' ? `Income · ${category}` : `Account · ${accountFrom}`;
    const target = type === 'INCOME' ? `Account · ${accountTo}` : `Expense · ${category}`;

    const key = JSON.stringify([source, target]);
    const existing = totals.get(key);
    if (existing) existing.value += transaction.amount;
    else totals.set(key, { source, target, value: transaction.amount });
  }

  return [...totals.values()];
}
