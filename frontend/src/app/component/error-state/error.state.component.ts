import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-error-state',
  template: `
    <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
    <p role="alert">{{ message() }}</p>
    <ng-content />
  `,
  styleUrl: './error.state.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErrorStateComponent {
  readonly message = input.required<string>();
}
