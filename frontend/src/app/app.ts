import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { FooterComponent } from './component/footer/footer';
import { NavbarComponent } from './component/navbar/navbar';
import { SidebarComponent } from './component/sidebar/sidebar';

const SIDEBAR_KEY = 'sidebar-collapsed';
const NARROW_SCREEN = 800;

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, NavbarComponent, SidebarComponent, FooterComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  /** The last choice is remembered. Until there is one, only narrow screens start collapsed. */
  protected readonly sidebarCollapsed = signal(
    (localStorage.getItem(SIDEBAR_KEY) ?? String(window.innerWidth <= NARROW_SCREEN)) === 'true',
  );

  protected toggleSidebar(): void {
    this.sidebarCollapsed.update((collapsed) => !collapsed);
    localStorage.setItem(SIDEBAR_KEY, String(this.sidebarCollapsed()));
  }
}
