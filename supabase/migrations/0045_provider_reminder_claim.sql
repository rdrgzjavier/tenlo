alter table public.connection_requests
  add column if not exists provider_reminder_claim uuid;

create or replace function public.manage_provider_reminder_claim(
  target_request_id uuid, target_provider_id uuid, claim_id uuid, action_name text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare affected_rows integer;
begin
  if not (select public.is_tenlo_admin()) or claim_id is null then
    return false;
  end if;

  if action_name = 'claim' then
    update public.connection_requests
    set provider_reminder_claim = claim_id
    where id = target_request_id and provider_id = target_provider_id
      and provider_notified_at <= now() - interval '48 hours'
      and provider_reminded_at is null and provider_reminder_claim is null
      and status in ('delivered', 'viewed');
  elsif action_name = 'rejected' then
    update public.connection_requests
    set provider_reminder_claim = null
    where id = target_request_id and provider_reminded_at is null
      and provider_reminder_claim = claim_id;
  elsif action_name = 'accepted' then
    update public.connection_requests
    set provider_reminder_claim = null, provider_reminded_at = now(), updated_at = now()
    where id = target_request_id and provider_reminded_at is null
      and provider_reminder_claim = claim_id;
  else
    return false;
  end if;

  get diagnostics affected_rows = row_count;
  return affected_rows = 1;
end;
$$;

revoke all on function public.manage_provider_reminder_claim(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.manage_provider_reminder_claim(uuid, uuid, uuid, text) to authenticated;
notify pgrst, 'reload schema';
