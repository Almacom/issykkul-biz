-- Free period for drivers: until app_settings.driver_free_until (exclusive) any published driver listing
-- may send prices without a paid "driver" plan. Keep DRIVER_FREE_UNTIL in src/lib/data.ts the same.
-- Admins with Telegram linked also get every new transfer request (with the tourist's WhatsApp).
insert into public.app_settings (key, value) values ('driver_free_until', '2027-02-01')
  on conflict (key) do update set value = excluded.value;

create or replace function public.driver_free_now() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(current_date < nullif(public.setting('driver_free_until'), '')::date, false)
$$;

create or replace function public.active_driver_listing(uid uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.listings
  where owner_id = uid and kind = 'driver' and status = 'published'
    and (public.driver_free_now() or (plan = 'driver' and (plan_until is null or plan_until >= current_date)))
  order by id limit 1
$$;

create or replace function public.tg_on_new_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d record; msg text;
begin
  msg := '🚖 <b>Новая заявка ' || new.code || '</b>' || chr(10)
    || public.tg_esc(new.from_place) || ' → ' || public.tg_esc(new.to_place) || chr(10)
    || to_char(new.trip_date, 'DD.MM.YYYY') || coalesce(', ' || new.trip_time, '') || ' · пассажиров: ' || new.passengers
    || coalesce(chr(10) || public.tg_esc(new.note), '');
  for d in
    select distinct p.tg_chat_id from public.profiles p
    join public.listings l on l.owner_id = p.id and l.kind = 'driver' and l.status = 'published'
    where p.tg_chat_id is not null and p.role not in ('admin', 'superadmin')
      and public.driver_serves(p.id, new.from_place, new.to_place)
  loop
    perform public.tg_send(d.tg_chat_id, msg || chr(10) || chr(10) || 'Назовите свою цену: ' || public.setting('site_url') || '/cabinet');
  end loop;
  -- admins: the same plus the tourist's contact, so they can help when no driver answers
  for d in select distinct p.tg_chat_id from public.profiles p where p.tg_chat_id is not null and p.role in ('admin', 'superadmin')
  loop
    perform public.tg_send(d.tg_chat_id, msg || chr(10) || 'Турист: ' || public.tg_esc(new.name)
      || ', WhatsApp https://wa.me/' || regexp_replace(new.whatsapp, '\D', '', 'g')
      || chr(10) || chr(10) || 'Все заявки: ' || public.setting('site_url') || '/admin#transfers');
  end loop;
  return new;
end $$;
