-- Admins' Telegram about a new request: the WhatsApp links to drivers in separate messages (4 per message).
-- With ~10 links in one message Telegram answered ENTITIES_TOO_LONG and the admins got nothing (IK-50243).
CREATE OR REPLACE FUNCTION public.tg_broadcast_request(p_id bigint, p_reminder boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.transfer_requests; d record; msg text; links text := ''; x jsonb; n int := 0;
  far boolean; days int; chunks text[] := '{}'; c text; part int; remind text; tourist_text text; tail text;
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
    -- one wa.me link with the request text is ~1 000 chars: Telegram refuses a message with ~10 of them
    -- (ENTITIES_TOO_LONG), so the links go in separate messages, 4 per message, after the request itself
    for x in select * from jsonb_array_elements(public.wa_driver_links(r.id)) loop
      n := n + 1;
      if n <= 24 then
        links := links || chr(10) || '• <a href="' || (x->>'url') || '">' || public.tg_esc(x->>'name') || '</a> '
          || public.tg_esc(x->>'phone')
          || case when (x->>'tg')::boolean then ' · Telegram ✓' when not (x->>'registered')::boolean then ' · не вошёл на сайт' else '' end;
        if n % 4 = 0 then chunks := chunks || links; links := ''; end if;
      end if;
    end loop;
    if links <> '' then chunks := chunks || links; end if;
    if n > 24 then chunks := chunks || (chr(10) || '…и ещё ' || (n - 24) || ' — в админке'); end if;
    tail := case when n > 0 then chr(10) || chr(10) || '📲 <b>Разослать водителям в WhatsApp</b> — ссылки (' || n || ') в следующих сообщениях' else '' end;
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
    part := 0;
    foreach c in array chunks loop
      part := part + 1;
      perform public.tg_send(d.tg_chat_id, '📲 <b>' || r.code || '</b> — водителям в WhatsApp (нажмите имя → «Отправить»)'
        || case when array_length(chunks, 1) > 1 then ', ' || part || '/' || array_length(chunks, 1) else '' end || ':' || c);
    end loop;
  end loop;
end $function$
;
