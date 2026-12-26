import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-stat-tile',
  template: `
    <span class="eyebrow">{{ label() }}</span>
    <strong>{{ value() }}</strong>
    <span class="note">{{ note() }}</span>
    @if (change() !== null) {
      <span class="change {{ tone() }}">
        <i class="fa-solid {{ icon() }}" aria-hidden="true"></i>
        {{ changeText() }}
        <span class="note">{{ changeNote() }}</span>
      </span>
    }
  `,
  styleUrl: './stat.tile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'section' },
})
export class StatTileComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly note = input('');
  /** Change in percent. The badge is left out when null. */
  readonly change = input<number | null>(null);
  readonly changeNote = input('');
  readonly higherIsBetter = input<boolean>();

  private readonly direction = computed(() => Math.sign(Math.round(this.change() ?? 0)));

  protected readonly icon = computed(
    () => ['fa-arrow-trend-down', 'fa-minus', 'fa-arrow-trend-up'][this.direction() + 1],
  );

  protected readonly changeText = computed(
    () => `${this.direction() > 0 ? '+' : ''}${Math.round(this.change() ?? 0)}%`,
  );

  protected readonly tone = computed(() => {
    const better = this.higherIsBetter();
    if (better === undefined || this.direction() === 0) return '';
    return this.direction() > 0 === better ? 'good' : 'bad';
  });
}
