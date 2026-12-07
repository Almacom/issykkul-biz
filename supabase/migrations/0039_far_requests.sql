-- Transfer requests far in the future (> 21 days): drivers rarely price them early.
-- * phone_digits() turns Kyrgyz local numbers (0501 922 727 / 501 922 727) into 996… so wa.me links work.
-- * The admins' Telegram message for a far trip says so, gives a «Написать туристу» WhatsApp link with a
--   ready RU/EN text, and leaves the driver WhatsApp links for the reminder.
-- * pg_cron, daily 03:05 UTC (09:05 Bishkek): open requests whose trip is in 14 days and that were created
--   earlier than that go out again to drivers (Telegram) and to admins with the driver WhatsApp links.

drop function if exists public.tg_broadcast_request(uuid, boolean);

create or replace function public.phone_digits(p text) returns text
language sql immutable set search_path to '' as $$
  select case
    when d ~ '^0\d{9}$' then '996' || substr(d, 2)
    when d ~ '^[2-9]\d{8}$' then '996' || d
    else d end
  from (select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') as d) s
$$;

create or replace function public.far_trip(p_date date) returns boolean
language sql stable set search_path to '' as $$ select p_date > current_date + 21 $$;

create or replace function public.tg_broadcast_request(p_id bigint, p_reminder boolean)
returns void language plpgsql security definer set search_path to '' as $function$
declare r public.transfer_requests; d record; msg text; links text := ''; x jsonb; n int := 0;
  far boolean; days int; remind text; tourist_text text; tail text;
begin
  select * into r from public.transfer_requests where id = p_id;
  if not found then return; end if;
  days := r.trip_date - current_date;
  far := not p_reminder and public.far_trip(r.trip_date);
  remind := to_char(r.trip_date - 14, 'DD.MM.YYYY');
  msg := case when p_reminder then '⏰ <b>Напоминание: заявка ' || r.code || '</b> — поездка через ' || days || ' дн., цен пока нет'
              else '🚖 <b>Новая заявка ' || r.code || '</b>' end || chr(10)
    || public.tg_esc(r.from_place) || ' → ' || public.tg_esc(r.to_place) || chr(10)
    || to_char(r.trip_date, 'DD.MM.YYYY') || coalesce(', ' || r.trip_time, '') || ' · пассажиров: ' || r.passengers
    || coalesce(chr(10) || public.tg_esc(r.note), '');
  for d in
    select distinct p.tg_chat_id from public.profiles p
    join public.listings l on l.owner_id = p.id and l.kind = 'driver' and l.status = 'published'
    where p.tg_chat_id is not null and p.role not in ('admin', 'superadmin')
      and public.driver_serves(p.id, r.from_place, r.to_place)
  loop
    perform public.tg_send(d.tg_chat_id, msg || chr(10) || chr(10) || 'Назовите свою цену: ' || public.setting('site_url') || '/cabinet');
  end loop;
  if not far then
    for x in select * from jsonb_array_elements(public.wa_driver_links(r.id)) loop
      n := n + 1;
      if n <= 12 then
        links := links || chr(10) || '• <a href="' || (x->>'url') || '">' || public.tg_esc(x->>'name') || '</a> '
          || public.tg_esc(x->>'phone')
          || case when (x->>'tg')::boolean then ' · Telegram ✓' when not (x->>'registered')::boolean then ' · не вошёл на сайт' else '' end;
      end if;
    end loop;
    if n > 12 then links := links || chr(10) || '…и ещё ' || (n - 12) || ' — в админке'; end if;
    tail := case when n > 0 then chr(10) || chr(10) || '📲 <b>Разослать водителям в WhatsApp</b> (нажмите имя → «Отправить»):' || links else '' end;
  else
    tourist_text := 'Здравствуйте! Это Issykkul.Biz. Ваша заявка на трансфер ' || r.code || ' (' || r.from_place || ' → ' || r.to_place
      || ', ' || to_char(r.trip_date, 'DD.MM.YYYY') || ') получена. До поездки ещё далеко, поэтому водители обычно присылают цены за 1–2 недели до даты — ориентировочно с '
      || remind || '. Мы напомним водителям, а цены появятся на странице заявки: ' || public.setting('site_url') || '/transfers/trip?t=' || r.token
      || chr(10) || chr(10) || 'Hello! This is Issykkul.Biz. We have received your transfer request ' || r.code
      || '. Drivers usually send prices 1–2 weeks before the trip — roughly from ' || remind
      || '. We will remind them; the prices will appear on your request page (link above).';
    tail := chr(10) || chr(10) || '⏳ <b>Поездка через ' || days || ' дн.</b> Водители редко называют цену так рано. '
      || 'Ссылки для рассылки водителям в WhatsApp придут ' || remind || ' (за 14 дней), водителям с Telegram заявка уже ушла.'
      || chr(10) || '✉️ <a href="https://wa.me/' || coalesce(public.phone_digits(r.whatsapp), '') || '?text=' || public.url_encode(tourist_text)
      || '">Написать туристу</a> (готовый текст: цены придут ближе к дате)';
  end if;
  for d in select distinct p.tg_chat_id from public.profiles p where p.tg_chat_id is not null and p.role in ('admin', 'superadmin')
  loop
    perform public.tg_send(d.tg_chat_id, msg || chr(10) || 'Турист: ' || public.tg_esc(r.name)
      || ', WhatsApp https://wa.me/' || coalesce(public.phone_digits(r.whatsapp), '')
      || tail || chr(10) || chr(10) || 'Все заявки: ' || public.setting('site_url') || '/admin#transfers');
  end loop;
end $function$;

create or replace function public.tg_on_new_request()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  perform public.tg_broadcast_request(new.id, false);
  return new;
end $function$;

create or replace function public.remind_far_requests() returns int
language plpgsql security definer set search_path to '' as $function$
declare r record; n int := 0;
begin
  for r in
    select t.id from public.transfer_requests t
    where t.status = 'open' and t.trip_date = current_date + 14 and t.created_at::date < current_date
      and not exists (select 1 from public.transfer_offers o where o.request_id = t.id)
  loop
    perform public.tg_broadcast_request(r.id, true);
    n := n + 1;
  end loop;
  return n;
end $function$;

revoke all on function public.tg_broadcast_request(bigint, boolean) from public, anon, authenticated;
revoke all on function public.remind_far_requests() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'remind-far-requests';
select cron.schedule('remind-far-requests', '5 3 * * *', 'select public.remind_far_requests()');
