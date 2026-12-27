-- Car rental catalogue (Dec 2026): each rental car is a listing kind = 'rental' with its own paid plan 'rental'
-- (1 000 som / month or 10 000 / year per car). Shown on /arenda-avto and /arenda-avto-karakol at build time:
-- published + (free period until 2027-02-01 or an active 'rental' plan). Owners add cars from /cabinet (pending →
-- admin approves in «Новые объекты»), pay on /cabinet/plan like the other plans.
alter table public.listings drop constraint listings_kind_check;
alter table public.listings add constraint listings_kind_check check (kind in ('stay', 'driver', 'rental'));
alter table public.listings drop constraint listings_plan_check;
alter table public.listings add constraint listings_plan_check check (plan in ('start', 'standard', 'premium', 'driver', 'rental'));
alter table public.subscriptions drop constraint subscriptions_plan_check;
alter table public.subscriptions add constraint subscriptions_plan_check check (plan in ('standard', 'premium', 'driver', 'rental'));
alter table public.plan_requests drop constraint plan_requests_plan_check;
alter table public.plan_requests add constraint plan_requests_plan_check check (plan in ('standard', 'premium', 'driver', 'rental'));

-- e-mail about a new pending listing: rental cars get their own subject and details
create or replace function public.mail_on_listing()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare who text; d jsonb := coalesce(new.data, '{}'::jsonb);
begin
  if new.status <> 'pending' then return new; end if;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = new.owner_id;
  perform public.notify_email(
    (case new.kind when 'driver' then 'Новый водитель: ' when 'rental' then 'Новая машина в прокат: ' else 'Новый объект: ' end) || new.name,
    (case new.kind when 'driver' then 'Анкета водителя ждёт проверки.' when 'rental' then 'Машина для каталога аренды ждёт проверки.' else 'Новый объект ждёт проверки.' end) || chr(10) || chr(10) ||
    'Название / имя: ' || new.name || chr(10) ||
    coalesce('Компания: ' || (d->>'firm') || chr(10), '') ||
    coalesce('WhatsApp: ' || new.whatsapp || chr(10), '') ||
    coalesce('E-mail: ' || (d->>'email') || chr(10), '') ||
    coalesce('Владелец в кабинете: ' || who || chr(10), '') ||
    coalesce('Посёлок: ' || (d->>'village') || chr(10), '') ||
    coalesce('Машина: ' || nullif(concat_ws(', ', d->>'vehicle', d->>'car', nullif(d->>'year', '') || ' г.', nullif(d->>'seats', '') || ' мест', case d->>'drive' when 'fwd' then 'передний привод' when 'rwd' then 'задний привод' when 'awd' then 'полный привод' when '4wd' then '4×4' end, d->>'plate'), '') || chr(10), '') ||
    coalesce('Цена в сутки: ' || (d->>'price') || ' ' || coalesce(d->>'currency', '') || chr(10), '') ||
    coalesce('Где работает: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(d->'cities') x) || chr(10), '') ||
    coalesce('Описание: ' || left(d->>'description', 500) || chr(10), '') || chr(10) ||
    'Проверить: ' || public.site() || '/admin#' || (case when new.kind = 'driver' then 'drivers' else 'pending' end));
  return new;
exception when others then return new;
end $function$;
