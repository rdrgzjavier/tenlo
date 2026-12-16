-- A durable at-most-once guard, acquired before contacting the mail provider.
-- A pending claim survives a process exit or uncertain transport response.
-- Never clear a pending claim without evidence that no message was accepted.
alter table public.connection_requests
  add column if not exists provider_notification_claim uuid;

-- Existing UPDATE RLS continues to govern which rows may be changed.
grant update (provider_notification_claim) on public.connection_requests to authenticated;

notify pgrst, 'reload schema';
