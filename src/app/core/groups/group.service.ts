import { Injectable, inject, signal } from '@angular/core';
import { SUPABASE } from '../supabase';
import { GroupDetails, GroupSummary, InvalidInviteError, NewGroup } from './group.model';

/** Shape of a row from the "my groups" query below. */
interface GroupRow {
  id: string;
  name: string;
  course: string;
  exam_date: string | null;
  members: { count: number }[];
  is_example: boolean;
}

/**
 * Group data access and the "my groups" state.
 * State is plain signals: one list, a loading flag and an error message. Small
 * enough that a store library (NgRx) would add ceremony without benefit.
 */
@Injectable({ providedIn: 'root' })
export class GroupService {
  private readonly supabase = inject(SUPABASE);

  private readonly _myGroups = signal<GroupSummary[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly myGroups = this._myGroups.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  /**
   * Loads the groups I'm in. There's no "where user_id = me" filter: RLS
   * only returns groups I'm a member (or creator) of, so a plain select is enough.
   */
  async loadMyGroups(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);

    const { data, error } = await this.supabase
      .from('groups')
      // members(count): PostgREST counts the related member rows per group.
      .select('id, name, course, exam_date, is_example, members(count)')
      .order('exam_date', { ascending: true, nullsFirst: false })
      .returns<GroupRow[]>();

    if (error) {
      this._error.set("Couldn't load your groups.");
    } else {
      this._myGroups.set(
        data.map((g) => ({
          id: g.id,
          name: g.name,
          course: g.course,
          examDate: g.exam_date,
          memberCount: g.members[0]?.count ?? 0,
          isExample: g.is_example,
        })),
      );
    }
    this._loading.set(false);
  }

  /** Creates a group and joins it as the first member; returns the new group id. */
  async create(group: NewGroup): Promise<string> {
    const { data, error } = await this.supabase.rpc('create_group', {
      p_name: group.name,
      p_course: group.course,
      p_exam_date: group.examDate,
      p_display_name: group.displayName,
    });
    if (error) throw error;
    void this.loadMyGroups(); // so the sidebar lists the new group
    return data as string;
  }

  /**
   * My own "Example Group" with made-up members, so a first-time visitor can
   * try everything without gathering a real group first. Created on the first
   * call; later calls return the same group (the database makes sure of that).
   * The server can't know my time zone, so I send my local Monday and zone.
   */
  async openExample(displayName: string, weekStart: string): Promise<string> {
    const { data, error } = await this.supabase.rpc('create_example_group', {
      p_display_name: displayName,
      p_week_start: weekStart,
      p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    if (error) throw error;
    void this.loadMyGroups();
    return data as string;
  }

  /**
   * Joins the group with this invite code under `displayName`; returns its id.
   * Goes through the join_group() RPC because, before joining, RLS hides the
   * group and forbids inserting my member row directly.
   */
  async join(inviteCode: string, displayName: string): Promise<string> {
    const { data, error } = await this.supabase.rpc('join_group', {
      p_invite_code: inviteCode,
      p_display_name: displayName,
    });
    // P0002 is the error code join_group() raises for an unknown code.
    if (error?.code === 'P0002') throw new InvalidInviteError();
    if (error) throw error;
    void this.loadMyGroups(); // so the sidebar lists the joined group
    return data as string;
  }

  /** Loads one group's details (only works for members, enforced by RLS). */
  async getGroup(id: string): Promise<GroupDetails> {
    const { data, error } = await this.supabase
      .from('groups')
      .select('id, name, course, exam_date, invite_code, is_example')
      .eq('id', id)
      .single();
    if (error) throw error;
    return {
      id: data.id,
      name: data.name,
      course: data.course,
      examDate: data.exam_date,
      inviteCode: data.invite_code,
      isExample: data.is_example,
    };
  }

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
