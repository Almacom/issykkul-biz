-- Transfers with tourist accounts, trip completion and two-way ratings.
--  * New role "tourist" (registration on /register). Sending a transfer request needs a signed-in account;
--    the request belongs to it (tourist_id) and only that account (or an admin) can open, choose, cancel and rate it.
--    Older requests without an owner still open by their token link.
--  * The chosen driver marks the trip as done (status "completed") and may rate the tourist;
--    the tourist rates the driver once the trip is completed or its date has come.
--  * Ratings (1–5 + optional text) live in transfer_ratings; drivers' averages show with their offers,
--    tourists' averages show to drivers with new requests.
--  * «Супер-водитель» badge: 10+ completed trips with an average rating of 4.5+.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('owner', 'driver', 'tourist', 'admin', 'superadmin'));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ph text := nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '[^0-9+() -]', '', 'g'), '');
begin
  insert into public.profiles (id, full_name, email, role, phone)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', ''), 80),
    lower(new.email),
    coalesce(
      (select a.role from public.admin_emails a where a.email = lower(new.email)),
      case when new.raw_user_meta_data->>'role' in ('owner', 'driver', 'tourist') then new.raw_user_meta_data->>'role' end,
      'owner'
    ),
    left(ph, 30)
  );
  return new;
end $$;

alter table public.transfer_requests add column if not exists tourist_id uuid references public.profiles on delete set null;
alter table public.transfer_requests add column if not exists completed_at timestamptz;
create index if not exists transfer_requests_tourist on public.transfer_requests (tourist_id);
alter table public.transfer_requests drop constraint if exists transfer_requests_status_check;
alter table public.transfer_requests add constraint transfer_requests_status_check check (status in ('open', 'chosen', 'completed', 'cancelled'));

create table if not exists public.transfer_ratings (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.transfer_requests on delete cascade,
  author_role text not null check (author_role in ('tourist', 'driver')),
  author_id uuid references public.profiles on delete set null,
  target_id uuid references public.profiles on delete set null,   -- the driver (rated by the tourist) or the tourist
  rating int not null check (rating between 1 and 5),
  text text check (char_length(text) <= 1000),
  created_at timestamptz not null default now(),
  unique (request_id, author_role)
);
create index if not exists transfer_ratings_target on public.transfer_ratings (target_id);
alter table public.transfer_ratings enable row level security;
drop policy if exists "admin reads ratings" on public.transfer_ratings;
create policy "admin reads ratings" on public.transfer_ratings for select using (public.is_admin());
drop policy if exists "admin manages ratings" on public.transfer_ratings;
create policy "admin manages ratings" on public.transfer_ratings for delete using (public.is_admin());

