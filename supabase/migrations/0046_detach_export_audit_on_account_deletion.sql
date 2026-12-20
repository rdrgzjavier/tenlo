-- Keep the scope, count and time of a past export without retaining its owner
-- after account deletion. The existing insert policy still requires auth.uid().
alter table public.data_export_audit
  alter column actor_id drop not null,
  drop constraint data_export_audit_actor_id_fkey,
  add constraint data_export_audit_actor_id_fkey
    foreign key (actor_id) references public.profiles(id) on delete set null;
