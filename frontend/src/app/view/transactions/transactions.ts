import { ChangeDetectionStrategy, Component } from '@angular/core';
import { EmptyStateComponent } from '../../component/empty-state/empty.state.component';

/** Placeholder until there is transaction data to show */
@Component({
  selector: 'app-transactions',
  imports: [EmptyStateComponent],
  template:
    '<app-empty-state message="The transactions dashboard is coming soon"></app-empty-state>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Transactions {}
