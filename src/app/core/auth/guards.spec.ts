import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap, provideRouter, UrlTree } from '@angular/router';
import { AuthService } from './auth.service';
import { GroupService } from '../groups/group.service';
import { memberGuard } from './guards';

function runMemberGuard(isMember: boolean) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { ensureSession: async () => 'me' } },
      { provide: GroupService, useValue: { isMember: async () => isMember } },
    ],
  });
  const route = { paramMap: convertToParamMap({ id: 'group-1' }) } as ActivatedRouteSnapshot;
  return TestBed.runInInjectionContext(() => memberGuard(route, {} as never));
}

describe('memberGuard', () => {
  it('lets members open the group page', async () => {
    expect(await runMemberGuard(true)).toBe(true);
  });

  it('redirects non-members to the explanation page', async () => {
    const result = await runMemberGuard(false);
    expect(result).toBeInstanceOf(UrlTree);
    expect(String(result)).toBe('/not-a-member');
  });
});
