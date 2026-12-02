-- claim_driver_applications() (0014) runs as the signed-in driver, so protect_listing_fields() (0005)
-- put owner_id back and the application never got linked. The function now marks its own update as trusted;
-- every other non-admin update is still limited to content and contacts.
create or replace function public.protect_listing_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_admin() or current_setting('app.trusted_listing_update', true) = 'on' then return new; end if;
  new.plan := old.plan;
  new.plan_until := old.plan_until;
  new.owner_id := old.owner_id;
  new.slug := old.slug;
  new.kind := old.kind;
  new.legacy_id := old.legacy_id;
  if new.status = 'published' and old.status <> 'published' then new.status := 'pending'; end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.claim_driver_applications() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return 0; end if;
  perform set_config('app.trusted_listing_update', 'on', true);  -- this transaction only
  update listings set owner_id = auth.uid()
  where owner_id is null and kind = 'driver'
    and data->>'email' = (select lower(email) from profiles where id = auth.uid());
  get diagnostics n = row_count;
  perform set_config('app.trusted_listing_update', 'off', true);
  return n;
end $$;
