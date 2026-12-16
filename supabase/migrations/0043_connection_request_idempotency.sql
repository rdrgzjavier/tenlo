-- An opaque client attempt key is scoped to the authenticated family.
-- Existing submissions and older clients can have a null key.
alter table public.connection_requests
  add column if not exists idempotency_key uuid;

create unique index if not exists connection_requests_family_idempotency_unique
  on public.connection_requests (family_id, idempotency_key)
  where idempotency_key is not null;

-- Refresh the Data API schema to recognize the newly selectable column.
notify pgrst, 'reload schema';
