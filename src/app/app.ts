import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationError, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { Sidebar } from './shared/sidebar/sidebar';

/**
 * Root shell: the sidebar plus the routed page.
 * It also catches failed navigations (e.g. sign-in failed because we're offline)
 * so the user sees an error with Retry instead of a blank page.
 */
@Component({
  imports: [RouterOutlet, Sidebar],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly router = inject(Router);

  /** URL of the navigation that failed, or null. */
  protected readonly failedUrl = signal<string | null>(null);

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationStart) this.failedUrl.set(null);
      // After a navigation (not the first page load), move focus to the new
      // page, like a full page load would. Otherwise keyboard and screen-reader
      // users stay on the link they clicked in the sidebar.
      if (e instanceof NavigationEnd) {
        if (this.navigated) setTimeout(() => this.mainElement()?.focus({ preventScroll: false }));
        this.navigated = true;
      }
      if (e instanceof NavigationError) {
        console.error(e.error);
        this.failedUrl.set(e.url);
      }
    });
  }

  private navigated = false;

  private mainElement(): HTMLElement | null {
    return document.getElementById('main');
  }

  /** Skip link: focus <main> without changing the URL (#main would confuse the router). */
  protected focusMain(event: Event): void {
    event.preventDefault();
    this.mainElement()?.focus();
  }

  protected retry(url: string): void {
    void this.router.navigateByUrl(url);
  }
}
