import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { DASHBOARDS } from './view/dashboards';

describe('App', () => {
  let fixture: ComponentFixture<App>;
  let element: HTMLElement;

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(App);
    element = fixture.nativeElement;
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('links every dashboard in the sidebar, also when collapsed', async () => {
    const links = () => [...element.querySelectorAll('nav a')].map((a) => a.getAttribute('href'));
    const expected = DASHBOARDS.map(({ id }) => `/${id}`);

    await render();
    expect(links()).toEqual(expected);
    element.querySelector<HTMLElement>('.collapse-btn')!.click();
    await fixture.whenStable();
    expect(links()).toEqual(expected);
    expect(element.querySelector('nav')!.textContent!.trim()).toBe('');
  });

  it('remembers whether the sidebar is collapsed', async () => {
    const expanded = () =>
      element.querySelector('.collapse-btn')!.getAttribute('aria-expanded') === 'true';

    await render();
    const initial = expanded();
    element.querySelector<HTMLElement>('.collapse-btn')!.click();
    await render();
    expect(expanded()).toBe(!initial);
  });
});
