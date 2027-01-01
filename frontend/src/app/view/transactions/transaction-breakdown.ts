import { Transaction } from './transaction.service';

export type TransactionBreakdown = 'category' | 'subcategory';

function escapePart(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\//g, '\\/');
}

export function breakdownLabel(
  transaction: Pick<Transaction, 'category' | 'subcategory'>,
  breakdown: TransactionBreakdown,
): string {
  const category = transaction.category || 'Uncategorized';
  if (breakdown === 'category') return category;

  const subcategory = transaction.subcategory
    ? transaction.subcategory === '(No subcategory)'
      ? '\\(No subcategory)'
      : escapePart(transaction.subcategory)
    : '(No subcategory)';
  return `${escapePart(category)} / ${subcategory}`;
}
