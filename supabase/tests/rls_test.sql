-- RLS check for Study Sync. Proves the "own data only" rule in the database.
--
-- How to run: paste into the Supabase SQL editor (it runs as `postgres`) and
-- press Run. Everything happens inside BEGIN ... ROLLBACK, so the test users,
-- group and availability are thrown away and no data is left behind.
-- Success: notices "PASS ..." and finally "ALL RLS CHECKS PASSED".
-- Failure: the script stops with an exception naming the failed check.
--
-- How it impersonates users: Supabase's auth.uid() reads the `sub` claim from
-- the `request.jwt.claims` setting, and API requests run as the
-- `authenticated` role. We set both, exactly like PostgREST does for a real request.

begin;

-- Three throwaway auth users: A (creates the group), B (joins it), C (outsider).
insert into auth.users (id, aud, role, is_anonymous) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'authenticated', 'authenticated', true),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'authenticated', 'authenticated', true),
  ('cccccccc-0000-0000-0000-000000000003', 'authenticated', 'authenticated', true);

-- Act as a given user for the rest of the transaction.
create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
                    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  b constant uuid := 'bbbbbbbb-0000-0000-0000-000000000002';
  c constant uuid := 'cccccccc-0000-0000-0000-000000000003';
  gid uuid;
  code text;
  member_a uuid;
  member_b uuid;
  member_c uuid;
  sid uuid;
  eg uuid;
  n int;
  wk constant date := '2026-12-14'; -- a Monday
