-- Transfers like bettertransfer.co: a tourist sends one request, drivers with a paid "driver" plan reply
-- with their price, the tourist picks one and pays the driver at pickup. No commission.
-- Tourists have no account: they reach their request through a secret token (link they keep).

create table if not exists public.transfer_requests (
  id bigint generated always as identity primary key,
  code text unique not null,
  token uuid unique not null default gen_random_uuid(),
  from_place text not null check (char_length(from_place) between 2 and 80),
  to_place text not null check (char_length(to_place) between 2 and 80),
  trip_date date not null,
  trip_time text check (char_length(trip_time) <= 10),
  passengers smallint not null default 1 check (passengers between 1 and 30),
  note text check (char_length(note) <= 500),
  name text not null check (char_length(name) between 2 and 60),
  whatsapp text not null check (char_length(whatsapp) between 6 and 30),
  email text check (char_length(email) <= 120),
  tg_chat_id bigint,
  status text not null default 'open' check (status in ('open', 'chosen', 'cancelled')),
  chosen_offer bigint,
  created_at timestamptz not null default now()
);

create table if not exists public.transfer_offers (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.transfer_requests on delete cascade,
  driver_id uuid not null references public.profiles on delete cascade,
  listing_id bigint references public.listings on delete set null,
  price int not null check (price between 100 and 1000000),
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (request_id, driver_id)
);

alter table public.profiles add column if not exists tg_chat_id bigint;
alter table public.profiles add column if not exists tg_link_code text unique;

alter table public.transfer_requests enable row level security;
alter table public.transfer_offers enable row level security;
-- no direct table access: everything goes through the functions below (admin may read all)
create policy "admin reads requests" on public.transfer_requests for select using (public.is_admin());
create policy "admin reads offers" on public.transfer_offers for select using (public.is_admin());

-- the driver's listing with an active paid plan, or null
create or replace function public.active_driver_listing(uid uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select id from public.listings
  where owner_id = uid and kind = 'driver' and status = 'published'
    and plan = 'driver' and (plan_until is null or plan_until >= current_date)
  order by id limit 1
$$;

-- tourist: create a request (anyone, no sign-in)
create or replace function public.create_transfer_request(
  p_from text, p_to text, p_date date, p_time text, p_passengers int, p_note text,
  p_name text, p_whatsapp text, p_email text
) returns table (code text, token uuid)
language plpgsql security definer set search_path = '' as $$
declare c text; t uuid;
begin
  if p_date < current_date then raise exception 'date_in_past'; end if;
  -- simple flood guard: at most 5 requests per WhatsApp number per day
  if (select count(*) from public.transfer_requests r where r.whatsapp = p_whatsapp and r.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many_requests';
  end if;
  loop
    c := 'IK-' || lpad((floor(random() * 90000) + 10000)::int::text, 5, '0');
    exit when not exists (select 1 from public.transfer_requests r where r.code = c);
  end loop;
  insert into public.transfer_requests (code, from_place, to_place, trip_date, trip_time, passengers, note, name, whatsapp, email)
  values (c, trim(p_from), trim(p_to), p_date, nullif(trim(p_time), ''), p_passengers, nullif(trim(p_note), ''), trim(p_name), trim(p_whatsapp), nullif(trim(p_email), ''))
  returning transfer_requests.token into t;
  return query select c, t;
end $$;

-- tourist: read own request with offers (cheapest first); the chosen driver's contacts are revealed
create or replace function public.get_transfer_request(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'passengers', r.passengers, 'note', r.note, 'name', r.name, 'status', r.status, 'chosen', r.chosen_offer,
    'created_at', r.created_at,
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'price', o.price, 'note', o.note, 'created_at', o.created_at,
        'driver', coalesce(l.name, p.full_name, 'Водитель'),
        'car', l.data->>'car', 'seats', l.data->>'seats',
        'whatsapp', case when r.chosen_offer = o.id then coalesce(l.whatsapp, p.whatsapp, p.phone) end,
        'phone', case when r.chosen_offer = o.id then coalesce(l.phone, p.phone) end,
        'plate', case when r.chosen_offer = o.id then l.data->>'plate' end
      ) order by o.price, o.created_at)
      from public.transfer_offers o
      join public.profiles p on p.id = o.driver_id
      left join public.listings l on l.id = o.listing_id
      where o.request_id = r.id), '[]'::jsonb)
  )
  from public.transfer_requests r where r.token = p_token
$$;

-- tourist: choose an offer (or change the choice while the trip is ahead)
create or replace function public.choose_transfer_offer(p_token uuid, p_offer bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.transfer_requests where token = p_token;
  if r is null then raise exception 'not_found'; end if;
  if r.status = 'cancelled' then raise exception 'cancelled'; end if;
  if not exists (select 1 from public.transfer_offers o where o.id = p_offer and o.request_id = r.id) then raise exception 'bad_offer'; end if;
  update public.transfer_requests set status = 'chosen', chosen_offer = p_offer where id = r.id;
end $$;

create or replace function public.cancel_transfer_request(p_token uuid) returns void
language sql security definer set search_path = '' as $$
  update public.transfer_requests set status = 'cancelled' where token = p_token
$$;

-- driver: open requests from today on, without the tourist's contacts; flags own offer
create or replace function public.driver_open_requests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'passengers', r.passengers, 'note', r.note, 'created_at', r.created_at,
    'offers', (select count(*) from public.transfer_offers o where o.request_id = r.id),
    'best', (select min(price) from public.transfer_offers o where o.request_id = r.id),
    'my_price', (select price from public.transfer_offers o where o.request_id = r.id and o.driver_id = auth.uid())
  ) order by r.trip_date, r.created_at), '[]'::jsonb)
  from public.transfer_requests r
  where r.status = 'open' and r.trip_date >= current_date and auth.uid() is not null
$$;

-- driver: send or update a price (paid "driver" plan required)
create or replace function public.make_transfer_offer(p_request bigint, p_price int, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare lid bigint;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  lid := public.active_driver_listing(auth.uid());
  if lid is null then raise exception 'plan_required'; end if;
  if not exists (select 1 from public.transfer_requests r where r.id = p_request and r.status = 'open' and r.trip_date >= current_date) then
    raise exception 'closed';
  end if;
  insert into public.transfer_offers (request_id, driver_id, listing_id, price, note)
  values (p_request, auth.uid(), lid, p_price, nullif(trim(p_note), ''))
  on conflict (request_id, driver_id) do update set price = excluded.price, note = excluded.note, listing_id = excluded.listing_id, created_at = now();
end $$;

-- driver: own offers; the tourist's contacts appear once the tourist chose this driver
create or replace function public.driver_my_offers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'price', o.price, 'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date,
    'time', r.trip_time, 'passengers', r.passengers,
    'status', case when r.chosen_offer = o.id then 'won' when r.status = 'chosen' then 'lost' when r.status = 'cancelled' then 'cancelled' else 'waiting' end,
    'name', case when r.chosen_offer = o.id then r.name end,
    'whatsapp', case when r.chosen_offer = o.id then r.whatsapp end,
    'note', case when r.chosen_offer = o.id then r.note end
  ) order by r.trip_date desc), '[]'::jsonb)
  from public.transfer_offers o join public.transfer_requests r on r.id = o.request_id
  where o.driver_id = auth.uid()
$$;

grant execute on function public.create_transfer_request, public.get_transfer_request, public.choose_transfer_offer,
  public.cancel_transfer_request to anon, authenticated;
grant execute on function public.driver_open_requests, public.make_transfer_offer, public.driver_my_offers,
  public.active_driver_listing to authenticated;
