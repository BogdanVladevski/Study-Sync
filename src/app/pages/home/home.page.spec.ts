import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { HomePage } from './home.page';
import { GroupService } from '../../core/groups/group.service';
import { GroupSummary } from '../../core/groups/group.model';

const example: GroupSummary = {
  id: 'g1', name: 'Example Group', course: 'Internet Programming', examDate: null, memberCount: 9, isExample: true,
};

function setup(initial: GroupSummary[], openExample: () => Promise<string>, error: string | null = null) {
  const myGroups = signal(initial);
  const fake = {
    myGroups,
    loading: signal(false),
    error: signal(error),
    loadMyGroups: vi.fn(async () => {}),
    openExample: vi.fn(async () => {
      const id = await openExample();
      myGroups.set([example]); // the real service reloads the list
      return id;
    }),
  };
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: GroupService, useValue: fake }] });
  const fixture = TestBed.createComponent(HomePage);
  return { fixture, fake, el: fixture.nativeElement as HTMLElement };
}

/** ngOnInit is async (load, then maybe set up the example): let it finish. */
async function settle(fixture: { whenStable(): Promise<unknown> }) {
  await new Promise((r) => setTimeout(r));
  await fixture.whenStable();
}

describe('HomePage example group', () => {
  it('sets up an example group on the first visit and explains it', async () => {
    const { fixture, fake, el } = setup([], async () => 'g1');
    await settle(fixture);

    expect(fake.openExample).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Example Group');
    expect(el.querySelector('.example-hint')!.textContent).toContain('eight made-up classmates');
    expect(el.querySelector('.pill--example')).not.toBeNull();
  });

  it("doesn't add an example group for someone who already has groups", async () => {
    const real: GroupSummary = { id: 'g2', name: 'Algorithms', course: '', examDate: null, memberCount: 3 };
    const { fixture, fake, el } = setup([real], async () => 'g1');
    await settle(fixture);

    expect(fake.openExample).not.toHaveBeenCalled();
    expect(el.querySelector('.example-hint')).toBeNull();
  });

  it("doesn't try when loading the groups failed (it can't know they have none)", async () => {
    const { fixture, fake } = setup([], async () => 'g1', "Couldn't load your groups.");
    await settle(fixture);
    expect(fake.openExample).not.toHaveBeenCalled();
  });

  it('shows an error with a retry button if setting it up fails', async () => {
    const { fixture, el } = setup([], async () => {
      throw new Error('offline');
    });
    await settle(fixture);

    const alert = el.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("Couldn't set up the example group");
    expect(alert.querySelector('button')!.textContent).toContain('Try again');
  });
});
