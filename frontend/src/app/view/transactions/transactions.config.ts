import { inject } from '@angular/core';
import { todayIso } from '../../shared/dashboard/dashboard.dates';
import { DashboardConfig } from '../../shared/dashboard/dashboard.model';
import { breakdownLabel } from './transaction-breakdown';
import { formatAmount } from './transaction-format';
import { Transaction, TransactionService, TransactionType } from './transaction.service';

const TYPES: TransactionType[] = ['INCOME', 'EXPENSE', 'REVIEW'];

function toTransaction(
  values: Record<string, string>,
): Omit<Transaction, '_id' | 'created_at' | 'updated_at'> {
  return {
    date: values['date'],
    transaction_type: values['transaction_type'] as TransactionType,
    from_account: values['from_account'] || null,
    to_account: values['to_account'] || null,
    amount: Number(values['amount']),
    category: values['category'],
    subcategory: values['subcategory'] || null,
    note: values['note'],
  };
}

function toForm(transaction: Transaction): Record<string, string> {
  return {
    date: transaction.date,
    transaction_type: transaction.transaction_type,
    from_account: transaction.from_account ?? '',
    to_account: transaction.to_account ?? '',
    amount: String(transaction.amount),
    category: transaction.category,
    subcategory: transaction.subcategory ?? '',
    note: transaction.note,
  };
}

export const TRANSACTIONS_CONFIG: DashboardConfig<Transaction> = {
  noun: { one: 'Transaction', many: 'Transactions' },
  load: () => inject(TransactionService).getForDashboard(),
  editing: {
    fields: [
      { id: 'date', label: 'Date', type: 'date', required: true, initial: () => todayIso() },
      { id: 'transaction_type', label: 'Type', type: 'select', options: TYPES },
      { id: 'amount', label: 'Amount', type: 'number', required: true, min: 0.01 },
      { id: 'from_account', label: 'From account', type: 'text' },
      { id: 'to_account', label: 'To account', type: 'text' },
      { id: 'category', label: 'Category', type: 'text', required: true },
      { id: 'subcategory', label: 'Subcategory', type: 'text' },
      { id: 'note', label: 'Note', type: 'textarea', maxLength: 1000, wide: true },
    ],
    toForm,
    create: (values) => inject(TransactionService).create(toTransaction(values)),
    update: (transaction, values) =>
      inject(TransactionService).update(transaction._id, toTransaction(values)),
    remove: (transaction) => inject(TransactionService).remove(transaction._id),
  },
  date: (transaction) => transaction.date,
  title: (transaction) => transaction.category,
  measures: [
    {
      id: 'expenses',
      label: 'Expenses',
      format: formatAmount,
      higherIsBetter: false,
      value: (transaction) =>
        transaction.transaction_type === 'EXPENSE' ? transaction.amount : null,
    },
    {
      id: 'income',
      label: 'Income',
      format: formatAmount,
      higherIsBetter: true,
      value: (transaction) =>
        transaction.transaction_type === 'INCOME' ? transaction.amount : null,
    },
  ],
  dimensions: [
    {
      id: 'type',
      label: 'Type',
      value: (transaction) => transaction.transaction_type,
      colors: {
        INCOME: '--good',
        EXPENSE: '--accent',
        REVIEW: '--warn',
      },
    },
    {
      id: 'category',
      label: 'Category',
      value: (transaction) => transaction.category,
      emptyLabel: 'Uncategorized',
    },
    {
      id: 'subcategory',
      label: 'Subcategory',
      value: (transaction) => breakdownLabel(transaction, 'subcategory'),
    },
    {
      id: 'account',
      label: 'Account',
      multi: true,
      value: (transaction) =>
        [transaction.from_account, transaction.to_account].filter((account): account is string =>
          Boolean(account),
        ),
    },
  ],
  defaultGroup: 'category',
  columns: [
    { id: 'date', label: 'Date', value: (transaction) => transaction.date },
    {
      id: 'type',
      label: 'Type',
      badge: 'type',
      value: (transaction) => transaction.transaction_type,
    },
    { id: 'from', label: 'From', value: (transaction) => transaction.from_account },
    { id: 'to', label: 'To', value: (transaction) => transaction.to_account },
    { id: 'category', label: 'Category', value: (transaction) => transaction.category },
    { id: 'subcategory', label: 'Subcategory', value: (transaction) => transaction.subcategory },
    {
      id: 'amount',
      label: 'Amount',
      value: (transaction) => transaction.amount,
      format: (transaction) => formatAmount(transaction.amount),
      align: 'right',
    },
    { id: 'note', label: 'Note', value: (transaction) => transaction.note },
  ],
};
