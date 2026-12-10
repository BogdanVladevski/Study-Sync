import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { GroupService } from '../groups/group.service';

/**
 * Every route needs an identity: make sure an anonymous session exists first.
 * Errors (e.g. offline) propagate as a NavigationError, which the app shell
 * shows with a retry button.
 */
export const sessionGuard: CanActivateFn = async () => {
  await inject(AuthService).ensureSession();
  return true;
};

/**
 * Only members may open /groups/:id. Others are redirected to a page that
 * explains why, instead of seeing an empty or broken group page.
 * This is a UX check only; RLS is what actually protects the data.
 */
export const memberGuard: CanActivateFn = async (route) => {
  // All inject() calls must come before the first `await`: the injection
  // context only exists synchronously, so inject() after it would throw.
  const router = inject(Router);
  const auth = inject(AuthService);
  const groups = inject(GroupService);

  const userId = await auth.ensureSession();
  const groupId = route.paramMap.get('id') ?? '';

  return (await groups.isMember(groupId, userId))
    ? true
    : router.createUrlTree(['/not-a-member']);
};
