-- Study Sync: RSVPs ("I'm going" / "Can't make it") for confirmed sessions.
--
-- Same hard rule as availability: everyone in the group can SEE the answers,
-- but a member can only create, change or remove THEIR OWN answer.
-- No seed data.

create table public.rsvps (
  session_id uuid not null references public.sessions (id) on delete cascade,
  member_id  uuid not null references public.members (id) on delete cascade,
  status     text not null check (status in ('going', 'not_going')),
  updated_at timestamptz not null default now(),
  -- One answer per member per session; answering again updates it (upsert).
  primary key (session_id, member_id)
);

create index rsvps_member_idx on public.rsvps (member_id);

revoke all on public.rsvps from anon;
-- Only the answer itself can be changed. Without this a member could move their
-- RSVP to another session or another member by updating the key columns.
revoke update on public.rsvps from authenticated;
grant update (status, updated_at) on public.rsvps to authenticated;

alter table public.rsvps enable row level security;

-- Read: members of the session's group.
create policy rsvps_select on public.rsvps
  for select to authenticated
  using (exists (
    select 1 from public.sessions s
    where s.id = session_id and public.is_group_member(s.group_id)
  ));

-- Write: the member row must be mine, AND the session must be in that member's
-- group. The second part stops me from answering for a session of a group I'm
-- not in by pairing my member row from group X with a session from group Y.
create policy rsvps_insert on public.rsvps
  for insert to authenticated
  with check (exists (
    select 1 from public.members m
    join public.sessions s on s.group_id = m.group_id
    where m.id = member_id and s.id = session_id and m.user_id = (select auth.uid())
  ));

create policy rsvps_update on public.rsvps
  for update to authenticated
  using (exists (
    select 1 from public.members m
    where m.id = member_id and m.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.members m
    where m.id = member_id and m.user_id = (select auth.uid())
  ));

create policy rsvps_delete on public.rsvps
  for delete to authenticated
  using (exists (
    select 1 from public.members m
    where m.id = member_id and m.user_id = (select auth.uid())
  ));

-- RPC: answer (or change my answer) for a session ----------------------------
-- SECURITY INVOKER (default): runs as the caller, so every policy above still
-- applies; this is a convenience, not a way around RLS. It exists because a
-- plain client upsert writes every column in its DO UPDATE SET, which the
-- column grant above forbids; here only status/updated_at are updated.
-- The caller never sends a member id: it's looked up from auth.uid() and the
-- session's group, so there is nothing to forge.
create function public.set_rsvp(p_session_id uuid, p_status text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  my_member uuid;
begin
  select m.id into my_member
  from public.sessions s
  join public.members m on m.group_id = s.group_id
  where s.id = p_session_id and m.user_id = auth.uid();

  if my_member is null then
    raise exception 'Not a member of this session''s group' using errcode = '42501';
  end if;

  insert into public.rsvps (session_id, member_id, status)
  values (p_session_id, my_member, p_status)
  on conflict (session_id, member_id)
  do update set status = excluded.status, updated_at = now();
end;
$$;

revoke execute on function public.set_rsvp(uuid, text) from public, anon;
grant execute on function public.set_rsvp(uuid, text) to authenticated;

-- Live updates: broadcast RSVP changes (Realtime still applies rsvps_select).
alter publication supabase_realtime add table public.rsvps;