begin
  -- A creates a group and saves availability ---------------------------------
  perform pg_temp.act_as(a);
  gid := public.create_group('Algorithms study', 'Algorithms', '2027-01-20', 'Alice');
  select invite_code into code from public.groups where id = gid;
  select id into member_a from public.members where group_id = gid and user_id = a;
  insert into public.availability (member_id, week_start, slots)
  values (member_a, wk, '{20,21,22}');

  -- B joins with the invite code and saves their own availability -----------
  perform pg_temp.act_as(b);
  gid := public.join_group(lower(code), 'Bob'); -- codes are case-insensitive
  select id into member_b from public.members where group_id = gid and user_id = b;
  insert into public.availability (member_id, week_start, slots)
  values (member_b, wk, '{21,22,23}');

  -- B can READ A's availability (same group) ----------------------------------
  select count(*) into n from public.availability where member_id = member_a;
  if n <> 1 then raise exception 'FAIL: B cannot read A''s availability'; end if;
  raise notice 'PASS: B can read A''s availability';

  -- B's UPDATE of A's availability is rejected ---------------------------------
  -- RLS silently filters the row out of an UPDATE, so "rejected" = 0 rows changed.
  update public.availability set slots = '{}' where member_id = member_a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B updated A''s availability (% rows)', n; end if;
  raise notice 'PASS: B''s update of A''s availability changed 0 rows';

  -- B's DELETE of A's availability is rejected ---------------------------------
  delete from public.availability where member_id = member_a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B deleted A''s availability'; end if;
  raise notice 'PASS: B''s delete of A''s availability changed 0 rows';

  -- B can't INSERT availability for A's member (WITH CHECK raises an error) ----
  begin
    insert into public.availability (member_id, week_start, slots)
    values (member_a, '2026-12-21', '{1}');
    raise exception 'FAIL: B inserted availability for A';
  exception when insufficient_privilege then
    raise notice 'PASS: B''s insert for A raised "violates row-level security"';
  end;

  -- B can't rename A's member row --------------------------------------------
  update public.members set display_name = 'hacked' where id = member_a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B renamed A''s member row'; end if;
  raise notice 'PASS: B cannot rename A''s member row';

  -- B can't edit the group (only the creator can) ------------------------------
  update public.groups set name = 'hacked' where id = gid;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B edited A''s group'; end if;
  raise notice 'PASS: B cannot edit the group';

  -- RSVPs: B answers for themselves, but can't touch A's answer -------------
  perform pg_temp.act_as(a);
  insert into public.sessions (group_id, start_time, duration_minutes, topic)
  values (gid, '2026-12-16 14:00+00', 60, 'Graphs') returning id into sid;
  insert into public.rsvps (session_id, member_id, status) values (sid, member_a, 'going');

  perform pg_temp.act_as(b);
  perform public.set_rsvp(sid, 'going');
  perform public.set_rsvp(sid, 'not_going'); -- changing your mind updates the same row
  if (select status from public.rsvps where member_id = member_b) <> 'not_going' then
    raise exception 'FAIL: set_rsvp did not update B''s answer';
  end if;
  select count(*) into n from public.rsvps where session_id = sid;
  if n <> 2 then raise exception 'FAIL: B cannot read the session''s RSVPs'; end if;

  update public.rsvps set status = 'not_going' where member_id = member_a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B changed A''s RSVP'; end if;

  delete from public.rsvps where member_id = member_a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B deleted A''s RSVP'; end if;

  begin
    insert into public.rsvps (session_id, member_id, status) values (sid, member_a, 'not_going')
    on conflict (session_id, member_id) do update set status = excluded.status;
    raise exception 'FAIL: B answered for A';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS: B can read RSVPs and answer for themselves, but not change A''s';

  -- Example group: my own copy, made-up members nobody can edit ------------
  perform pg_temp.act_as(a);
  eg := public.create_example_group('Guest', date_trunc('week', current_date)::date, 'Europe/Skopje');
  if public.create_example_group('Guest', date_trunc('week', current_date)::date, 'Europe/Skopje') <> eg then
    raise exception 'FAIL: a second call created a second example group';
  end if;
  select count(*) into n from public.members where group_id = eg and is_example;
  if n <> 8 then raise exception 'FAIL: expected 8 example members, got %', n; end if;

  update public.availability set slots = '{}'
  where member_id in (select id from public.members where group_id = eg and is_example);
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: A edited an example member''s availability'; end if;

  begin
    insert into public.members (group_id, user_id, display_name, is_example) values (eg, null, 'Fake', true);
    raise exception 'FAIL: A inserted a member without a user';
  exception when insufficient_privilege then null;
  end;

  perform pg_temp.act_as(b);
  select count(*) into n from public.members where group_id = eg;
  if n <> 0 then raise exception 'FAIL: B can see A''s example group'; end if;
  raise notice 'PASS: example group is per user, created once, and its made-up members are read-only';

  -- A's data is untouched ------------------------------------------------------
  perform pg_temp.act_as(a);
  if (select slots from public.availability where member_id = member_a) <> '{20,21,22}' then
    raise exception 'FAIL: A''s availability was modified';
  end if;
  if (select status from public.rsvps where member_id = member_a) <> 'going' then
    raise exception 'FAIL: A''s RSVP was modified';
  end if;
  raise notice 'PASS: A''s availability is unchanged';

  -- C (not a member) sees nothing and can't sneak in ---------------------------
  perform pg_temp.act_as(c);
  select count(*) into n from public.groups;
  if n <> 0 then raise exception 'FAIL: outsider can list groups'; end if;
  select count(*) into n from public.availability;
  if n <> 0 then raise exception 'FAIL: outsider can read availability'; end if;
  begin
    insert into public.members (group_id, display_name) values (gid, 'Mallory');
    raise exception 'FAIL: outsider joined without the invite code';
  exception when insufficient_privilege then
    raise notice 'PASS: outsider cannot see groups/availability or join without the code';
  end;

  -- C can't read RSVPs, and can't RSVP to A's session from C's own group ----
  select count(*) into n from public.rsvps;
  if n <> 0 then raise exception 'FAIL: outsider can read RSVPs'; end if;
  perform public.create_group('Other group', '', null, 'Carol');
  select id into member_c from public.members where user_id = c;
  begin
    insert into public.rsvps (session_id, member_id, status) values (sid, member_c, 'going');
    raise exception 'FAIL: outsider RSVPed to another group''s session';
  exception when insufficient_privilege then
    raise notice 'PASS: outsider cannot read RSVPs or answer for another group''s session';
  end;
  begin
    perform public.set_rsvp(sid, 'going');
    raise exception 'FAIL: outsider used set_rsvp on another group''s session';
  exception when insufficient_privilege then
    raise notice 'PASS: set_rsvp refuses outsiders';
  end;

  -- A wrong invite code is refused ----------------------------------------------
  begin
    perform public.join_group('WRONGCODE0', 'Mallory');
    raise exception 'FAIL: join_group accepted a wrong code';
  exception when no_data_found then
    raise notice 'PASS: wrong invite code is rejected';
  end;

  raise notice 'ALL RLS CHECKS PASSED';
end;
$$;

rollback;
