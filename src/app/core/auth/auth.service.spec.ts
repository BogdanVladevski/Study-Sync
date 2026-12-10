import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { SUPABASE } from '../supabase';
import { AuthService } from './auth.service';

/** Minimal fake of the supabase.auth API that AuthService uses. */
function fakeSupabase(existingUserId: string | null) {
  const auth = {
    getSession: vi.fn(async () => ({
      data: { session: existingUserId ? { user: { id: existingUserId } } : null },
      error: null,
    })),
    signInAnonymously: vi.fn(async () => ({ data: { user: { id: 'new-user' } }, error: null })),
    onAuthStateChange: vi.fn(),
  };
  return { auth };
}

function setup(existingUserId: string | null) {
  const supabase = fakeSupabase(existingUserId);
  TestBed.configureTestingModule({ providers: [{ provide: SUPABASE, useValue: supabase }] });
  return { service: TestBed.inject(AuthService), auth: supabase.auth };
}

describe('AuthService', () => {
  it('reuses an existing session instead of creating a new user', async () => {
    const { service, auth } = setup('existing-user');

    expect(await service.ensureSession()).toBe('existing-user');
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(service.userId()).toBe('existing-user');
  });

  it('signs in anonymously on the first visit', async () => {
    const { service, auth } = setup(null);

    expect(await service.ensureSession()).toBe('new-user');
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('creates only one anonymous user when called concurrently', async () => {
    const { service, auth } = setup(null);

    await Promise.all([service.ensureSession(), service.ensureSession()]);
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('can retry after a failed sign-in', async () => {
    const { service, auth } = setup(null);
    auth.signInAnonymously.mockResolvedValueOnce({
      data: { user: null },
      error: new Error('offline'),
    } as never);

    await expect(service.ensureSession()).rejects.toThrow('offline');
    expect(await service.ensureSession()).toBe('new-user');
  });
});
