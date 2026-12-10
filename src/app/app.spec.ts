import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App shell', () => {
  it('renders a home link and a main landmark for routed pages', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const home = el.querySelector('header a');
    expect(home?.textContent?.trim()).toBe('Study Sync');
    expect(home?.getAttribute('href')).toBe('/');
    expect(el.querySelector('main router-outlet')).not.toBeNull();
  });
});
