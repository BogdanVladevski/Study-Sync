import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { App } from './app';
import { AuthService } from './core/auth/auth.service';
import { GroupService } from './core/groups/group.service';
import { GroupSummary } from './core/groups/group.model';

async function render(userId: string | null, groups: GroupSummary[] = []) {
  const loadMyGroups = vi.fn(async () => undefined);
  await TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { userId: signal(userId) } },
      { provide: GroupService, useValue: { myGroups: signal(groups), error: signal(null), loadMyGroups } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  return { el: fixture.nativeElement as HTMLElement, loadMyGroups };
}

describe('App shell', () => {
  it('has a main navigation with a home link, and a main landmark for pages', async () => {
    const { el } = await render(null);

    const nav = el.querySelector('nav[aria-label="Main"]')!;
    const home = nav.querySelector('a.brand');
    expect(home?.textContent?.trim()).toBe('Study Sync');
    expect(home?.getAttribute('href')).toBe('/');
    expect(el.querySelector('main router-outlet')).not.toBeNull();
  });

  it('offers a skip link to the main content as the first focusable element', async () => {
    const { el } = await render(null);
    const first = el.querySelector('a, button');
    expect(first?.textContent).toBe('Skip to content');
    expect(el.querySelector('main')?.id).toBe('main');
  });

  it('waits for sign-in before loading groups (the anon role cannot read them)', async () => {
    expect((await render(null)).loadMyGroups).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    expect((await render('user-1')).loadMyGroups).toHaveBeenCalled();
  });

  it('links to each of my groups', async () => {
    const { el } = await render('user-1', [
      { id: 'g1', name: 'Algorithms', course: '', examDate: null, memberCount: 2 },
    ]);
    const link = el.querySelector<HTMLAnchorElement>('a[href="/groups/g1"]');
    expect(link?.textContent).toContain('Algorithms');
  });
});