-- average and count of the ratings a person received in one role
create or replace function public.person_rating(p_uid uuid, p_role text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('avg', round(avg(rating)::numeric, 1), 'n', count(*))
  from public.transfer_ratings where target_id = p_uid and author_role = p_role
$$;
revoke execute on function public.person_rating(uuid, text) from public, anon, authenticated;

-- "Супер-водитель": 10+ completed trips and an average tourist rating of 4.5 or more
create or replace function public.driver_completed(p_uid uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.transfer_requests x join public.transfer_offers y on y.id = x.chosen_offer
  where y.driver_id = p_uid and x.status = 'completed'
$$;
revoke execute on function public.driver_completed(uuid) from public, anon, authenticated;
create or replace function public.is_super_driver(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.driver_completed(p_uid) >= 10
     and coalesce((select avg(rating) from public.transfer_ratings where target_id = p_uid and author_role = 'tourist'), 0) >= 4.5
$$;
revoke execute on function public.is_super_driver(uuid) from public, anon, authenticated;

-- who may open a request page: its tourist, an admin; old requests without an account: anyone with the link
create or replace function public.can_see_trip(p_tourist uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_tourist is null or p_tourist = auth.uid() or public.is_admin()
$$;
revoke execute on function public.can_see_trip(uuid) from public, anon;

create or replace function public.create_transfer_request(
  p_from text, p_to text, p_date date, p_time text, p_passengers int, p_note text, p_name text, p_whatsapp text, p_email text
) returns table (code text, token uuid)
language plpgsql security definer set search_path = '' as $$
declare c text; t uuid; uid uuid := auth.uid(); em text;
begin
  if uid is null then raise exception 'auth_required'; end if;
  if p_date < current_date then raise exception 'date_in_past'; end if;
  if (select count(*) from public.transfer_requests r where (r.tourist_id = uid or r.whatsapp = p_whatsapp) and r.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many_requests';
  end if;
  select p.email into em from public.profiles p where p.id = uid;
  loop
    c := 'IK-' || lpad((floor(random() * 90000) + 10000)::int::text, 5, '0');
    exit when not exists (select 1 from public.transfer_requests r where r.code = c);
  end loop;
  insert into public.transfer_requests (code, from_place, to_place, trip_date, trip_time, passengers, note, name, whatsapp, email, tourist_id)
  values (c, trim(p_from), trim(p_to), p_date, nullif(trim(p_time), ''), p_passengers, nullif(trim(p_note), ''), trim(p_name), trim(p_whatsapp),
          coalesce(nullif(trim(p_email), ''), em), uid)
  returning transfer_requests.token into t;
  -- keep the WhatsApp in the profile for the next request
  update public.profiles p set phone = left(trim(p_whatsapp), 30) where p.id = uid and coalesce(p.phone, '') = '';
  return query select c, t;
end $$;
revoke execute on function public.create_transfer_request(text, text, date, text, int, text, text, text, text) from anon;

create or replace function public.get_transfer_request(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'passengers', r.passengers, 'note', r.note, 'name', r.name, 'status', r.status, 'chosen', r.chosen_offer,
    'created_at', r.created_at, 'completed_at', r.completed_at,
    'can_rate', r.status = 'completed' or (r.status = 'chosen' and r.trip_date <= current_date),
    'my_rating', (select jsonb_build_object('rating', x.rating, 'text', x.text) from public.transfer_ratings x
                  where x.request_id = r.id and x.author_role = 'tourist'),
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'price', o.price, 'note', o.note, 'created_at', o.created_at,
        'driver', coalesce(l.name, p.full_name, 'Водитель'),
        'car', l.data->>'car', 'seats', l.data->>'seats', 'vehicle', l.data->>'vehicle',
        'company', coalesce((l.data->>'company')::boolean, false),
        'photos', coalesce(l.data->'photos', '[]'::jsonb),
        'languages', coalesce(l.data->'languages', '[]'::jsonb),
        'cities', coalesce(l.data->'cities', '[]'::jsonb),
        'about', l.data->>'description',
        'since', l.created_at,
        'trips', public.driver_completed(o.driver_id),
        'super', public.is_super_driver(o.driver_id),
        'rating', public.person_rating(o.driver_id, 'tourist'),
        'reviews', coalesce((select jsonb_agg(jsonb_build_object('rating', z.rating, 'text', z.text, 'date', z.created_at::date) order by z.created_at desc)
                    from (select * from public.transfer_ratings z where z.target_id = o.driver_id and z.author_role = 'tourist'
                          and coalesce(z.text, '') <> '' order by z.created_at desc limit 5) z), '[]'::jsonb),
        'whatsapp', case when r.chosen_offer = o.id then coalesce(l.whatsapp, p.whatsapp, p.phone) end,
        'phone', case when r.chosen_offer = o.id then coalesce(l.phone, p.phone) end,
        'plate', case when r.chosen_offer = o.id then l.data->>'plate' end
      ) order by o.price, o.created_at)
      from public.transfer_offers o
      join public.profiles p on p.id = o.driver_id
      left join public.listings l on l.id = o.listing_id
      where o.request_id = r.id), '[]'::jsonb)
  )
  from public.transfer_requests r where r.token = p_token and public.can_see_trip(r.tourist_id)
$$;

create or replace function public.get_transfer_request_tg(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', r.tg_link_code, 'on', r.tg_chat_id is not null, 'bot', public.setting('tg_bot'))
  from public.transfer_requests r where r.token = p_token and public.can_see_trip(r.tourist_id)
$$;

create or replace function public.choose_transfer_offer(p_token uuid, p_offer bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.transfer_requests where token = p_token;
  if r is null or not public.can_see_trip(r.tourist_id) then raise exception 'not_found'; end if;
  if r.status in ('cancelled', 'completed') then raise exception 'closed'; end if;
  if not exists (select 1 from public.transfer_offers o where o.id = p_offer and o.request_id = r.id) then raise exception 'bad_offer'; end if;
  update public.transfer_requests set status = 'chosen', chosen_offer = p_offer where id = r.id;
end $$;

create or replace function public.cancel_transfer_request(p_token uuid) returns void
language sql security definer set search_path = '' as $$
  update public.transfer_requests set status = 'cancelled'
  where token = p_token and status in ('open', 'chosen') and public.can_see_trip(tourist_id)
$$;

-- the tourist's own requests (cabinet, /transfers)
create or replace function public.my_transfer_requests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'code', r.code, 'token', r.token, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'status', r.status, 'offers', (select count(*) from public.transfer_offers o where o.request_id = r.id),
    'best', (select min(price) from public.transfer_offers o where o.request_id = r.id),
    'to_rate', (r.status = 'completed' or (r.status = 'chosen' and r.trip_date <= current_date))
               and not exists (select 1 from public.transfer_ratings x where x.request_id = r.id and x.author_role = 'tourist')
  ) order by r.trip_date desc, r.created_at desc), '[]'::jsonb)
  from public.transfer_requests r where r.tourist_id = auth.uid() and auth.uid() is not null
