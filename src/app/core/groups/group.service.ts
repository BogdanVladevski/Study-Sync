import { Injectable, inject } from '@angular/core';
import { SUPABASE } from '../supabase';

/** Group data access. Grows in the next steps (list, create, join). */
@Injectable({ providedIn: 'root' })
export class GroupService {
  private readonly supabase = inject(SUPABASE);

  /**
   * True if `userId` is a member of `groupId`.
   * RLS only returns member rows of groups I belong to, so for a stranger
   * this query simply finds nothing; it can't leak whether the group exists.
   */
  async isMember(groupId: string, userId: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('members')
      .select('id')
      .eq('group_id', groupId)
      .eq('user_id', userId)
      .maybeSingle();

    // 22P02 = "invalid input syntax for type uuid": a malformed id in the URL
    // can't be a group I'm in, so treat it as "not a member", not a crash.
    if (error?.code === '22P02') return false;
    if (error) throw error;
    return data !== null;
  }
}
