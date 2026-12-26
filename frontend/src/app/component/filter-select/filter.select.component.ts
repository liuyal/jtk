import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';

/** Dropdown to pick any number of values. Nothing picked means no restriction. */
@Component({
  selector: 'app-filter-select',
  templateUrl: './filter.select.component.html',
  styleUrl: './filter.select.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'closeFromOutside($event)',
    '(keydown.escape)': 'open.set(false)',
  },
})
export class FilterSelectComponent {
  readonly label = input.required<string>();
  readonly options = input.required<{ value: string; count: number }[]>();
  readonly selected = model.required<string[]>();

  protected readonly open = signal(false);
  private readonly element: HTMLElement = inject(ElementRef).nativeElement;

  protected readonly summary = computed(() => {
    const selected = this.selected();
    if (selected.length === 0) return 'All';
    return selected.length === 1 ? selected[0] : `${selected.length} selected`;
  });

  protected toggle(value: string): void {
    this.selected.update((selected) =>
      selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value],
    );
  }

  protected closeFromOutside(event: Event): void {
    // Not `contains`: the clicked node may already have been removed by a re-render
    if (!event.composedPath().includes(this.element)) this.open.set(false);
  }
}
