-- Start plan without the agency WhatsApp (Dec 2026, owner's decision): a Start stay page shows only the
-- "ask about free rooms" form, and every inquiry goes straight to the host (dashboard + e-mail).
-- Standard / Premium add the host's own WhatsApp / Telegram / phone buttons on top of the form.

-- 1) Migrated stays that carry the agency number instead of the host's (no host account, no paid period) → Start.
update public.listings
set plan = 'start'
where kind <> 'driver' and plan = 'standard' and plan_until is null and owner_id is null
  and regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g') = '996709009004';

-- 2) E-mail to any address (the Apps Script web app accepts "to" since Dec 2026, see supabase/email-notify.gs).
create or replace function public.notify_email_to(p_to text, p_subject text, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare url text;
begin
  if coalesce(p_to, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return; end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'notify_webhook_url';
  if url is null then return; end if;
  perform net.http_post(
    url := url,
    body := jsonb_build_object('to', p_to, 'subject', left(p_subject, 200), 'text', left(p_text, 5000)),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
end $$;
revoke execute on function public.notify_email_to(text, text, text) from public, anon, authenticated;

-- 3) A new inquiry: to the host's e-mail when the stay has a host account, otherwise to info@ (we pass it on).
create or replace function public.mail_on_inquiry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l record; p record; body text; wa text;
begin
  select name, plan, owner_id into l from public.listings where slug = new.listing_slug;
  select email, full_name into p from public.profiles where id = l.owner_id;
  wa := regexp_replace(new.whatsapp, '\D', '', 'g');
  body :=
    'Имя: ' || new.name || chr(10) ||
    'WhatsApp: ' || new.whatsapp || ' — написать: https://wa.me/' || wa || chr(10) ||
    coalesce('Даты: ' || to_char(new.date_from, 'DD.MM.YYYY') || coalesce(' — ' || to_char(new.date_to, 'DD.MM.YYYY'), '') || chr(10), '') ||
    coalesce('Гостей: ' || new.guests || chr(10), '') ||
    coalesce('Сообщение: ' || new.message || chr(10), '');
  if p.email is not null then
    perform public.notify_email_to(p.email,
      'Новая заявка: ' || coalesce(l.name, new.listing_slug),
      'Здравствуйте' || coalesce(', ' || nullif(p.full_name, ''), '') || '!' || chr(10) || chr(10) ||
      'Турист спрашивает о свободных местах в «' || coalesce(l.name, new.listing_slug) || '» на Issykkul.Biz.' || chr(10) || chr(10) ||
      body || chr(10) ||
      'Ответьте туристу в WhatsApp. Все заявки: ' || public.site() || '/cabinet' || chr(10) ||
      'Issykkul.Biz не берёт комиссию — вы договариваетесь с гостем напрямую.');
  else
    perform public.notify_email(
      'Заявка на жильё: ' || coalesce(l.name, new.listing_slug),
      'Турист спрашивает о свободных местах в «' || coalesce(l.name, new.listing_slug) || '».' || chr(10) || chr(10) ||
      body || chr(10) ||
      'У объекта нет хозяина в кабинете — передайте заявку хозяину или ответьте туристу сами.' || chr(10) ||
      'Тариф объекта: ' || coalesce(l.plan, '—') || chr(10) ||
      'Страница: ' || public.site() || '/stays/' || new.listing_slug || chr(10) ||
      'Все заявки: ' || public.site() || '/admin#inquiries');
  end if;
  return new;
exception when others then return new;
end $$;
