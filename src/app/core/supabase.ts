import { InjectionToken } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

/**
 * The single Supabase client for the app, provided via DI so services can be
 * tested with a fake client instead of hitting the network.
 * `persistSession` (the default) keeps the anonymous user in localStorage,
 * which is what ties a member's identity to this browser.
 */
export const SUPABASE = new InjectionToken<SupabaseClient>('SUPABASE', {
  providedIn: 'root',
  factory: () => {
    if (!environment.supabaseUrl || !environment.supabaseAnonKey) {
      throw new Error('Supabase is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY.');
    }
    return createClient(environment.supabaseUrl, environment.supabaseAnonKey);
  },
});
