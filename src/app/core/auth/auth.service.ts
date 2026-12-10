import { Injectable, inject, signal } from '@angular/core';
import { SUPABASE } from '../supabase';

/**
 * Owns the anonymous identity of this browser.
 *
 * Every visitor is a Supabase *anonymous* user: no email or password, but a
 * real auth.uid() that RLS policies use. supabase-js keeps the session in
 * localStorage, so the same browser stays the same user across reloads.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SUPABASE);

  private readonly _userId = signal<string | null>(null);
  /** Current auth user id, or null before the session is ready. */
  readonly userId = this._userId.asReadonly();

  /**
   * Shared in-flight promise. Several guards can run during one navigation;
   * without this, two of them could each see "no session" and create two
   * different anonymous users.
   */
  private pending: Promise<string> | null = null;

  constructor() {
    // Keep the signal in sync if the session changes elsewhere (e.g. another tab).
    this.supabase.auth.onAuthStateChange((_event, session) => {
      this._userId.set(session?.user.id ?? null);
    });
  }

  /** Resolves with the user id, signing in anonymously on the first visit. */
  ensureSession(): Promise<string> {
    this.pending ??= this.loadOrSignIn().catch((err: unknown) => {
      this.pending = null; // allow a retry after a network error
      throw err;
    });
    return this.pending;
  }

  private async loadOrSignIn(): Promise<string> {
    const { data, error } = await this.supabase.auth.getSession();
    if (error) throw error;

    let userId = data.session?.user.id;
    if (!userId) {
      const signIn = await this.supabase.auth.signInAnonymously();
      if (signIn.error) throw signIn.error;
      userId = signIn.data.user?.id;
      if (!userId) throw new Error('Anonymous sign-in returned no user');
    }

    this._userId.set(userId);
    return userId;
  }
}
