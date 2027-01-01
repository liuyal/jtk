import { ChangeDetectionStrategy, Component } from '@angular/core';
import { EmptyStateComponent } from '../../component/empty-state/empty.state.component';

@Component({
  selector: 'app-compass',
  imports: [EmptyStateComponent],
  template: `
    <section class="section">
      <h1>Compass</h1>
      <app-empty-state message="This dashboard is a work in progress."></app-empty-state>
    </section>
  `,
  styles: ':host { display: block; padding: 15px 20px; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Compass {}