$$;
grant execute on function public.my_transfer_requests() to authenticated;

-- tourist rates the chosen driver (once; may correct it later)
create or replace function public.rate_driver(p_token uuid, p_rating int, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; d uuid;
begin
  select * into r from public.transfer_requests where token = p_token;
  if r is null or r.tourist_id is distinct from auth.uid() then raise exception 'not_found'; end if;
  if not (r.status = 'completed' or (r.status = 'chosen' and r.trip_date <= current_date)) then raise exception 'too_early'; end if;
  if p_rating not between 1 and 5 then raise exception 'bad_rating'; end if;
  select driver_id into d from public.transfer_offers where id = r.chosen_offer;
  insert into public.transfer_ratings (request_id, author_role, author_id, target_id, rating, text)
  values (r.id, 'tourist', auth.uid(), d, p_rating, nullif(left(trim(coalesce(p_text, '')), 1000), ''))
  on conflict (request_id, author_role) do update set rating = excluded.rating, text = excluded.text, created_at = now();
end $$;
grant execute on function public.rate_driver(uuid, int, text) to authenticated;

-- the chosen driver closes the trip (from its date on) and may rate the tourist; also used to change the rating later
create or replace function public.complete_transfer(p_request bigint, p_rating int, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select q.* into r from public.transfer_requests q join public.transfer_offers o on o.id = q.chosen_offer
  where q.id = p_request and o.driver_id = auth.uid();
  if r is null then raise exception 'not_found'; end if;
  if r.status not in ('chosen', 'completed') then raise exception 'closed'; end if;
  if r.trip_date > current_date then raise exception 'too_early'; end if;
  if r.status = 'chosen' then
    update public.transfer_requests set status = 'completed', completed_at = now() where id = r.id;
  end if;
  if p_rating between 1 and 5 then
    insert into public.transfer_ratings (request_id, author_role, author_id, target_id, rating, text)
    values (r.id, 'driver', auth.uid(), r.tourist_id, p_rating, nullif(left(trim(coalesce(p_text, '')), 1000), ''))
    on conflict (request_id, author_role) do update set rating = excluded.rating, text = excluded.text, created_at = now();
  end if;
end $$;
grant execute on function public.complete_transfer(bigint, int, text) to authenticated;

-- drivers: tourist's rating with each new request
create or replace function public.driver_open_requests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'passengers', r.passengers, 'note', r.note, 'created_at', r.created_at,
    'offers', (select count(*) from public.transfer_offers o where o.request_id = r.id),
    'best', (select min(price) from public.transfer_offers o where o.request_id = r.id),
    'my_price', (select price from public.transfer_offers o where o.request_id = r.id and o.driver_id = auth.uid()),
    'tourist_rating', case when r.tourist_id is not null then public.person_rating(r.tourist_id, 'driver') end
  ) order by r.trip_date, r.created_at), '[]'::jsonb)
  from public.transfer_requests r
  where r.status = 'open' and r.trip_date >= current_date and auth.uid() is not null
    and public.driver_serves(auth.uid(), r.from_place, r.to_place)
