import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

const MENU_HEIGHT = 90;

let menus = 0;

/**
 * Three dots that open a menu to edit or delete a row.
 *
 * The menu is a native popover: it opens above everything, so a scrolling table cannot cut it off, and
 * the browser closes it on Escape or a click elsewhere.
 */
@Component({
  selector: 'app-row-menu',
  templateUrl: './row.menu.component.html',
  styleUrl: './row.menu.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RowMenuComponent {
  /** Names the row for screen readers */
  readonly label = input.required<string>();
  readonly edit = output<void>();
  readonly remove = output<void>();

  protected readonly id = `row-menu-${menus++}`;
  private readonly button = viewChild.required<ElementRef<HTMLElement>>('button');

  /** Puts the menu under the button, or above it at the bottom of the window */
  protected place(event: Event): void {
    if ((event as ToggleEvent).newState !== 'open') return;
    const menu = event.target as HTMLElement;
    const { top, bottom, right } = this.button().nativeElement.getBoundingClientRect();
    const above = window.innerHeight - bottom < MENU_HEIGHT;

    menu.style.right = `${document.documentElement.clientWidth - right}px`;
    menu.style.top = above ? 'auto' : `${bottom + 4}px`;
    menu.style.bottom = above ? `${window.innerHeight - top + 4}px` : 'auto';

    // It would stay behind when the row scrolls away
    document.addEventListener('scroll', () => menu.hidePopover(), { capture: true, once: true });
  }
}
