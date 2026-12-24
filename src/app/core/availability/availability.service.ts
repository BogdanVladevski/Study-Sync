import { Injectable, computed, inject, signal } from '@angular/core';
import { SUPABASE } from '../supabase';
import { AuthService } from '../auth/auth.service';
import { RealtimeChannel } from '@supabase/supabase-js';
import { LiveState, Member, SaveState } from './availability.model';

/** How long to wait after the last edit before saving. */
export const SAVE_DEBOUNCE_MS = 500;

interface PendingSave {
  memberId: string;
  weekStart: string;
  slots: number[];
}

/**
 * Members + availability of the open group for one week, and saving my own slots.
 *
 * Editing is optimistic: the grid updates instantly, and the save happens
 * SAVE_DEBOUNCE_MS after the last change, so a burst of clicks becomes one request.
 */
@Injectable({ providedIn: 'root' })
export class AvailabilityService {
  private readonly supabase = inject(SUPABASE);
  private readonly auth = inject(AuthService);

  private readonly _members = signal<Member[]>([]);
  private readonly _slotsByMember = signal<ReadonlyMap<string, ReadonlySet<number>>>(new Map());
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _saveState = signal<SaveState>('idle');
  private readonly _live = signal<LiveState>('off');

  readonly members = this._members.asReadonly();
  /** memberId -> free slots. Members who haven't filled in this week are absent. */
  readonly slotsByMember = this._slotsByMember.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly saveState = this._saveState.asReadonly();
  /** Whether live updates are connected (shown as a "Live" dot on the page). */
  readonly live = this._live.asReadonly();

  /** My member row in this group (there is exactly one, by the unique constraint). */
  readonly me = computed(() => {
    const uid = this.auth.userId();
    return (uid && this._members().find((m) => m.userId === uid)) || null;
  });

  readonly mySlots = computed<ReadonlySet<number>>(() => {
    const me = this.me();
    return (me && this._slotsByMember().get(me.id)) ?? new Set<number>();
  });

  private groupId = '';
  private weekStart = '';
  private channel: RealtimeChannel | null = null;
  /** Increments per load(), so a slow, older response can't overwrite a newer one. */
  private loadToken = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: PendingSave | null = null;
  private saving = false;

  async load(groupId: string, weekStart: string): Promise<void> {
    const token = ++this.loadToken;
    this.groupId = groupId;
    this.weekStart = weekStart;
    this._loading.set(true);
    this._error.set(null);

    try {
      const members = await this.supabase
        .from('members')
        .select('id, user_id, display_name, is_example')
        .eq('group_id', groupId)
        .order('created_at');
      if (members.error) throw members.error;

      const ids = members.data.map((m) => m.id as string);
      const availability = await this.supabase
        .from('availability')
        .select('member_id, slots')
        .eq('week_start', weekStart)
        .in('member_id', ids);
      if (availability.error) throw availability.error;

      if (token !== this.loadToken) return; // a newer load() started meanwhile

      this._members.set(
        members.data.map((m) => ({ id: m.id, userId: m.user_id, displayName: m.display_name, isExample: m.is_example })),
      );
      const map = new Map<string, ReadonlySet<number>>();
      for (const row of availability.data) map.set(row.member_id, new Set<number>(row.slots));
      // Keep an unsaved local edit for this week instead of the older server copy.
      if (this.pending?.weekStart === weekStart) {
        map.set(this.pending.memberId, new Set(this.pending.slots));
      }
      this._slotsByMember.set(map);
    } catch {
      if (token === this.loadToken) this._error.set("Couldn't load availability.");
    } finally {
      if (token === this.loadToken) this._loading.set(false);
    }
  }