$$;

-- drivers' own offers: + "completed", whether the trip can be closed now, the driver's rating of the tourist
create or replace function public.driver_my_offers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'request_id', r.id, 'price', o.price, 'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date,
    'time', r.trip_time, 'passengers', r.passengers, 'sent_at', o.created_at,
    'status', case when r.chosen_offer = o.id and r.status = 'completed' then 'completed'
                   when r.chosen_offer = o.id and r.status = 'chosen' then 'won'
                   when r.status in ('chosen', 'completed') then 'lost'
                   when r.status = 'cancelled' then 'cancelled' when r.trip_date < current_date then 'expired' else 'waiting' end,
    'can_complete', r.chosen_offer = o.id and r.status = 'chosen' and r.trip_date <= current_date,
    'offers', (select count(*) from public.transfer_offers x where x.request_id = r.id),
    'best', (select min(price) from public.transfer_offers x where x.request_id = r.id),
    'name', case when r.chosen_offer = o.id then r.name end,
    'whatsapp', case when r.chosen_offer = o.id then r.whatsapp end,
    'note', case when r.chosen_offer = o.id then r.note end,
    'tourist_rating', case when r.chosen_offer = o.id and r.tourist_id is not null then public.person_rating(r.tourist_id, 'driver') end,
    'my_rating', case when r.chosen_offer = o.id then (select jsonb_build_object('rating', x.rating, 'text', x.text)
                  from public.transfer_ratings x where x.request_id = r.id and x.author_role = 'driver') end,
    'their_rating', case when r.chosen_offer = o.id then (select jsonb_build_object('rating', x.rating, 'text', x.text)
                  from public.transfer_ratings x where x.request_id = r.id and x.author_role = 'tourist') end
  ) order by r.trip_date desc, o.created_at desc), '[]'::jsonb)
  from public.transfer_offers o join public.transfer_requests r on r.id = o.request_id
  where o.driver_id = auth.uid()
$$;

-- Telegram: when the driver closes the trip, ask the tourist (if connected) to rate the driver
create or replace function public.tg_on_complete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' and new.tg_chat_id is not null then
    perform public.tg_send(new.tg_chat_id,
      '✅ Поездка ' || new.code || ' завершена. Спасибо!' || chr(10)
      || 'Оцените водителя: ' || public.setting('site_url') || '/transfers/trip?t=' || new.token);
  end if;
  return new;
end $$;
drop trigger if exists tg_complete on public.transfer_requests;
create trigger tg_complete after update of status on public.transfer_requests for each row execute function public.tg_on_complete();

-- driver's cabinet: completed trips and the rating tourists gave
create or replace function public.my_driver_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'completed', public.driver_completed(auth.uid()),
    'super', public.is_super_driver(auth.uid()),
    'rating', public.person_rating(auth.uid(), 'tourist'))
  where auth.uid() is not null
$$;
grant execute on function public.my_driver_stats() to authenticated;

-- Plan payments: mark a super driver's request so the admin sees why the amount is 10% lower
create or replace function public.plan_request_super() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.plan = 'driver' and public.is_super_driver(new.user_id) then
    new.note := concat_ws(' · ', '🏅 суперводитель, скидка 10%', new.note);
  end if;
  return new;
end $$;
drop trigger if exists plan_request_super on public.plan_requests;
create trigger plan_request_super before insert on public.plan_requests for each row execute function public.plan_request_super();

-- Telegram to the chosen driver: + the service is not responsible for the tourist's behaviour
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
    || coalesce(chr(10) || public.tg_esc(new.note), '') || chr(10) || chr(10)
    || '<i>Issykkul.Biz только соединяет водителей и туристов и не несёт ответственности за поведение туриста и оплату. После поездки отметьте её завершённой в кабинете.</i>');
  return new;
end $$;
