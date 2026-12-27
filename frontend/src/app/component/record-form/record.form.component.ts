import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Observable } from 'rxjs';
import { FormField } from '../../shared/dashboard/dashboard.model';
import { ModalComponent } from '../modal/modal.component';

/** Popup to add or edit a record */
@Component({
  selector: 'app-record-form',
  imports: [ModalComponent],
  templateUrl: './record.form.component.html',
  styleUrl: './record.form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordFormComponent {
  readonly heading = input.required<string>();
  readonly fields = input.required<FormField[]>();
  /** Texts of the record being edited, by field id. Null for a new one. */
  readonly record = input.required<Record<string, string> | null>();
  /** Receives the trimmed text of every field by id */
  readonly save = input.required<(values: Record<string, string>) => Observable<unknown>>();
  readonly saved = output<void>();
  readonly closed = output<void>();

  protected readonly initial = computed(() => {
    const record = this.record();
    return Object.fromEntries(
      this.fields().map((field) => [
        field.id,
        (record ? record[field.id] : field.initial?.()) ?? '',
      ]),
    );
  });

  protected readonly submit = (data: FormData) =>
    this.save()(
      Object.fromEntries(this.fields().map(({ id }) => [id, String(data.get(id) ?? '').trim()])),
    );
}
