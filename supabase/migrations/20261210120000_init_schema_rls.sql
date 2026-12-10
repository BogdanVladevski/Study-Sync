-- Study Sync: initial schema + row-level security.
--
-- Security model (see CLAUDE.md "Hard rule"):
--   * Every person is a Supabase *anonymous* auth user, so auth.uid() is a real,
--     per-browser identity. Anonymous users get the `authenticated` Postgres role.
--   * RLS is enabled on every table. With RLS on, anything not allowed by a
--     policy is denied, so a missing policy = forbidden (e.g. nobody can delete
--     a group).
--   * The `anon` role (no session at all) gets no table access.
--
-- No seed data: real data only.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 1 and 80),
  course      text not null default '' check (char_length(course) <= 80),
  exam_date   date,
  -- 10 hex chars from a random UUID: ~1e12 possibilities, so codes can't be guessed
  -- by brute force through join_group().
  invite_code text not null unique
              default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table public.members (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups (id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 40),
  created_at   timestamptz not null default now(),
  -- One auth user is exactly one member per group.
  unique (group_id, user_id)
);

-- Slot index = day * 48 + half-hour of day, Monday 00:00 = 0, Sunday 23:30 = 335.
create function public.valid_slots(slots int[])
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(bool_and(s between 0 and 335), true) from unnest(slots) as s;
$$;

create table public.availability (
  member_id  uuid not null references public.members (id) on delete cascade,
  -- Monday of the week (user's local calendar date).
  week_start date not null check (extract(isodow from week_start) = 1),
  slots      int[] not null default '{}' check (public.valid_slots(slots)),
  updated_at timestamptz not null default now(),
  primary key (member_id, week_start)
);

create table public.sessions (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.groups (id) on delete cascade,
  start_time       timestamptz not null,
  duration_minutes int not null check (duration_minutes between 30 and 480
                                       and duration_minutes % 30 = 0),
  topic            text not null check (char_length(trim(topic)) between 1 and 120),
  location         text not null default '' check (char_length(location) <= 120),
  created_by       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at       timestamptz not null default now()
);

create index members_user_id_idx on public.members (user_id);
create index sessions_group_start_idx on public.sessions (group_id, start_time);

-- ---------------------------------------------------------------------------
-- Helper: am I a member of this group?
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER so it reads `members` *without* RLS. If the members SELECT
-- policy queried members directly, Postgres would apply that same policy again
-- inside it and fail with "infinite recursion detected in policy".
-- search_path = '' stops a caller from shadowing tables with their own objects.
create function public.is_group_member(gid uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.group_id = gid and m.user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------------
-- Privileges: least privilege before RLS even runs
-- ---------------------------------------------------------------------------
revoke all on public.groups, public.members, public.availability, public.sessions from anon;

-- Column-level UPDATE grants: RLS decides *which rows* you may update,
-- these decide *which columns*. Without them a member could, e.g., move their
-- own member row into another group by updating group_id, or change a group's
-- invite_code / created_by.
revoke update on public.groups, public.members, public.sessions from authenticated;
grant update (name, course, exam_date) on public.groups to authenticated;
grant update (display_name) on public.members to authenticated;
grant update (start_time, duration_minutes, topic, location) on public.sessions to authenticated;

revoke execute on function public.is_group_member(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
-- `(select auth.uid())` instead of `auth.uid()`: Postgres evaluates it once per
-- query instead of once per row (Supabase's recommended pattern).

alter table public.groups       enable row level security;
alter table public.members      enable row level security;
alter table public.availability enable row level security;
alter table public.sessions     enable row level security;

-- groups ------------------------------------------------------------------
-- Members can read their group. The creator can also read it, which they need
-- in the moment between creating the group and adding themselves as a member.
create policy groups_select on public.groups
  for select to authenticated
  using (public.is_group_member(id) or created_by = (select auth.uid()));

create policy groups_insert on public.groups
  for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy groups_update on public.groups
  for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));
-- No delete policy: groups can't be deleted from the app.

-- members -----------------------------------------------------------------
create policy members_select on public.members
  for select to authenticated
  using (public.is_group_member(group_id));

-- Stricter than "user_id = auth.uid()" alone: that would let anyone who knows
-- a group's UUID add themselves and skip the invite code. Direct inserts are
-- only allowed for the group's creator adding themselves; everyone else joins
-- through join_group(), which checks the invite code.
create policy members_insert on public.members
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.groups g
      where g.id = group_id and g.created_by = (select auth.uid())
    )
  );

create policy members_update on public.members
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy members_delete on public.members
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- availability --------------------------------------------------------------
-- Read: anyone in the same group (the subquery on members is itself filtered by
-- members_select, so it only finds members of my groups).
create policy availability_select on public.availability
  for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.id = member_id and public.is_group_member(m.group_id)
  ));

-- Write: only rows whose member belongs to me. This is the core rule:
-- user B can never insert, update or delete user A's availability.
create policy availability_insert on public.availability
  for insert to authenticated
  with check (exists (
    select 1 from public.members m
    where m.id = member_id and m.user_id = (select auth.uid())
  ));

create policy availability_update on public.availability
  for update to authenticated
  using (exists (
    select 1 from public.members m
    where m.id = member_id and m.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.members m
    where m.id = member_id and m.user_id = (select auth.uid())
  ));

create policy availability_delete on public.availability
  for delete to authenticated
  using (exists (
    select 1 from public.members m
    where m.id = member_id and m.user_id = (select auth.uid())
  ));

-- sessions ------------------------------------------------------------------
create policy sessions_select on public.sessions
  for select to authenticated
  using (public.is_group_member(group_id));

create policy sessions_insert on public.sessions
  for insert to authenticated
  with check (public.is_group_member(group_id) and created_by = (select auth.uid()));

create policy sessions_update on public.sessions
  for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));

create policy sessions_delete on public.sessions
  for delete to authenticated
  using (created_by = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- RPC: create a group and join it as its first member, atomically
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER (the default): runs as the caller, so all the RLS policies
-- above still apply. It exists only so that both inserts happen in one
-- transaction; doing them as two client calls could leave a group with no members.
create function public.create_group(
  p_name text, p_course text, p_exam_date date, p_display_name text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_id uuid;
begin
  insert into public.groups (name, course, exam_date)
  values (trim(p_name), trim(coalesce(p_course, '')), p_exam_date)
  returning id into new_id;

  insert into public.members (group_id, display_name)
  values (new_id, trim(p_display_name));

  return new_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: join a group by invite code
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER: the caller can't SELECT the group (not a member yet) and
-- can't INSERT a member row (members_insert), so this function does both on
-- their behalf, but only after checking the invite code. Nobody can list
-- groups to discover codes.
-- Joining twice is harmless: it returns the group id without a second row.
create function public.join_group(p_invite_code text, p_display_name text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  gid uuid;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  select g.id into gid
  from public.groups g
  where g.invite_code = upper(trim(p_invite_code));

  if gid is null then
    raise exception 'Invalid invite code' using errcode = 'P0002';
  end if;

  insert into public.members (group_id, user_id, display_name)
  values (gid, uid, trim(p_display_name))
  on conflict (group_id, user_id) do nothing;

  return gid;
end;
$$;

revoke execute on function public.create_group(text, text, date, text) from public, anon;
revoke execute on function public.join_group(text, text) from public, anon;
grant execute on function public.create_group(text, text, date, text) to authenticated;
grant execute on function public.join_group(text, text) to authenticated;
