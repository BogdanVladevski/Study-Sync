import { Injectable, inject, signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { SUPABASE } from '../supabase';
import { NewSession, Session } from './session.model';

interface SessionRow {
  id: string;
  group_id: string;
  start_time: string;
  duration_minutes: number;
  topic: string;
  location: string;
  created_by: string;
}

const COLUMNS = 'id, group_id, start_time, duration_minutes, topic, location, created_by';

function toSession(r: SessionRow): Session {
  return {
    id: r.id,
    groupId: r.group_id,
    startTime: r.start_time,
    durationMinutes: r.duration_minutes,
    topic: r.topic,
    location: r.location,
    createdBy: r.created_by,
  };
}

/** Upcoming sessions of the open group, plus create/get/delete. */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly supabase = inject(SUPABASE);

  private readonly _upcoming = signal<Session[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly upcoming = this._upcoming.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  private groupId = '';
  private channel: RealtimeChannel | null = null;

  /**
   * Live updates of this group's sessions. Any change simply reloads the list:
   * sessions change rarely and the list is short. Returns an unsubscribe function.
   */
  watch(groupId: string): () => void {
    this.unwatch();
    const channel = this.supabase
      .channel(`group-${groupId}-sessions`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions', filter: `group_id=eq.${groupId}` },
        () => void this.loadUpcoming(groupId),
      )
      .subscribe();
    this.channel = channel;
    return () => this.unwatch();
  }

  private unwatch(): void {
    if (this.channel) void this.supabase.removeChannel(this.channel);
    this.channel = null;
  }

  /** Sessions that haven't ended yet, soonest first. */
  async loadUpcoming(groupId: string): Promise<void> {
    this.groupId = groupId;
    this._loading.set(true);
    this._error.set(null);
    // Filter by start time up to the longest session ago (8 h), then drop
    // the ones that already ended, so a session in progress still shows.
    const since = new Date(Date.now() - 8 * 3_600_000).toISOString();
    const { data, error } = await this.supabase
      .from('sessions')
      .select(COLUMNS)
      .eq('group_id', groupId)
      .gte('start_time', since)
      .order('start_time')
      .returns<SessionRow[]>();

    if (groupId !== this.groupId) return; // a different group was opened meanwhile
    if (error) {
      this._error.set("Couldn't load sessions.");
    } else {
      const now = Date.now();
      this._upcoming.set(
        data.map(toSession).filter((s) => new Date(s.startTime).getTime() + s.durationMinutes * 60_000 > now),
      );
    }
    this._loading.set(false);
  }

  async create(session: NewSession): Promise<Session> {
    const { data, error } = await this.supabase
      .from('sessions')
      .insert({
        group_id: session.groupId,
        // toISOString converts the local time the user picked into UTC, so
        // members in another time zone see the same moment.
        start_time: session.start.toISOString(),
        duration_minutes: session.durationMinutes,
        topic: session.topic,
        location: session.location,
      })
      .select(COLUMNS)
      .single<SessionRow>();
    if (error) throw error;
    const created = toSession(data);
    if (created.groupId === this.groupId) {
      this._upcoming.update((list) =>
        [...list, created].sort((a, b) => a.startTime.localeCompare(b.startTime)),
      );
    }
    return created;
  }

  async get(id: string): Promise<Session> {
    const { data, error } = await this.supabase.from('sessions').select(COLUMNS).eq('id', id).single<SessionRow>();
    if (error) throw error;
    return toSession(data);
  }

  /** Only the creator can delete (enforced by RLS: others delete 0 rows). */
  async delete(id: string): Promise<void> {
    const { error, count } = await this.supabase.from('sessions').delete({ count: 'exact' }).eq('id', id);
    if (error) throw error;
    if (count === 0) throw new Error('Not allowed to delete this session');
    this._upcoming.update((list) => list.filter((s) => s.id !== id));
  }
}
