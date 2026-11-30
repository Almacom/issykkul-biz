-- "Become a driver" page (/become-driver): anyone may send an application without an account.
-- It becomes a pending driver listing; the admin checks it in /admin → «Новые объекты».
-- When the driver signs in with the same e-mail, claim_driver_applications() links it to the account.

create or replace function public.apply_driver(
  p_name text, p_whatsapp text, p_email text, p_company boolean, p_vehicle text, p_seats int,
  p_model text, p_plate text, p_photos text[], p_languages text[], p_cities text[]
) returns text
language plpgsql security definer set search_path = public as $$
declare v_slug text; v_email text := lower(trim(p_email));
begin
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 80 then raise exception 'bad_name'; end if;
  if coalesce(p_whatsapp, '') !~ '^\+?[0-9 ()-]{7,20}$' then raise exception 'bad_whatsapp'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;
  if p_vehicle not in ('sedan', 'suv', 'minivan', 'van', 'bus') then raise exception 'bad_vehicle'; end if;
  if p_seats not between 1 and 60 then raise exception 'bad_seats'; end if;
  if coalesce(array_length(p_cities, 1), 0) = 0 then raise exception 'no_cities'; end if;
  if coalesce(array_length(p_photos, 1), 0) > 5
     or exists (select 1 from unnest(coalesce(p_photos, '{}')) k where k !~ '^apply/[0-9a-f-]{36}\.jpg$') then
    raise exception 'bad_photos';
  end if;
  if (select count(*) from listings where kind = 'driver' and status = 'pending' and data->>'email' = v_email
        and created_at > now() - interval '1 day') >= 3 then
    raise exception 'too_many';
  end if;
  v_slug := 'driver-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);
  insert into listings (slug, kind, owner_id, name, status, plan, whatsapp, data)
  values (v_slug, 'driver', auth.uid(), left(trim(p_name), 80), 'pending', 'start', trim(p_whatsapp), jsonb_build_object(
    'email', v_email, 'company', coalesce(p_company, false), 'vehicle', p_vehicle, 'seats', p_seats::text,
    'car', left(trim(coalesce(p_model, '')), 80), 'plate', upper(left(trim(coalesce(p_plate, '')), 20)),
    'photos', to_jsonb(coalesce(p_photos, '{}')),
    'languages', to_jsonb(coalesce(p_languages[1:10], '{}')), 'cities', to_jsonb(coalesce(p_cities[1:40], '{}'))
  ));
  return v_slug;
end $$;
revoke all on function public.apply_driver from public;
grant execute on function public.apply_driver to anon, authenticated;

-- a driver who applied without an account gets the application once signed in with the same e-mail
create or replace function public.claim_driver_applications() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then return 0; end if;
  update listings set owner_id = auth.uid()
  where owner_id is null and kind = 'driver'
    and data->>'email' = (select lower(email) from profiles where id = auth.uid());
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.claim_driver_applications from public;
grant execute on function public.claim_driver_applications to authenticated;

-- car photos from the application form (no account yet): small JPEGs under apply/
drop policy if exists "anyone uploads driver application photos" on storage.objects;
create policy "anyone uploads driver application photos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'listing-photos' and name ~ '^apply/[0-9a-f-]{36}\.jpg$');
