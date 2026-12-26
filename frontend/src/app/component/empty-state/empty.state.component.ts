import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  template: `
    <i class="fa-solid fa-inbox" aria-hidden="true"></i>
    <p>{{ message() }}</p>
    <ng-content />
  `,
  styleUrl: './empty.state.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyStateComponent {
  readonly message = input.required<string>();
}
