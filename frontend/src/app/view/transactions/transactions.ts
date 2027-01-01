import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Dashboard } from '../../shared/dashboard/dashboard';
import { TransactionFlow } from './transaction-flow';
import { TransactionOverview } from './transaction-overview';
import { TRANSACTIONS_CONFIG } from './transactions.config';

@Component({
  selector: 'app-transactions',
  imports: [Dashboard, TransactionFlow, TransactionOverview],
  template: `
    <app-dashboard
      [config]="config"
      [overview]="overview"
      [extraTab]="cashFlow"
      extraTabLabel="Cash Flow"
      defaultPreset="12m"
    >
      <ng-template
        #overview
        let-records
        let-range="range"
        let-openStart="openStart"
        let-today="today"
      >
        <app-transaction-overview
          [records]="records"
          [range]="range"
          [openStart]="openStart"
          [today]="today"
        ></app-transaction-overview>
      </ng-template>
      <ng-template #cashFlow>
        <app-transaction-flow></app-transaction-flow>
      </ng-template>
    </app-dashboard>
  `,
  styles: ':host { display: block; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Transactions {
  protected readonly config = TRANSACTIONS_CONFIG;
}
