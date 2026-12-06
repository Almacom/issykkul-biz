-- «Разослать водителям в WhatsApp» in one click: for a new transfer request the admin gets wa.me links
-- (one per driver who serves the route) with the request text already written; the admin only presses «Отправить».
-- Nothing is sent automatically (no WhatsApp API): Telegram message to admins + /admin → «Трансферы».

create or replace function public.url_encode(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare b bytea := convert_to(coalesce(p, ''), 'UTF8'); r text := ''; i int; c int;
begin
  for i in 0 .. length(b) - 1 loop
    c := get_byte(b, i);
    if (c between 48 and 57) or (c between 65 and 90) or (c between 97 and 122) or c in (45, 46, 95, 126) then r := r || chr(c);
    else r := r || '%' || upper(lpad(to_hex(c), 2, '0')); end if;
  end loop;
  return r;
end $$;

-- drivers (published listings, not blocked) whose places include the route; also those who applied but never signed in
create or replace function public.wa_driver_links(p_request bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r record; site text := public.setting('site_url');
begin
  select * into r from public.transfer_requests where id = p_request;
  if r is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('name', x.name, 'phone', x.phone, 'tg', x.tg, 'registered', x.registered, 'offered', x.offered,
      'url', 'https://wa.me/' || public.phone_digits(x.phone) || '?text=' || public.url_encode(
        'Здравствуйте, ' || x.name || '! Новая заявка на трансфер ' || r.code || ': '
        || r.from_place || ' → ' || r.to_place || ', ' || to_char(r.trip_date, 'DD.MM') || coalesce(' ' || r.trip_time, '')
        || ', пассажиров: ' || r.passengers || '.' || chr(10)
        || case when x.registered then 'Назовите свою цену: ' || site || '/cabinet'
           else 'Чтобы назвать цену, войдите на ' || site || '/login → «Войти по коду из письма» (e-mail из анкеты).' end
        || case when public.driver_free_now() then chr(10) || 'Сейчас бесплатно.' else '' end))
      order by x.offered, x.tg, x.name)
    from (
      select distinct on (public.phone_digits(coalesce(l.whatsapp, p.phone, p.whatsapp)))
        coalesce(nullif(split_part(trim(l.name), ' ', 1), ''), 'водитель') as name,
        coalesce(l.whatsapp, p.phone, p.whatsapp) as phone,
        p.tg_chat_id is not null as tg,
        l.owner_id is not null as registered,
        exists (select 1 from public.transfer_offers o where o.request_id = r.id and o.listing_id = l.id) as offered
      from public.listings l
      left join public.profiles p on p.id = l.owner_id
      where l.kind = 'driver' and l.status = 'published'
        and public.phone_digits(coalesce(l.whatsapp, p.phone, p.whatsapp)) is not null
        and not public.is_blocked(coalesce(l.whatsapp, p.phone, p.whatsapp), coalesce(p.email, l.data->>'email'))
        and (jsonb_array_length(coalesce(l.data->'cities', '[]'::jsonb)) = 0
             or exists (select 1 from jsonb_array_elements_text(l.data->'cities') c where c in (r.from_place, r.to_place)))
    ) x), '[]'::jsonb);
end $$;
revoke execute on function public.wa_driver_links(bigint) from public, anon, authenticated;

create or replace function public.admin_wa_links(p_request bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return public.wa_driver_links(p_request);
end $$;
grant execute on function public.admin_wa_links(bigint) to authenticated;

-- new request → drivers (as before) and admins: + links «написать водителю в WhatsApp»
create or replace function public.tg_on_new_request()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare d record; msg text; links text := ''; x jsonb; n int := 0;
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
  for x in select * from jsonb_array_elements(public.wa_driver_links(new.id)) loop
    n := n + 1;
    if n <= 12 then
      links := links || chr(10) || '• <a href="' || (x->>'url') || '">' || public.tg_esc(x->>'name') || '</a> '
        || public.tg_esc(x->>'phone')
        || case when (x->>'tg')::boolean then ' · Telegram ✓' when not (x->>'registered')::boolean then ' · не вошёл на сайт' else '' end;
    end if;
  end loop;
  if n > 12 then links := links || chr(10) || '…и ещё ' || (n - 12) || ' — в админке'; end if;
  for d in select distinct p.tg_chat_id from public.profiles p where p.tg_chat_id is not null and p.role in ('admin', 'superadmin')
  loop
    perform public.tg_send(d.tg_chat_id, msg || chr(10) || 'Турист: ' || public.tg_esc(new.name)
      || ', WhatsApp https://wa.me/' || regexp_replace(new.whatsapp, '\D', '', 'g')
      || case when n > 0 then chr(10) || chr(10) || '📲 <b>Разослать водителям в WhatsApp</b> (нажмите имя → «Отправить»):' || links else '' end
      || chr(10) || chr(10) || 'Все заявки: ' || public.setting('site_url') || '/admin#transfers');
  end loop;
  return new;
end $function$;
