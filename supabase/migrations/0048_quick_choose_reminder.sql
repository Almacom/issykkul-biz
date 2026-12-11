-- Short-notice requests (made less than 24 h before the trip) never got the 48 h / 24 h «choose a driver» reminders.
-- Now: 2 h after the first price, if the tourist still has not chosen and the trip is more than 1 h away —
-- Telegram (if linked) + e-mail to the tourist, Telegram to admins with «Написать туристу в WhatsApp». Once per request.
alter table public.transfer_requests add column if not exists remind_quick_at timestamptz;

create or replace function public.remind_quick_choice() returns int
language plpgsql security definer set search_path to '' as $function$
declare r record; d record; n int := 0; link text; best int; cnt int; ru text; en text; mail text; wa text;
begin
  for r in
    select t.*, public.trip_at(t.trip_date, t.trip_time) as at,
      (select min(o.created_at) from public.transfer_offers o where o.request_id = t.id) as first_offer
    from public.transfer_requests t
    where t.status = 'open' and t.remind_quick_at is null
      and t.created_at >= public.trip_at(t.trip_date, t.trip_time) - interval '24 hours'
      and public.trip_at(t.trip_date, t.trip_time) > now() + interval '1 hour'
      and exists (select 1 from public.transfer_offers o where o.request_id = t.id and o.created_at <= now() - interval '2 hours')
  loop
    select count(*), min(price) into cnt, best from public.transfer_offers where request_id = r.id;
    link := public.setting('site_url') || '/transfers/trip?t=' || r.token;
    ru := 'Issykkul.Biz: ваша поездка ' || r.code || ' (' || r.from_place || ' → ' || r.to_place || ', '
      || to_char(r.trip_date, 'DD.MM') || coalesce(' ' || r.trip_time, '') || ') скоро. Водители предложили цены: ' || cnt
      || ' (от ' || best || ' сом за машину). Выберите водителя, иначе никто не приедет. После выбора вы увидите его WhatsApp: ' || link;
    en := 'Issykkul.Biz: your trip ' || r.code || ' is soon. Drivers have sent ' || cnt || ' price(s), from ' || best
      || ' som per car. Please choose a driver, otherwise nobody will come. Then you will see the driver''s WhatsApp: ' || link;
    if r.tg_chat_id is not null then
      perform public.tg_send(r.tg_chat_id, '⏰ ' || public.tg_esc(ru) || chr(10) || chr(10) || public.tg_esc(en));
    end if;
    mail := coalesce(nullif(r.email, ''), (select p.email from public.profiles p where p.id = r.tourist_id));
    if mail is not null then
      perform public.notify_email_to(mail, 'Выберите водителя / Choose your driver — ' || r.code, ru || chr(10) || chr(10) || en);
    end if;
    wa := public.phone_digits(r.whatsapp);
    for d in select distinct p.tg_chat_id from public.profiles p where p.tg_chat_id is not null and p.role in ('admin', 'superadmin') loop
      perform public.tg_send(d.tg_chat_id, '⏰ <b>Срочная заявка ' || r.code || ': турист не выбрал водителя</b> — поездка через '
        || round(extract(epoch from r.at - now()) / 3600) || ' ч.' || chr(10)
        || public.tg_esc(r.from_place) || ' → ' || public.tg_esc(r.to_place) || ', ' || to_char(r.trip_date, 'DD.MM.YYYY') || coalesce(' ' || r.trip_time, '')
        || chr(10) || 'Цен: ' || cnt || ', от ' || best || ' сом · ' || public.tg_esc(r.name)
        || case when r.tg_chat_id is not null then ' · Telegram ✓' else '' end || case when mail is not null then ' · e-mail ✓' else '' end
        || case when wa is not null then chr(10) || '✉️ <a href="https://wa.me/' || wa || '?text=' || public.url_encode(ru || chr(10) || chr(10) || en) || '">Написать туристу в WhatsApp</a>' else '' end);
    end loop;
    update public.transfer_requests set remind_quick_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function public.remind_quick_choice() from public, anon, authenticated;

select cron.unschedule('remind-quick-choice') where exists (select 1 from cron.job where jobname = 'remind-quick-choice');
select cron.schedule('remind-quick-choice', '*/15 * * * *', 'select public.remind_quick_choice()');
