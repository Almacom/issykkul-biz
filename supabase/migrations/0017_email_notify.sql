-- E-mail to the agency (info@issykkul.biz) about new things to check:
-- claims on listings, new listings (dashboard or driver application), reviews waiting for approval, transfer requests.
-- The DB posts {subject, text} with pg_net to a Google Apps Script web app run as admin@issykkul.biz,
-- which sends the letter to info@ (script: supabase/email-notify.gs). The web-app URL is kept in Vault as
-- "notify_webhook_url"; while it is missing, nothing is sent.

create or replace function public.notify_email(p_subject text, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare url text;
begin
  select decrypted_secret into url from vault.decrypted_secrets where name = 'notify_webhook_url';
  if url is null then return; end if;
  perform net.http_post(
    url := url,
    body := jsonb_build_object('subject', left(p_subject, 200), 'text', left(p_text, 5000)),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
end $$;
revoke execute on function public.notify_email(text, text) from public, anon, authenticated;

create or replace function public.site() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.app_settings where key = 'site_url'), 'https://www.issykkul.biz')
$$;
revoke execute on function public.site() from public, anon, authenticated;

-- 1) a host claims a listing
create or replace function public.mail_on_claim() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l record; p record;
begin
  select name, slug into l from public.listings where id = new.listing_id;
  select email, full_name, phone into p from public.profiles where id = new.user_id;
  perform public.notify_email(
    'Заявка на объект: ' || coalesce(l.name, '?'),
    'Хозяин просит передать ему объект «' || coalesce(l.name, '?') || '».' || chr(10) || chr(10) ||
    'Кто: ' || coalesce(nullif(p.full_name, ''), '—') || ', ' || coalesce(p.email, '') || coalesce(', ' || nullif(p.phone, ''), '') || chr(10) ||
    coalesce('Сообщение: ' || nullif(new.message, '') || chr(10), '') || chr(10) ||
    'Страница объекта: ' || public.site() || '/stays/' || coalesce(l.slug, '') || chr(10) ||
    'Одобрить или отклонить: ' || public.site() || '/admin#claims');
  return new;
exception when others then return new; -- a mail problem never blocks the claim
end $$;
drop trigger if exists mail_claim on public.claims;
create trigger mail_claim after insert on public.claims for each row execute function public.mail_on_claim();

-- 2) a new listing waits for approval (added in the dashboard or sent from /become-driver)
create or replace function public.mail_on_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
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
    coalesce('Машина: ' || nullif(concat_ws(', ', d->>'vehicle', d->>'car', nullif(d->>'seats', '') || ' мест', d->>'plate'), '') || chr(10), '') ||
    coalesce('Где работает: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(d->'cities') x) || chr(10), '') ||
    coalesce('Описание: ' || left(d->>'description', 500) || chr(10), '') || chr(10) ||
    'Проверить: ' || public.site() || '/admin#pending');
  return new;
exception when others then return new;
end $$;
drop trigger if exists mail_listing on public.listings;
create trigger mail_listing after insert on public.listings for each row execute function public.mail_on_listing();

-- 3) a tourist's review waits for approval
create or replace function public.mail_on_review() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l text;
begin
  if new.status <> 'pending' then return new; end if;
  select name into l from public.listings where slug = new.listing_slug;
  perform public.notify_email(
    'Новый отзыв (' || new.rating || '★): ' || coalesce(l, new.listing_slug),
    new.author || coalesce(', ' || nullif(new.from_place, ''), '') || ' — ' || repeat('★', new.rating) || chr(10) ||
    coalesce(nullif(new.title, '') || chr(10), '') || chr(10) ||
    left(new.text, 2000) || chr(10) || chr(10) ||
    (case when coalesce(array_length(new.photos, 1), 0) > 0 then 'Фото: ' || array_length(new.photos, 1) || chr(10) else '' end) ||
    'Объект: ' || public.site() || '/stays/' || new.listing_slug || chr(10) ||
    'Одобрить или отклонить: ' || public.site() || '/admin#reviews');
  return new;
exception when others then return new;
end $$;
drop trigger if exists mail_review on public.reviews;
create trigger mail_review after insert on public.reviews for each row execute function public.mail_on_review();

-- 4) a transfer request
create or replace function public.mail_on_transfer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify_email(
    'Заявка на трансфер ' || new.code || ': ' || new.from_place || ' → ' || new.to_place,
    'Маршрут: ' || new.from_place || ' → ' || new.to_place || chr(10) ||
    'Дата: ' || to_char(new.trip_date, 'DD.MM.YYYY') || coalesce(', ' || nullif(new.trip_time, ''), '') || chr(10) ||
    'Пассажиров: ' || new.passengers || chr(10) ||
    'Турист: ' || new.name || ', WhatsApp ' || new.whatsapp || coalesce(', ' || nullif(new.email, ''), '') || chr(10) ||
    coalesce('Комментарий: ' || nullif(new.note, '') || chr(10), '') || chr(10) ||
    'Водители получили заявку. Все заявки: ' || public.site() || '/admin#transfers');
  return new;
exception when others then return new;
end $$;
drop trigger if exists mail_transfer on public.transfer_requests;
create trigger mail_transfer after insert on public.transfer_requests for each row execute function public.mail_on_transfer();
