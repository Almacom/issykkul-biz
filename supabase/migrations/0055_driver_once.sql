-- A driver can apply only once: apply_driver() refuses an e-mail, WhatsApp or account that already has a driver listing
-- (any status, hidden too), except more cars of a company from its own account. The cabinet's «+ Добавить машину» is shown only to companies.

CREATE OR REPLACE FUNCTION public.apply_driver(p_name text, p_whatsapp text, p_email text, p_company boolean, p_vehicle text, p_seats integer, p_model text, p_plate text, p_photos text[], p_languages text[], p_cities text[], p_drive text DEFAULT NULL::text, p_year integer DEFAULT NULL::integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_slug text; v_email text := lower(trim(p_email));
begin
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 80 then raise exception 'bad_name'; end if;
  if coalesce(p_whatsapp, '') !~ '^\+?[0-9 ()-]{7,20}$' then raise exception 'bad_whatsapp'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;
  if p_vehicle not in ('sedan', 'suv', 'minivan', 'van', 'bus') then raise exception 'bad_vehicle'; end if;
  if p_drive is not null and p_drive not in ('fwd', 'rwd', 'awd') then raise exception 'bad_drive'; end if;
  if p_year is not null and p_year not between 1980 and extract(year from now())::int + 1 then raise exception 'bad_year'; end if;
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
  -- one driver = one application: the same e-mail, WhatsApp or account cannot apply again (0055_driver_once.sql);
  -- only a company (data.company) may add more cars from its own signed-in account
  if exists (select 1 from listings l where l.kind = 'driver'
       and (lower(l.data->>'email') = v_email or public.phone_digits(l.whatsapp) = public.phone_digits(p_whatsapp)
            or (auth.uid() is not null and l.owner_id = auth.uid()))
       and not (coalesce((l.data->>'company')::boolean, false) and auth.uid() is not null and l.owner_id = auth.uid())) then
    raise exception 'driver_exists';
  end if;
  v_slug := 'driver-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);
  insert into listings (slug, kind, owner_id, name, status, plan, whatsapp, data)
  values (v_slug, 'driver', auth.uid(), left(trim(p_name), 80), 'pending', 'start', trim(p_whatsapp), jsonb_build_object(
    'email', v_email, 'company', coalesce(p_company, false), 'vehicle', p_vehicle, 'seats', p_seats::text, 'drive', p_drive, 'year', p_year::text,
    'car', left(trim(coalesce(p_model, '')), 80), 'plate', upper(left(trim(coalesce(p_plate, '')), 20)),
    'photos', to_jsonb(coalesce(p_photos, '{}')),
    'languages', to_jsonb(coalesce(p_languages[1:10], '{}')), 'cities', to_jsonb(coalesce(p_cities[1:40], '{}'))
  ));
  return v_slug;
end $function$;
