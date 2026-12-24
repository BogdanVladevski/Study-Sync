-- Study Sync: live updates.
-- Supabase Realtime only broadcasts changes for tables in the
-- `supabase_realtime` publication. Realtime checks each subscriber's RLS SELECT
-- policies before sending a row, so members still only receive changes of
-- groups they belong to.
alter publication supabase_realtime add table public.availability, public.members, public.sessions;
