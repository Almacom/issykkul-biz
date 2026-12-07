-- Car year in listings.data.year: driver application (apply_driver gets an optional p_year; the 12-argument version
-- is dropped), car editor, the tourist's offer popup (get_transfer_request) and the e-mail about a new application.
drop function if exists public.apply_driver(text, text, text, boolean, text, integer, text, text, text[], text[], text[], text);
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
revoke all on function public.apply_driver(text, text, text, boolean, text, integer, text, text, text[], text[], text[], text, integer) from public;
grant execute on function public.apply_driver(text, text, text, boolean, text, integer, text, text, text[], text[], text[], text, integer) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_transfer_request(p_token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'passengers', r.passengers, 'note', r.note, 'name', r.name, 'status', r.status, 'chosen', r.chosen_offer,
    'created_at', r.created_at, 'completed_at', r.completed_at,
    'mine', r.tourist_id is not null and r.tourist_id = auth.uid(), 'guest', r.tourist_id is null,
    'can_rate', r.status = 'completed' or (r.status = 'chosen' and r.trip_date <= current_date),
    'can_rechoose', r.chosen_offer is null or r.choice_changes < 1,
    'my_report', (select x.reason from public.transfer_reports x where x.request_id = r.id and x.author_role = 'tourist'),
    'my_rating', (select jsonb_build_object('rating', x.rating, 'text', x.text) from public.transfer_ratings x
                  where x.request_id = r.id and x.author_role = 'tourist'),
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'price', o.price, 'note', o.note, 'created_at', o.created_at,
        'driver', coalesce(l.name, p.full_name, 'Водитель'),
        'car', l.data->>'car', 'seats', l.data->>'seats', 'vehicle', l.data->>'vehicle', 'drive', l.data->>'drive', 'year', l.data->>'year',
        'company', coalesce((l.data->>'company')::boolean, false),
        'photos', coalesce(l.data->'photos', '[]'::jsonb),
        'languages', coalesce(l.data->'languages', '[]'::jsonb),
        'cities', coalesce(l.data->'cities', '[]'::jsonb),
        'about', l.data->>'description',
        'since', l.created_at,
        'trips', public.driver_completed(o.driver_id),
        'super', public.is_super_driver(o.driver_id),
        'rating', public.person_rating(o.driver_id, 'tourist'),
        'reviews', coalesce((select jsonb_agg(jsonb_build_object('rating', z.rating, 'text', z.text, 'date', z.created_at::date) order by z.created_at desc)
                    from (select * from public.transfer_ratings z where z.target_id = o.driver_id and z.author_role = 'tourist'
                          and coalesce(z.text, '') <> '' order by z.created_at desc limit 5) z), '[]'::jsonb),
        'whatsapp', case when r.chosen_offer = o.id then coalesce(l.whatsapp, p.whatsapp, p.phone) end,
        'phone', case when r.chosen_offer = o.id then coalesce(l.phone, p.phone) end,
        'plate', case when r.chosen_offer = o.id then l.data->>'plate' end
      ) order by o.price, o.created_at)
      from public.transfer_offers o
      join public.profiles p on p.id = o.driver_id
      left join public.listings l on l.id = o.listing_id
      where o.request_id = r.id), '[]'::jsonb)
  )
  from public.transfer_requests r where r.token = p_token and public.can_see_trip(r.tourist_id)
$function$;

CREATE OR REPLACE FUNCTION public.mail_on_listing()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare who text; d jsonb := coalesce(new.data, '{}'::jsonb);
begin
  if new.status <> 'pending' then return new; end if;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = new.owner_id;
  perform public.notify_email(
    (case when new.kind = 'driver' then 'Новый водитель: ' else 'Новый объект: ' end) || new.name,
    (case when new.kind = 'driver' then 'Анкета водителя ждёт проверки.' else 'Новый объект ждёт проверки.' end) || chr(10) || chr(10) ||
    'Название / имя: ' || new.name || chr(10) ||
    coalesce('WhatsApp: ' || new.whatsapp || chr(10), '') ||
    coalesce('E-mail: ' || (d->>'email') || chr(10), '') ||
    coalesce('Владелец в кабинете: ' || who || chr(10), '') ||
    coalesce('Посёлок: ' || (d->>'village') || chr(10), '') ||
    coalesce('Машина: ' || nullif(concat_ws(', ', d->>'vehicle', d->>'car', nullif(d->>'year', '') || ' г.', nullif(d->>'seats', '') || ' мест', case d->>'drive' when 'fwd' then 'передний привод' when 'rwd' then 'задний привод' when 'awd' then 'полный привод' end, d->>'plate'), '') || chr(10), '') ||
    coalesce('Где работает: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(d->'cities') x) || chr(10), '') ||
    coalesce('Описание: ' || left(d->>'description', 500) || chr(10), '') || chr(10) ||
    'Проверить: ' || public.site() || '/admin#' || (case when new.kind = 'driver' then 'drivers' else 'pending' end));
  return new;
exception when others then return new;
end $function$;
