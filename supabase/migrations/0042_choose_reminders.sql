-- Tourist reminders 48 h and 24 h before the trip: drivers have sent prices, but no driver is chosen yet.
-- Hourly pg_cron job. The tourist gets Telegram (if linked on the request page) and e-mail (request or account e-mail);
-- admins get Telegram with «Написать туристу» (wa.me + ready RU/EN text), since most tourists left only WhatsApp.
alter table public.transfer_requests add column if not exists remind48_at timestamptz, add column if not exists remind24_at timestamptz;

-- the trip's moment in Bishkek time (no time given → 09:00)
create or replace function public.trip_at(p_date date, p_time text) returns timestamptz
language sql immutable set search_path to '' as $$
  select (p_date + coalesce(case when p_time ~ '^\d{1,2}:\d{2}' then substring(p_time from '^\d{1,2}:\d{2}')::time end, time '09:00'))
         at time zone 'Asia/Bishkek'
$$;

create or replace function public.remind_choose_driver() returns int
language plpgsql security definer set search_path to '' as $function$
declare r record; d record; n int := 0; hours int; link text; best int; cnt int; ru text; en text; mail text; wa text;
begin
  for r in
    select t.*, public.trip_at(t.trip_date, t.trip_time) as at from public.transfer_requests t
    where t.status = 'open'
      and exists (select 1 from public.transfer_offers o where o.request_id = t.id)
      and public.trip_at(t.trip_date, t.trip_time) > now()
      and (
        (t.remind48_at is null and t.remind24_at is null
          and public.trip_at(t.trip_date, t.trip_time) <= now() + interval '48 hours'
          and public.trip_at(t.trip_date, t.trip_time) > now() + interval '24 hours'
          and t.created_at < public.trip_at(t.trip_date, t.trip_time) - interval '48 hours')
        or (t.remind24_at is null and public.trip_at(t.trip_date, t.trip_time) <= now() + interval '24 hours'
          and t.created_at < public.trip_at(t.trip_date, t.trip_time) - interval '24 hours')
      )
  loop
    hours := case when r.at <= now() + interval '24 hours' then 24 else 48 end;
    select count(*), min(price) into cnt, best from public.transfer_offers where request_id = r.id;
    link := public.setting('site_url') || '/transfers/trip?t=' || r.token;
    ru := 'Issykkul.Biz: ваша поездка ' || r.code || ' (' || r.from_place || ' → ' || r.to_place || ', '
      || to_char(r.trip_date, 'DD.MM') || coalesce(' ' || r.trip_time, '') || ') — через ' || case when hours = 24 then '1 день' else '2 дня' end
      || '. Водители предложили цены: ' || cnt || ' (от ' || best || ' сом). Выберите водителя, иначе никто не приедет. После выбора вы увидите WhatsApp водителя: ' || link;
    en := 'Issykkul.Biz: your trip ' || r.code || ' is in ' || case when hours = 24 then '1 day' else '2 days' end
      || '. Drivers have sent ' || cnt || ' price(s), from ' || best || ' som. Please choose a driver, otherwise nobody will come. Then you will see the driver''s WhatsApp: ' || link;
    if r.tg_chat_id is not null then
      perform public.tg_send(r.tg_chat_id, '⏰ ' || public.tg_esc(ru) || chr(10) || chr(10) || public.tg_esc(en));
    end if;
    mail := coalesce(nullif(r.email, ''), (select p.email from public.profiles p where p.id = r.tourist_id));
    if mail is not null then
      perform public.notify_email_to(mail, 'Выберите водителя / Choose your driver — ' || r.code, ru || chr(10) || chr(10) || en);
    end if;
    wa := public.phone_digits(r.whatsapp);
    for d in select distinct p.tg_chat_id from public.profiles p where p.tg_chat_id is not null and p.role in ('admin', 'superadmin') loop
      perform public.tg_send(d.tg_chat_id, '⏰ <b>Турист не выбрал водителя: ' || r.code || '</b> — поездка через ' || round(extract(epoch from r.at - now()) / 3600) || ' ч.' || chr(10)
        || public.tg_esc(r.from_place) || ' → ' || public.tg_esc(r.to_place) || ', ' || to_char(r.trip_date, 'DD.MM.YYYY') || coalesce(' ' || r.trip_time, '')
        || chr(10) || 'Цен: ' || cnt || ', от ' || best || ' сом · ' || public.tg_esc(r.name)
        || case when r.tg_chat_id is not null then ' · Telegram ✓' else '' end || case when mail is not null then ' · e-mail ✓' else '' end
        || case when wa is not null then chr(10) || '✉️ <a href="https://wa.me/' || wa || '?text=' || public.url_encode(ru || chr(10) || chr(10) || en) || '">Написать туристу в WhatsApp</a>' else '' end);
    end loop;
    if hours = 24 then update public.transfer_requests set remind24_at = now() where id = r.id;
    else update public.transfer_requests set remind48_at = now() where id = r.id; end if;
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function public.remind_choose_driver() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'remind-choose-driver';
select cron.schedule('remind-choose-driver', '20 * * * *', 'select public.remind_choose_driver()');
