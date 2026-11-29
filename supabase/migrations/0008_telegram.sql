-- Telegram notifications for transfers via @IssykkulBizBot.
-- The bot token lives only in Supabase Vault (secret "telegram_bot_token"); the database sends messages
-- itself with pg_net. Telegram delivers updates to the site's /api/telegram, which forwards them to
-- tg_webhook() together with Telegram's secret header; the function checks it against app_settings.

create extension if not exists pg_net with schema extensions;

create table if not exists public.app_settings (key text primary key, value text not null);
alter table public.app_settings enable row level security; -- no policies: only definer functions read it
insert into public.app_settings (key, value) values
  ('site_url', 'https://issykkul-biz.aspnetall.workers.dev'),
  ('tg_bot', 'IssykkulBizBot'),
  ('tg_webhook_secret', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

alter table public.transfer_requests add column if not exists tg_link_code text unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
update public.transfer_requests set tg_link_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 16) where tg_link_code is null;

create or replace function public.setting(k text) returns text
language sql stable security definer set search_path = '' as $$ select value from public.app_settings where key = k $$;
revoke execute on function public.setting(text) from public, anon, authenticated;

-- send a message (fire-and-forget through pg_net)
create or replace function public.tg_send(p_chat bigint, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare tok text;
begin
  if p_chat is null then return; end if;
  select decrypted_secret into tok from vault.decrypted_secrets where name = 'telegram_bot_token';
  if tok is null then return; end if;
  perform net.http_post(
    url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
    body := jsonb_build_object('chat_id', p_chat, 'text', p_text, 'parse_mode', 'HTML', 'disable_web_page_preview', true),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
end $$;
revoke execute on function public.tg_send(bigint, text) from public, anon, authenticated;

create or replace function public.tg_esc(t text) returns text language sql immutable as $$
  select replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
$$;

-- point the bot at the site (run again after the domain switch: select public.tg_set_webhook();)
create or replace function public.tg_set_webhook() returns void
language plpgsql security definer set search_path = '' as $$
declare tok text;
begin
  select decrypted_secret into tok from vault.decrypted_secrets where name = 'telegram_bot_token';
  perform net.http_post(
    url := 'https://api.telegram.org/bot' || tok || '/setWebhook',
    body := jsonb_build_object('url', public.setting('site_url') || '/api/telegram', 'secret_token', public.setting('tg_webhook_secret'),
                               'allowed_updates', jsonb_build_array('message')),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
end $$;
revoke execute on function public.tg_set_webhook() from public, anon, authenticated;

-- driver: get a one-time code for t.me/<bot>?start=d<code>
create or replace function public.tg_link_driver_start() returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
  update public.profiles set tg_link_code = c where id = auth.uid();
  return c;
end $$;
grant execute on function public.tg_link_driver_start() to authenticated;
revoke execute on function public.tg_link_driver_start() from anon;

-- Telegram update → link a chat to a driver profile (/start d<code>) or a tourist's request (/start r<code>)
create or replace function public.tg_webhook(p_secret text, p_update jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare chat bigint; txt text; arg text; n int;
begin
  if p_secret is null or p_secret <> public.setting('tg_webhook_secret') then raise exception 'forbidden'; end if;
  chat := (p_update->'message'->'chat'->>'id')::bigint;
  txt := coalesce(p_update->'message'->>'text', '');
  if chat is null then return; end if;
  arg := substring(txt from '^/start\s+(\S+)');
  if arg like 'd%' then
    update public.profiles set tg_chat_id = chat, tg_link_code = null where tg_link_code = substr(arg, 2);
    get diagnostics n = row_count;
    perform public.tg_send(chat, case when n > 0
      then '✅ Готово! Сюда будут приходить новые заявки на трансфер и сообщения, когда турист выберет вас.'
      else 'Ссылка устарела. Нажмите «Подключить Telegram» в кабинете на сайте ещё раз.' end);
  elsif arg like 'r%' then
    update public.transfer_requests set tg_chat_id = chat where tg_link_code = substr(arg, 2);
    get diagnostics n = row_count;
    perform public.tg_send(chat, case when n > 0
      then '✅ Готово! Сюда будут приходить цены от водителей по вашей заявке.'
      else 'Заявка не найдена. Откройте её на сайте и нажмите «Получать цены в Telegram».' end);
  else
    perform public.tg_send(chat, 'Это бот Issykkul.Biz для трансферов на Иссык-Куль. Подключите его на сайте: '
      || public.setting('site_url') || '/transfers');
  end if;
end $$;
grant execute on function public.tg_webhook(text, jsonb) to anon, authenticated;

-- notifications ---------------------------------------------------------------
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
    where p.tg_chat_id is not null
  loop
    perform public.tg_send(d.tg_chat_id, msg);
  end loop;
  return new;
end $$;
drop trigger if exists tg_new_request on public.transfer_requests;
create trigger tg_new_request after insert on public.transfer_requests for each row execute function public.tg_on_new_request();

create or replace function public.tg_on_offer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; drv text;
begin
  select * into r from public.transfer_requests where id = new.request_id;
  if r.tg_chat_id is null or r.status = 'cancelled' then return new; end if;
  select coalesce(l.name, p.full_name, 'Водитель') || coalesce(' · ' || (l.data->>'car'), '') into drv
    from public.profiles p left join public.listings l on l.id = new.listing_id where p.id = new.driver_id;
  perform public.tg_send(r.tg_chat_id,
    '💬 <b>' || to_char(new.price, 'FM999G999G999') || ' сом</b> за машину — ' || public.tg_esc(drv) || chr(10)
    || 'Заявка ' || r.code || ': ' || public.tg_esc(r.from_place) || ' → ' || public.tg_esc(r.to_place) || chr(10) || chr(10)
    || 'Все цены и выбор водителя: ' || public.setting('site_url') || '/transfers/trip?t=' || r.token);
  return new;
end $$;
drop trigger if exists tg_offer on public.transfer_offers;
create trigger tg_offer after insert or update of price on public.transfer_offers for each row execute function public.tg_on_offer();

create or replace function public.tg_on_choice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare chat bigint; o record;
begin
  if new.chosen_offer is null or new.chosen_offer is not distinct from old.chosen_offer then return new; end if;
  select * into o from public.transfer_offers where id = new.chosen_offer;
  select tg_chat_id into chat from public.profiles where id = o.driver_id;
  perform public.tg_send(chat,
    '🎉 <b>Вас выбрали!</b> Заявка ' || new.code || chr(10)
    || public.tg_esc(new.from_place) || ' → ' || public.tg_esc(new.to_place) || ', ' || to_char(new.trip_date, 'DD.MM.YYYY') || coalesce(', ' || new.trip_time, '') || chr(10)
    || 'Цена: ' || to_char(o.price, 'FM999G999G999') || ' сом · пассажиров: ' || new.passengers || chr(10)
    || 'Турист: ' || public.tg_esc(new.name) || ', WhatsApp: ' || public.tg_esc(new.whatsapp)
    || coalesce(chr(10) || public.tg_esc(new.note), ''));
  return new;
end $$;
drop trigger if exists tg_choice on public.transfer_requests;
create trigger tg_choice after update of chosen_offer on public.transfer_requests for each row execute function public.tg_on_choice();

-- the tourist's request page also returns the Telegram link code and whether Telegram is connected
create or replace function public.get_transfer_request_tg(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', r.tg_link_code, 'on', r.tg_chat_id is not null, 'bot', public.setting('tg_bot'))
  from public.transfer_requests r where r.token = p_token
$$;
grant execute on function public.get_transfer_request_tg(uuid) to anon, authenticated;
