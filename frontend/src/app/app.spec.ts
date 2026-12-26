import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { DATASETS } from './datasets';

describe('App', () => {
  it('links every dataset in the navbar', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    const links = [...fixture.nativeElement.querySelectorAll('nav a')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toEqual(expect.arrayContaining(DATASETS.map(({ id }) => `/${id}`)));
  });
});
