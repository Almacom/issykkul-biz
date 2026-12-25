-- Every new driver price (and every price change) on an open request → admins get Telegram with
-- «Написать туристу в WhatsApp» (ready RU/EN text + trip link), whether or not the tourist linked Telegram.
-- Before (0046) only new prices for tourists without Telegram did: most tourists never heard about prices
-- (Dec 2026: 31 requests in 30 days, 17 with prices, none chosen). The admin presses the link and Send.

create or replace function public.tg_on_offer() returns trigger
language plpgsql security definer set search_path to '' as $function$
declare r record; drv text; link text; cnt int; best int; ru text; en text; mail text; wa text; d record; mailed boolean := false;
begin
  select * into r from public.transfer_requests where id = new.request_id;
  if r.id is null or r.status not in ('open', 'chosen') then return new; end if;
  if tg_op = 'UPDATE' and new.price is not distinct from old.price then return new; end if;
  select coalesce(l.name, p.full_name, 'Водитель') || coalesce(' · ' || (l.data->>'car'), '') into drv
    from public.profiles p left join public.listings l on l.id = new.listing_id where p.id = new.driver_id;
  link := public.setting('site_url') || '/transfers/trip?t=' || r.token;
  select count(*), min(price) into cnt, best from public.transfer_offers where request_id = r.id;

  if r.tg_chat_id is not null then
    perform public.tg_send(r.tg_chat_id,
      '💬 <b>' || to_char(new.price, 'FM999G999G999') || ' сом</b> за машину — ' || public.tg_esc(drv) || chr(10)
      || 'Заявка ' || r.code || ': ' || public.tg_esc(r.from_place) || ' → ' || public.tg_esc(r.to_place) || chr(10) || chr(10)
      || 'Все цены и выбор водителя: ' || link);
  end if;

  ru := 'Issykkul.Biz: по вашей заявке на трансфер ' || r.code || ' (' || r.from_place || ' → ' || r.to_place || ', '
    || to_char(r.trip_date, 'DD.MM') || coalesce(' ' || r.trip_time, '') || ') водители предложили цены: ' || cnt
    || ' (от ' || best || ' сом за машину). Посмотрите и выберите водителя — после выбора вы увидите его WhatsApp: ' || link;
  en := 'Issykkul.Biz: drivers have sent ' || cnt || ' price(s) for your transfer ' || r.code || ' (' || r.from_place || ' → ' || r.to_place
    || '), from ' || best || ' som per car. Choose a driver to see their WhatsApp: ' || link;

  mail := coalesce(nullif(r.email, ''), (select p.email from public.profiles p where p.id = r.tourist_id));
  if mail is not null and r.status = 'open' and (r.offer_mail_at is null or r.offer_mail_at < now() - interval '30 minutes') then
    perform public.notify_email_to(mail, 'Новая цена на трансфер / New transfer price — ' || r.code, ru || chr(10) || chr(10) || en);
    update public.transfer_requests set offer_mail_at = now() where id = r.id;
    mailed := true;
  end if;

  wa := public.phone_digits(r.whatsapp);
  if r.status = 'open' then
    for d in select distinct p.tg_chat_id from public.profiles p where p.tg_chat_id is not null and p.role in ('admin', 'superadmin') loop
      perform public.tg_send(d.tg_chat_id, '💬 <b>' || case when tg_op = 'UPDATE' then 'Цена изменена: ' else 'Новая цена ' end
        || to_char(new.price, 'FM999G999G999') || ' сом</b> — ' || r.code || chr(10)
        || 'Турист: ' || case when r.tg_chat_id is not null then 'Telegram ✓' else 'без Telegram' end
        || ', ' || case when mail is null then 'без e-mail' when mailed then 'письмо отправлено' else 'письмо было недавно' end || chr(10)
        || public.tg_esc(r.from_place) || ' → ' || public.tg_esc(r.to_place) || ', ' || to_char(r.trip_date, 'DD.MM.YYYY')
        || ' · ' || public.tg_esc(drv) || chr(10) || 'Цен всего: ' || cnt || ', от ' || best || ' сом · ' || public.tg_esc(r.name)
        || case when wa is not null then chr(10) || '✉️ <a href="https://wa.me/' || wa || '?text=' || public.url_encode(ru || chr(10) || chr(10) || en) || '">Написать туристу в WhatsApp</a>' else '' end);
    end loop;
  end if;
  return new;
end $function$;
