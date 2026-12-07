-- wa.me links: Kazakhstan / Russia numbers typed with the local 8 (8 771 396 4791) → 7…; same rules as waNumber() in src/lib/phone.ts.
create or replace function public.phone_digits(p text) returns text
language sql immutable set search_path to '' as $$
  select case
    when d ~ '^0\d{9}$' then '996' || substr(d, 2)
    when d ~ '^[2-9]\d{8}$' then '996' || d
    when d ~ '^8\d{10}$' then '7' || substr(d, 2)
    else d end
  from (select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') as d) s
$$;

-- the host's e-mail about an inquiry links the tourist's WhatsApp in the international format too
create or replace function public.mail_on_inquiry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l record; p record; body text; wa text;
begin
  select name, plan, owner_id into l from public.listings where slug = new.listing_slug;
  select email, full_name into p from public.profiles where id = l.owner_id;
  wa := public.phone_digits(new.whatsapp);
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
