import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
  runInInjectionContext,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CreateConfig } from '../../dashboard/dashboard.model';

/** Popup to add a record. It opens when rendered, so render it only while it is needed. */
@Component({
  selector: 'app-record-form',
  templateUrl: './record.form.component.html',
  styleUrl: './record.form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordFormComponent {
  readonly heading = input.required<string>();
  readonly config = input.required<CreateConfig>();
  readonly saved = output<void>();
  readonly closed = output<void>();

  protected readonly saving = signal(false);
  protected readonly error = signal('');

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  /** The browser only submits once the constraints of every field are met */
  protected submit(event: Event): void {
    event.preventDefault();
    if (this.saving()) return;

    const data = new FormData(event.target as HTMLFormElement);
    const values = Object.fromEntries(
      this.config().fields.map(({ id }) => [id, String(data.get(id) ?? '').trim()]),
    );

    this.saving.set(true);
    this.error.set('');
    runInInjectionContext(this.injector, () => this.config().save(values))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.saved.emit(),
        error: (error) => {
          console.error('Could not save:', error);
          this.error.set(reason(error));
          this.saving.set(false);
        },
      });
  }

  /** Escape must not hide the outcome of a save that is still running */
  protected cancel(event: Event): void {
    if (this.saving()) event.preventDefault();
  }
}

/** FastAPI explains rejections in `detail`, as a text or as a list of field errors */
function reason(error: any): string {
  const detail = error?.error?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map(({ loc, msg }) => `${loc?.at(-1)}: ${msg}`).join('. ');
  }
  return 'Could not save. Check that the server is running and try again.';
}