  /** Called by the grid: update instantly, save after a short pause. */
  setMySlots(slots: ReadonlySet<number>): void {
    const me = this.me();
    if (!me) return;

    const next = new Map(this._slotsByMember());
    next.set(me.id, slots);
    this._slotsByMember.set(next);

    // The week is captured now, so switching weeks before the save fires
    // still saves to the week that was edited.
    this.pending = { memberId: me.id, weekStart: this.weekStart, slots: [...slots].sort((a, b) => a - b) };
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DEBOUNCE_MS);
  }

  /** Save now (e.g. when leaving the page) instead of waiting for the debounce. */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    // Only one save in flight at a time: two parallel upserts could arrive at
    // the server out of order and leave the older version saved.
    if (this.saving || !this.pending) return;

    const save = this.pending;
    this.pending = null;
    this.saving = true;
    this._saveState.set('saving');

    const { error } = await this.supabase.from('availability').upsert({
      member_id: save.memberId,
      week_start: save.weekStart,
      slots: save.slots,
      updated_at: new Date().toISOString(),
    });
    this.saving = false;

    if (error) {
      // Keep the failed save so "Retry" can resend it, unless a newer edit replaced it.
      this.pending ??= save;
      this._saveState.set('error');
      return;
    }
    if (this.pending) {
      void this.flush(); // edits made while saving
    } else {
      this._saveState.set('saved');
    }
  }

  // ---- live updates ----------------------------------------------------------

  /**
   * Subscribes to changes of this group's members and availability.
   * Returns a function that unsubscribes (call it when leaving the page).
   *
   * `availability` has no group_id column, so it can't be filtered by group on
   * the server. We receive the availability changes RLS lets us see (only
   * groups I'm in) and keep the ones for members of this group and this week.
   */
  watch(groupId: string): () => void {
    this.unwatch();
    this._live.set('connecting');
    let wasOffline = false;

    const channel = this.supabase
      .channel(`group-${groupId}-availability`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'availability' },
        (payload) => this.onAvailabilityChange(payload.eventType, payload.new as AvailabilityRow, payload.old as Partial<AvailabilityRow>),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'members', filter: `group_id=eq.${groupId}` },
        (payload) => this.onMemberChange(payload.eventType, payload.new as MemberRow, payload.old as Partial<MemberRow>),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this._live.set('live');
          // Changes made while we were disconnected were never sent to us:
          // reload once to catch up.
          if (wasOffline && this.groupId === groupId) void this.load(groupId, this.weekStart);
          wasOffline = false;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          if (this.channel === channel) this._live.set('offline');
          wasOffline = true;
        }
      });
    this.channel = channel;
    return () => this.unwatch();
  }

  private unwatch(): void {
    if (this.channel) void this.supabase.removeChannel(this.channel);
    this.channel = null;
    this._live.set('off');
  }

  private onAvailabilityChange(event: string, row: AvailabilityRow, old: Partial<AvailabilityRow>): void {
    const memberId = row?.member_id ?? old?.member_id;
    if (!memberId || !this._members().some((m) => m.id === memberId)) return; // another group
    // My own grid is the source of truth in this tab: the echo of my save could
    // be older than edits I've made since, so ignore it.
    if (memberId === this.me()?.id) return;

    // For DELETE only the primary key (member_id, week_start) is sent, in `old`.
    const week = event === 'DELETE' ? old?.week_start : row.week_start;
    if (week !== this.weekStart) return; // a change to a different week

    const next = new Map(this._slotsByMember());
    if (event === 'DELETE') next.delete(memberId);
    else next.set(memberId, new Set(row.slots));
    this._slotsByMember.set(next);
  }

  private onMemberChange(event: string, row: MemberRow, old: Partial<MemberRow>): void {
    if (event === 'INSERT') {
      if (this._members().some((m) => m.id === row.id)) return;
      this._members.update((list) => [...list, { id: row.id, userId: row.user_id, displayName: row.display_name, isExample: row.is_example }]);
    } else if (event === 'UPDATE') {
      this._members.update((list) =>
        list.map((m) => (m.id === row.id ? { ...m, displayName: row.display_name } : m)),
      );
    } else if (event === 'DELETE' && old?.id) {
      this._members.update((list) => list.filter((m) => m.id !== old.id));
    }
  }
}

interface AvailabilityRow {
  member_id: string;
  week_start: string;
  slots: number[];
}

interface MemberRow {
  id: string;
  user_id: string | null;
  display_name: string;
  is_example?: boolean;
}
