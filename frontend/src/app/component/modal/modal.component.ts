import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';

/**
 * Popup around projected content with one action to confirm or cancel. It stays open with the reason
 * when the action fails. It opens when rendered, so render it only while it is needed.
 */
@Component({
  selector: 'app-modal',
  templateUrl: './modal.component.html',
  styleUrl: './modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalComponent {
  readonly heading = input.required<string>();
  readonly actionLabel = input.required<string>();
  /** Receives the values of all named inputs in the content */
  readonly action = input.required<(data: FormData) => Observable<unknown>>();
  readonly done = output<void>();
  readonly closed = output<void>();

  protected readonly busy = signal(false);
  protected readonly error = signal('');

  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  /** The browser only submits once the constraints of every input are met */
  protected submit(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;

    this.busy.set(true);
    this.error.set('');
    this.action()(new FormData(event.target as HTMLFormElement))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.done.emit(),
        error: (error) => {
          console.error(`${this.heading()} failed:`, error);
          this.error.set(reason(error));
          this.busy.set(false);
        },
      });
  }

  /** Escape must not hide the outcome of an action that is still running */
  protected cancel(event: Event): void {
    if (this.busy()) event.preventDefault();
  }
}

/** FastAPI explains rejections in `detail`, as a text or as a list of field errors */
function reason(error: any): string {
  if (error instanceof Error) return error.message;
  const detail = error?.error?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map(({ loc, msg }) => `${loc?.at(-1)}: ${msg}`).join('. ');
  }
  return 'That did not work. Check that the server is running and try again.';
}
