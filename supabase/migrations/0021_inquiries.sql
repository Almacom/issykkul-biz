-- Booking questions from a stay page ("Узнать о свободных местах"): the tourist leaves dates, guests and a WhatsApp.
-- The host sees them in /cabinet, the admin in /admin, and info@ gets an e-mail (notify_email, 0017).
create table if not exists public.inquiries (
  id bigint generated always as identity primary key,
  listing_slug text not null,
  name text not null check (char_length(name) between 2 and 60),
  whatsapp text not null check (char_length(whatsapp) between 7 and 30),
  date_from date,
  date_to date,
  guests text check (char_length(guests) <= 40),
  message text check (char_length(message) <= 1000),
  status text not null default 'new' check (status in ('new', 'answered', 'closed')),
  created_at timestamptz not null default now()
);
create index if not exists inquiries_slug_idx on public.inquiries (listing_slug, created_at desc);
alter table public.inquiries enable row level security;
-- reading: the listing's owner and admins; writing goes through create_inquiry()
drop policy if exists "owner and admin read inquiries" on public.inquiries;
create policy "owner and admin read inquiries" on public.inquiries for select using (
  public.is_admin() or exists (select 1 from public.listings l where l.slug = listing_slug and l.owner_id = auth.uid()));
drop policy if exists "owner and admin update inquiries" on public.inquiries;
create policy "owner and admin update inquiries" on public.inquiries for update using (
  public.is_admin() or exists (select 1 from public.listings l where l.slug = listing_slug and l.owner_id = auth.uid()));

create or replace function public.create_inquiry(
  p_slug text, p_name text, p_whatsapp text, p_from date, p_to date, p_guests text, p_message text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'bad_name'; end if;
  if coalesce(p_whatsapp, '') !~ '^\+?[0-9 ()-]{7,20}$' then raise exception 'bad_whatsapp'; end if;
  if p_from is not null and p_from < current_date then raise exception 'date_in_past'; end if;
  if p_from is not null and p_to is not null and p_to < p_from then raise exception 'bad_dates'; end if;
  if (select count(*) from inquiries where regexp_replace(whatsapp, '\D', '', 'g') = regexp_replace(p_whatsapp, '\D', '', 'g')
        and created_at > now() - interval '1 day') >= 5 then raise exception 'too_many'; end if;
  insert into inquiries (listing_slug, name, whatsapp, date_from, date_to, guests, message)
  values (p_slug, left(trim(p_name), 60), trim(p_whatsapp), p_from, p_to, left(nullif(trim(p_guests), ''), 40), left(nullif(trim(p_message), ''), 1000));
end $$;
revoke all on function public.create_inquiry from public;
grant execute on function public.create_inquiry to anon, authenticated;

create or replace function public.mail_on_inquiry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l record; host text;
begin
  select name, plan, owner_id into l from public.listings where slug = new.listing_slug;
  select coalesce(nullif(full_name, ''), email) || coalesce(', ' || nullif(phone, ''), '') into host from public.profiles where id = l.owner_id;
  perform public.notify_email(
    'Заявка на жильё: ' || coalesce(l.name, new.listing_slug),
    'Турист спрашивает о свободных местах в «' || coalesce(l.name, new.listing_slug) || '».' || chr(10) || chr(10) ||
    'Имя: ' || new.name || chr(10) || 'WhatsApp: ' || new.whatsapp || chr(10) ||
    coalesce('Даты: ' || to_char(new.date_from, 'DD.MM.YYYY') || coalesce(' — ' || to_char(new.date_to, 'DD.MM.YYYY'), '') || chr(10), '') ||
    coalesce('Гостей: ' || new.guests || chr(10), '') ||
    coalesce('Сообщение: ' || new.message || chr(10), '') || chr(10) ||
    coalesce('Хозяин (видит заявку в кабинете): ' || host || chr(10), 'У объекта нет хозяина в кабинете — ответьте туристу сами.' || chr(10)) ||
    'Тариф объекта: ' || coalesce(l.plan, '—') || chr(10) ||
    'Страница: ' || public.site() || '/stays/' || new.listing_slug || chr(10) ||
    'Все заявки: ' || public.site() || '/admin#inquiries');
  return new;
exception when others then return new;
end $$;
drop trigger if exists mail_inquiry on public.inquiries;
create trigger mail_inquiry after insert on public.inquiries for each row execute function public.mail_on_inquiry();
