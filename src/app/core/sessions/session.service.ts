import { Injectable, inject, signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { SUPABASE } from '../supabase';
import { NewSession, Session } from './session.model';
import { RsvpStatus } from './rsvp';

interface SessionRow {
  id: string;
  group_id: string;
  start_time: string;
  duration_minutes: number;
  topic: string;
  location: string;
  created_by: string;
  rsvps?: { member_id: string; status: RsvpStatus }[];
}

// `rsvps(...)` embeds each session's answers in the same request (PostgREST
// follows the rsvps.session_id foreign key). RLS applies to the embedded rows too.
const COLUMNS = 'id, group_id, start_time, duration_minutes, topic, location, created_by, rsvps(member_id, status)';

function toSession(r: SessionRow): Session {
  return {
    id: r.id,
    groupId: r.group_id,
    startTime: r.start_time,
    durationMinutes: r.duration_minutes,
    topic: r.topic,
    location: r.location,
    createdBy: r.created_by,
    rsvps: (r.rsvps ?? []).map((x) => ({ memberId: x.member_id, status: x.status })),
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
      // rsvps has no group_id to filter on, so listen to all RSVP changes:
      // RLS means we only receive those of our own groups. A reload is cheap.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rsvps' }, () => void this.loadUpcoming(groupId))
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
    let created = toSession(data);
    // Whoever schedules a session is going. If this fails the session still
    // exists and they can answer on its page, so don't fail the whole create.
    try {
      await this.setRsvp(created.id, 'going');
      created = { ...created, rsvps: (await this.get(created.id)).rsvps };
    } catch {
      /* keep the session without an answer */
    }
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

  /**
   * Set my answer for a session. The database function finds my member row
   * from auth.uid(), so nobody can answer for someone else (RLS too).
   */
  async setRsvp(sessionId: string, status: RsvpStatus): Promise<void> {
    const { error } = await this.supabase.rpc('set_rsvp', { p_session_id: sessionId, p_status: status });
    if (error) throw error;
  }

  /** Live updates of one session's answers. Returns an unsubscribe function. */
  watchRsvps(sessionId: string, onChange: () => void): () => void {
    const channel = this.supabase
      .channel(`session-${sessionId}-rsvps`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rsvps', filter: `session_id=eq.${sessionId}` },
        onChange,
      )
      .subscribe();
    return () => void this.supabase.removeChannel(channel);
  }

  /** Only the creator can delete (enforced by RLS: others delete 0 rows). */
  async delete(id: string): Promise<void> {
    const { error, count } = await this.supabase.from('sessions').delete({ count: 'exact' }).eq('id', id);
    if (error) throw error;
    if (count === 0) throw new Error('Not allowed to delete this session');
    this._upcoming.update((list) => list.filter((s) => s.id !== id));
  }
}
