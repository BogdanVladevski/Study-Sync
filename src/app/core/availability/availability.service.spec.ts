import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { SUPABASE } from '../supabase';
import { AuthService } from '../auth/auth.service';
import { AvailabilityService, SAVE_DEBOUNCE_MS } from './availability.service';

type Result = { data: unknown; error: unknown };

/**
 * Fake of the few supabase-js calls the service makes. Query builders are
 * chainable and awaitable; here every chain method returns the same object,
 * which resolves to the canned result for that table.
 */
type ChangeHandler = (payload: { eventType: string; new: object; old: object }) => void;

function fakeSupabase(upsertResults: Result[] = []) {
  // Realtime: remember each table's handler so tests can "send" changes.
  const handlers: Record<string, ChangeHandler> = {};
  const channel = {
    on: (_type: string, filter: { table: string }, handler: ChangeHandler) => {
      handlers[filter.table] = handler;
      return channel;
    },
    subscribe: (cb: (status: string) => void) => {
      cb('SUBSCRIBED');
      return channel;
    },
  };
  const results: Record<string, Result> = {
    members: { data: [{ id: 'm-me', user_id: 'me', display_name: 'Me' }], error: null },
    availability: { data: [{ member_id: 'm-me', slots: [10] }], error: null },
  };
  const upsert = vi.fn(async () => upsertResults.shift() ?? { data: null, error: null });
  const from = (table: string) => {
    const chain = {
      select: () => chain, eq: () => chain, in: () => chain, order: () => chain,
      upsert,
      then: (resolve: (r: Result) => unknown) => resolve(results[table]),
    };
    return chain;
  };
  return { client: { from, channel: () => channel, removeChannel: vi.fn() }, upsert, handlers };
}

async function setup(upsertResults: Result[] = []) {
  const fake = fakeSupabase(upsertResults);
  TestBed.configureTestingModule({
    providers: [
      { provide: SUPABASE, useValue: fake.client },
      { provide: AuthService, useValue: { userId: signal('me') } },
    ],
  });
  const service = TestBed.inject(AvailabilityService);
  await service.load('group-1', '2026-12-14');
  return { service, upsert: fake.upsert, handlers: fake.handlers };
}

describe('AvailabilityService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('loads members and finds my slots', async () => {
    const { service } = await setup();
    expect(service.me()?.id).toBe('m-me');
    expect([...service.mySlots()]).toEqual([10]);
  });

  it('updates instantly but saves once, after the pause, with sorted slots', async () => {
    const { service, upsert } = await setup();

    service.setMySlots(new Set([10, 30]));
    service.setMySlots(new Set([10, 30, 20]));
    expect([...service.mySlots()]).toEqual([10, 30, 20]); // optimistic
    expect(upsert).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS);

    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ member_id: 'm-me', week_start: '2026-12-14', slots: [10, 20, 30] }),
    );
    expect(service.saveState()).toBe('saved');
  });

  it('saves to the week that was edited even if the week changes before saving', async () => {
    const { service, upsert } = await setup();
    service.setMySlots(new Set([1]));
    await service.load('group-1', '2026-12-21'); // user clicks "next week" quickly

    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ week_start: '2026-12-14' }));
  });

  it('keeps a failed save so Retry can resend it', async () => {
    const { service, upsert } = await setup([{ data: null, error: new Error('offline') }]);

    service.setMySlots(new Set([5]));
    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS);
    expect(service.saveState()).toBe('error');

    await service.flush(); // the Retry button
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(service.saveState()).toBe('saved');
  });

  it('flush() saves immediately (used when leaving the page)', async () => {
    const { service, upsert } = await setup();
    service.setMySlots(new Set([7]));
    await service.flush();
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  describe('live updates', () => {
    async function watching() {
      const ctx = await setup();
      ctx.service.watch('group-1');
      // Someone else joins: they appear without a reload.
      ctx.handlers['members']({ eventType: 'INSERT', new: { id: 'm-ana', user_id: 'ana', display_name: 'Ana' }, old: {} });
      return ctx;
    }

    it('reports the connection as live', async () => {
      const { service } = await watching();
      expect(service.live()).toBe('live');
    });

    it('adds members who join, live', async () => {
      const { service } = await watching();
      expect(service.members().map((m) => m.displayName)).toEqual(['Me', 'Ana']);
    });

    it("applies another member's edit for the week on screen", async () => {
      const { service, handlers } = await watching();
      handlers['availability']({ eventType: 'UPDATE', new: { member_id: 'm-ana', week_start: '2026-12-14', slots: [3, 4] }, old: {} });
      expect([...service.slotsByMember().get('m-ana')!]).toEqual([3, 4]);
    });

    it('ignores edits to other weeks, also deletes', async () => {
      const { service, handlers } = await watching();
      handlers['availability']({ eventType: 'UPDATE', new: { member_id: 'm-ana', week_start: '2026-12-14', slots: [3] }, old: {} });
      handlers['availability']({ eventType: 'UPDATE', new: { member_id: 'm-ana', week_start: '2026-12-21', slots: [9] }, old: {} });
      handlers['availability']({ eventType: 'DELETE', new: {}, old: { member_id: 'm-ana', week_start: '2026-12-21' } });
      expect([...service.slotsByMember().get('m-ana')!]).toEqual([3]);
    });

    it('ignores the echo of my own save, so newer local edits are not overwritten', async () => {
      const { service, handlers } = await watching();
      service.setMySlots(new Set([1, 2, 3]));
      handlers['availability']({ eventType: 'UPDATE', new: { member_id: 'm-me', week_start: '2026-12-14', slots: [1] }, old: {} });
      expect([...service.mySlots()]).toEqual([1, 2, 3]);
    });

    it('ignores availability of people outside this group', async () => {
      const { service, handlers } = await watching();
      handlers['availability']({ eventType: 'INSERT', new: { member_id: 'stranger', week_start: '2026-12-14', slots: [1] }, old: {} });
      expect(service.slotsByMember().has('stranger')).toBe(false);
    });
  });
});
