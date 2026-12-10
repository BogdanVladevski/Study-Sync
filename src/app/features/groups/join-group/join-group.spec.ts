import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { JoinGroup } from './join-group';
import { GroupService } from '../../../core/groups/group.service';
import { InvalidInviteError } from '../../../core/groups/group.model';

async function setup(join: (code: string, name: string) => Promise<string>) {
  const groups = { join: vi.fn(join) };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: GroupService, useValue: groups }],
  });
  const router = TestBed.inject(Router);
  const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(JoinGroup);
  fixture.componentRef.setInput('inviteCode', 'ABC123DEF0');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;

  const submit = async (name: string) => {
    const input = el.querySelector('input')!;
    input.value = name;
    input.dispatchEvent(new Event('input'));
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { el, groups, navigate, submit };
}

describe('JoinGroup', () => {
  it('joins with the code from the URL and the trimmed name, then opens the group', async () => {
    const { groups, navigate, submit } = await setup(async () => 'group-1');

    await submit('  Bogdan  ');

    expect(groups.join).toHaveBeenCalledWith('ABC123DEF0', 'Bogdan');
    expect(navigate).toHaveBeenCalledWith(['/groups', 'group-1'], { replaceUrl: true });
  });

  it('does not call the server when the name is only spaces', async () => {
    const { groups, el, submit } = await setup(async () => 'group-1');

    await submit('   ');

    expect(groups.join).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Enter your name');
  });

  it('explains an invalid invite code', async () => {
    const { el, navigate, submit } = await setup(async () => {
      throw new InvalidInviteError();
    });

    await submit('Bogdan');

    expect(el.querySelector('[role=alert]')?.textContent).toContain("isn't valid");
    expect(navigate).not.toHaveBeenCalled();
  });
});
