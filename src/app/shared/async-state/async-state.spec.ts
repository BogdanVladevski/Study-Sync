import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AsyncState } from './async-state';

/** Host so we can test content projection and the retry output together. */
@Component({
  imports: [AsyncState],
  template: `
    <app-async-state [loading]="loading()" [error]="error()" [empty]="empty()"
                     emptyText="No groups" (retry)="retries = retries + 1">
      <p class="content">real content</p>
    </app-async-state>
  `,
})
class Host {
  loading = signal(false);
  error = signal<string | null>(null);
  empty = signal(false);
  retries = 0;
}

async function render(state: Partial<{ loading: boolean; error: string | null; empty: boolean }>) {
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  if (state.loading !== undefined) host.loading.set(state.loading);
  if (state.error !== undefined) host.error.set(state.error);
  if (state.empty !== undefined) host.empty.set(state.empty);
  await fixture.whenStable();
  return { fixture, host, el: fixture.nativeElement as HTMLElement };
}

describe('AsyncState', () => {
  it('shows a polite status message while loading, not the content', async () => {
    const { el } = await render({ loading: true });
    expect(el.querySelector('[role=status]')?.textContent).toContain('Loading');
    expect(el.querySelector('.content')).toBeNull();
  });

  it('shows the error with a Retry button that emits retry', async () => {
    const { el, host } = await render({ error: 'Network down', loading: true });
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Network down');

    el.querySelector('button')!.click();
    expect(host.retries).toBe(1);
  });

  it('shows the empty text when there is nothing to show', async () => {
    const { el } = await render({ empty: true });
    expect(el.textContent).toContain('No groups');
    expect(el.querySelector('.content')).toBeNull();
  });

  it('projects the content when loaded and not empty', async () => {
    const { el } = await render({});
    expect(el.querySelector('.content')?.textContent).toBe('real content');
  });
});
