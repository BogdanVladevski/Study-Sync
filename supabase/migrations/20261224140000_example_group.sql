-- Study Sync: an "Example Group" for first-time visitors.
--
-- DELIBERATE CHANGE TO THE SPEC: the original rule was "real data only: no
-- seed or placeholder records". Decided on Dec 24 to make an exception so a
-- first-time visitor can try everything without first gathering a group. The
-- exception is contained:
--   * nothing is inserted by this migration; example data is only created
--     when a signed-in user asks for it (create_example_group below);
--   * every visitor gets their OWN copy, so nobody sees anyone else's edits;
--   * example members are marked (is_example) and the group is marked
--     (is_example), and the UI labels both.

alter table public.groups add column is_example boolean not null default false;

-- Example members are made up, so they have no auth user. user_id becomes
-- nullable, but only for example members: a real member must still have one.
-- RLS needs no change: every write policy compares user_id with auth.uid(),
-- and NULL never equals anything, so NOBODY can edit an example member's
-- availability, name or RSVPs. The unique (group_id, user_id) constraint
-- ignores NULLs, so a group can have many example members.
alter table public.members alter column user_id drop not null;
alter table public.members add column is_example boolean not null default false;
alter table public.members add constraint members_real_or_example
  check ((user_id is null) = is_example);

-- ---------------------------------------------------------------------------
-- RPC: give me my example group (create it the first time)
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER: it inserts member rows with no user_id, which
-- members_insert (rightly) forbids for normal inserts. It only ever creates a
-- group owned by the caller, with the caller as a member.
-- Idempotent: if I already have an example group, its id is returned, so a
-- double click or two open tabs don't create two.
-- p_week_start: my local Monday (the client knows my time zone, the server
-- doesn't). p_tz: my IANA time zone, to put the example session at 18:00 local.
create function public.create_example_group(p_display_name text, p_week_start date, p_tz text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  names text[] := array['Bogdan', 'Viktor', 'Andrej D.', 'Vojdan', 'Dimitar', 'Davor', 'Matej', 'Andrej C.'];
  gid uuid;
  sid uuid;
  mid uuid;
  wk date;
  d int;
  b int;
  len int;
  slots int[];
  session_slots int[];
  i int;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- One example group per user, also with two concurrent calls.
  perform pg_advisory_xact_lock(hashtext('example_group:' || uid::text));

  select g.id into gid
  from public.groups g
  join public.members m on m.group_id = g.id
  where g.is_example and m.user_id = uid
  limit 1;
  if gid is not null then
    return gid;
  end if;

  if extract(isodow from p_week_start) <> 1 or abs(p_week_start - current_date) > 7 then
    raise exception 'week_start must be this week''s Monday' using errcode = '22023';
  end if;

  insert into public.groups (name, course, exam_date, created_by, is_example)
  values ('Example Group', 'Internet Programming', current_date + 28, uid, true)
  returning id into gid;

  insert into public.members (group_id, user_id, display_name)
  values (gid, uid, trim(p_display_name));

  -- The example session: next week's Wednesday, 18:00–19:30 local time.
  -- Wednesday = day 2; 18:00 = half-hour 36. Used below to decide who's "going".
  session_slots := array[2 * 48 + 36, 2 * 48 + 37, 2 * 48 + 38];
  insert into public.sessions (group_id, start_time, duration_minutes, topic, location, created_by)
  values (gid, ((p_week_start + 9) + time '18:00') at time zone p_tz, 90,
          'Angular routing and guards', 'UACS library', uid)
  returning id into sid;

  foreach i in array array[1, 2, 3, 4, 5, 6, 7, 8] loop
    insert into public.members (group_id, user_id, display_name, is_example)
    values (gid, null, names[i], true)
    returning id into mid;

    -- Random but realistic availability for this week and next week:
    -- weekday afternoons and evenings, weekend mornings.
    -- Slot = day * 48 + half-hour (Monday 00:00 = 0); capped at 22:30 (45).
    foreach wk in array array[p_week_start, p_week_start + 7] loop
      slots := '{}';
      for d in 0 .. 6 loop
        if d < 5 then
          if random() < 0.45 then                    -- afternoon, starting 12:00–16:00
            b := 24 + floor(random() * 9)::int; len := 2 + floor(random() * 5)::int;
            slots := slots || array(select d * 48 + s from generate_series(b, least(b + len - 1, 45)) s);
          end if;
          if random() < 0.7 then                     -- evening, starting 17:00–19:00
            b := 34 + floor(random() * 5)::int; len := 4 + floor(random() * 5)::int;
            slots := slots || array(select d * 48 + s from generate_series(b, least(b + len - 1, 45)) s);
          end if;
        elsif random() < 0.6 then                    -- weekend, starting 09:00–11:00
          b := 18 + floor(random() * 5)::int; len := 4 + floor(random() * 6)::int;
          slots := slots || array(select d * 48 + s from generate_series(b, least(b + len - 1, 45)) s);
        end if;
      end loop;
      slots := array(select distinct x from unnest(slots) x order by x);
      insert into public.availability (member_id, week_start, slots) values (mid, wk, slots);
    end loop;

    -- RSVP consistent with the grid: free for the whole session (next week's
    -- slots, still in `slots`) = going; otherwise "can't make it" or no answer.
    if slots @> session_slots then
      insert into public.rsvps (session_id, member_id, status) values (sid, mid, 'going');
    elsif random() < 0.6 then
      insert into public.rsvps (session_id, member_id, status) values (sid, mid, 'not_going');
    end if;
  end loop;

  return gid;
end;
$$;

revoke execute on function public.create_example_group(text, date, text) from public, anon;
grant execute on function public.create_example_group(text, date, text) to authenticated;
