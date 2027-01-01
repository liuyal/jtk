import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, reduce } from 'rxjs';
import { environment } from '../../../environments/environment';

export type TransactionType = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'REVIEW';

export interface Transaction {
  _id: string;
  date: string;
  transaction_type: TransactionType;
  from_account: string | null;
  to_account: string | null;
  amount: number;
  category: string;
  subcategory: string | null;
  note: string;
  created_at: string;
  updated_at: string;
}

export type NewTransaction = Omit<Transaction, '_id' | 'created_at' | 'updated_at'>;

interface TransactionList {
  count: number;
  transactions: Transaction[];
}

@Injectable({ providedIn: 'root' })
export class TransactionService {
  static readonly PAGE_SIZE = 1000;

  private readonly http = inject(HttpClient);
  private readonly url = `${environment.host}/api/${environment.apiVersion}/transactions`;

  create(transaction: NewTransaction): Observable<Transaction> {
    return this.http.post<Transaction>(this.url, transaction);
  }

  update(id: string, changes: Partial<NewTransaction>): Observable<Transaction> {
    return this.http.patch<Transaction>(`${this.url}/${id}`, changes);
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }

  getForDashboard(): Observable<Transaction[]> {
    const limit = TransactionService.PAGE_SIZE;
    const page = (skip: number) =>
      this.http.get<TransactionList>(this.url, { params: { limit, skip } });

    return page(0).pipe(
      expand(({ transactions }, index) =>
        transactions.length < limit ? EMPTY : page((index + 1) * limit),
      ),
      reduce(
        (all, { transactions }) =>
          all.concat(
            transactions.filter((transaction) => transaction.transaction_type !== 'TRANSFER'),
          ),
        [] as Transaction[],
      ),
    );
  }
}
