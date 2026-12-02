-- Drivers only see (and get Telegram alerts about) requests that start or end in a place they work in
-- (data.cities of their driver listings; no places set → every request). Their own offers get an "expired"
-- status (trip date passed, nobody chosen) and, while waiting, how many prices were sent and the best one.

-- a driver works for a request when one of its places is among the driver's places (or none are set)
create or replace function public.driver_serves(p_uid uuid, p_from text, p_to text) returns boolean
language sql stable security definer set search_path = '' as $$
  with places as (
    select distinct c from public.listings l, jsonb_array_elements_text(coalesce(l.data->'cities', '[]'::jsonb)) c
    where l.owner_id = p_uid and l.kind = 'driver'
  )
  select not exists (select 1 from places) or exists (select 1 from places where c in (p_from, p_to))
$$;
revoke execute on function public.driver_serves(uuid, text, text) from public, anon, authenticated;

create or replace function public.driver_open_requests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'passengers', r.passengers, 'note', r.note, 'created_at', r.created_at,
    'offers', (select count(*) from public.transfer_offers o where o.request_id = r.id),
    'best', (select min(price) from public.transfer_offers o where o.request_id = r.id),
    'my_price', (select price from public.transfer_offers o where o.request_id = r.id and o.driver_id = auth.uid())
  ) order by r.trip_date, r.created_at), '[]'::jsonb)
  from public.transfer_requests r
  where r.status = 'open' and r.trip_date >= current_date and auth.uid() is not null
    and public.driver_serves(auth.uid(), r.from_place, r.to_place)
$$;

create or replace function public.driver_my_offers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'price', o.price, 'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date,
    'time', r.trip_time, 'passengers', r.passengers, 'sent_at', o.created_at,
    'status', case when r.chosen_offer = o.id then 'won' when r.status = 'chosen' then 'lost'
                   when r.status = 'cancelled' then 'cancelled' when r.trip_date < current_date then 'expired' else 'waiting' end,
    'offers', (select count(*) from public.transfer_offers x where x.request_id = r.id),
    'best', (select min(price) from public.transfer_offers x where x.request_id = r.id),
    'name', case when r.chosen_offer = o.id then r.name end,
    'whatsapp', case when r.chosen_offer = o.id then r.whatsapp end,
    'note', case when r.chosen_offer = o.id then r.note end
  ) order by r.trip_date desc, o.created_at desc), '[]'::jsonb)
  from public.transfer_offers o join public.transfer_requests r on r.id = o.request_id
  where o.driver_id = auth.uid()
$$;

create or replace function public.tg_on_new_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d record; msg text;
begin
  msg := '🚖 <b>Новая заявка ' || new.code || '</b>' || chr(10)
    || public.tg_esc(new.from_place) || ' → ' || public.tg_esc(new.to_place) || chr(10)
    || to_char(new.trip_date, 'DD.MM.YYYY') || coalesce(', ' || new.trip_time, '') || ' · пассажиров: ' || new.passengers
    || coalesce(chr(10) || public.tg_esc(new.note), '') || chr(10) || chr(10)
    || 'Назовите свою цену: ' || public.setting('site_url') || '/cabinet';
  for d in
    select distinct p.tg_chat_id from public.profiles p
    join public.listings l on l.owner_id = p.id and l.kind = 'driver' and l.status = 'published'
    where p.tg_chat_id is not null and public.driver_serves(p.id, new.from_place, new.to_place)
  loop
    perform public.tg_send(d.tg_chat_id, msg);
  end loop;
  return new;
end $$;
