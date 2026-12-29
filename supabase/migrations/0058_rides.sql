-- Попутки (Dec 2026): rides posted like in the Telegram groups — from, to, when («сейчас» or a date and time),
-- seats, round trip, parcels, price per seat, note, car photo. Anyone may post one without an account (name +
-- WhatsApp; owner's decision: «могут публиковать наши водители, также любые другие»); a signed-in driver with a
-- published listing posts under it (name, car, WhatsApp, photo from the listing, badge «водитель сайта»).
-- Shown live on the route pages (public_rides()) with a WhatsApp button. «Сейчас» rides disappear after 6 hours,
-- timed ones an hour after departure. Guests get a token to remove their ride; admins get a Telegram for every
-- guest ride and may remove any (delete_ride). The table has no public RLS.
drop function if exists public.post_ride(text, text, boolean, timestamptz, boolean, integer, boolean, integer, text);
drop function if exists public.delete_ride(bigint);
drop table if exists public.rides;

create table public.rides (
  id bigserial primary key,
  driver_id uuid references auth.users(id) on delete cascade,
  listing_id bigint references public.listings(id) on delete cascade,
  name text not null,
  whatsapp text not null,
  car text,
  photo text,
  from_place text not null,
  to_place text not null,
  depart_now boolean not null default false,
  depart_at timestamptz,
  expires_at timestamptz not null,
  round_trip boolean not null default false,
  seats integer not null default 4 check (seats between 1 and 20),
  parcels boolean not null default false,
  price integer check (price is null or price between 0 and 1000000),
  note text check (note is null or length(note) <= 300),
  token uuid not null default gen_random_uuid(),
  status text not null default 'active' check (status in ('active', 'deleted')),
  created_at timestamptz not null default now()
);
create index rides_active_idx on public.rides (expires_at) where status = 'active';
create index rides_phone_idx on public.rides (whatsapp, created_at);
alter table public.rides enable row level security;

create or replace function public.post_ride(
  p_from text, p_to text, p_now boolean, p_at timestamptz, p_round boolean, p_seats integer,
  p_parcels boolean, p_price integer, p_note text,
  p_name text default null, p_whatsapp text default null, p_car text default null, p_photo text default null)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare l public.listings%rowtype; nm text; wa text; car text; ph text; exp timestamptz; r record;
begin
  if coalesce(trim(p_from), '') = '' or coalesce(trim(p_to), '') = '' or lower(trim(p_from)) = lower(trim(p_to)) then raise exception 'bad_route'; end if;
  if coalesce(p_now, false) then
    exp := now() + interval '6 hours';
  else
    if p_at is null or p_at < now() - interval '30 minutes' or p_at > now() + interval '30 days' then raise exception 'bad_time'; end if;
    exp := p_at + interval '1 hour';
  end if;
  if p_photo is not null and p_photo !~ '^apply/[0-9a-f-]{36}\.jpg$' then p_photo := null; end if;

  if auth.uid() is not null then
    select * into l from public.listings
    where owner_id = auth.uid() and kind = 'driver' and status = 'published' order by id limit 1;
  end if;
  if l.id is not null then
    nm := trim(l.name);
    wa := public.phone_digits(coalesce(nullif(l.whatsapp, ''), l.phone));
    car := nullif(trim(concat_ws(' ', l.data->>'car', case when position(coalesce(l.data->>'year', '~') in coalesce(l.data->>'car', '')) = 0 then l.data->>'year' end)), '');
    ph := coalesce(p_photo, l.data->'photos'->>0);
  else
    nm := left(trim(coalesce(p_name, '')), 60);
    wa := public.phone_digits(p_whatsapp);
    car := nullif(left(trim(coalesce(p_car, '')), 60), '');
    ph := p_photo;
    if length(nm) < 2 then raise exception 'bad_name'; end if;
  end if;
  if wa is null or length(wa) not between 9 and 15 then raise exception 'bad_whatsapp'; end if;
  if public.is_blocked(wa, null) then raise exception 'blocked'; end if;
  if (select count(*) from public.rides where whatsapp = wa and status = 'active' and expires_at > now()) >= 5 then raise exception 'too_many'; end if;
  if (select count(*) from public.rides where whatsapp = wa and created_at > now() - interval '1 day') >= 10 then raise exception 'too_many'; end if;

  insert into public.rides (driver_id, listing_id, name, whatsapp, car, photo, from_place, to_place, depart_now, depart_at,
                            expires_at, round_trip, seats, parcels, price, note)
  values (case when l.id is not null then auth.uid() end, l.id, nm, wa, car, ph, left(trim(p_from), 80), left(trim(p_to), 80),
          coalesce(p_now, false), case when coalesce(p_now, false) then null else p_at end, exp, coalesce(p_round, false),
          greatest(1, least(coalesce(p_seats, 4), 20)), coalesce(p_parcels, false),
          nullif(p_price, 0), nullif(left(trim(coalesce(p_note, '')), 300), ''))
  returning id, token into r;

  if l.id is null then
    begin
      perform public.tg_admins(format(E'🚗 Новая попутка (без аккаунта)\n%s → %s, %s\n%s, %s\nWhatsApp: +%s\nУбрать: /admin → «Трансферы» или delete_ride(%s)',
        trim(p_from), trim(p_to), case when coalesce(p_now, false) then 'сейчас' else to_char(p_at at time zone 'Asia/Bishkek', 'DD.MM HH24:MI') end,
        nm, coalesce(car, '—'), wa, r.id));
    exception when others then null;
    end;
  end if;
  return jsonb_build_object('id', r.id, 'token', r.token);
end $function$;

create or replace function public.delete_ride(p_id bigint, p_token uuid default null) returns void
 language plpgsql security definer set search_path to '' as $function$
begin
  update public.rides set status = 'deleted'
  where id = p_id and ((p_token is not null and token = p_token)
    or (auth.uid() is not null and driver_id = auth.uid()) or public.is_admin());
end $function$;

create or replace function public.my_rides() returns jsonb
 language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'from', r.from_place, 'to', r.to_place, 'now', r.depart_now, 'at', r.depart_at,
    'expires', r.expires_at, 'round', r.round_trip, 'seats', r.seats, 'parcels', r.parcels,
    'price', r.price, 'note', r.note, 'created', r.created_at
  ) order by r.created_at desc), '[]'::jsonb)
  from public.rides r
  where auth.uid() is not null and r.driver_id = auth.uid() and r.status = 'active' and r.expires_at > now()
$function$;

-- Public feed. 'site' = posted by a driver registered on the site, 'pro' = with an active paid «Водитель» plan.
create or replace function public.public_rides() returns jsonb
 language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(x order by (x->>'now')::boolean desc, x->>'at' nulls first, x->>'created' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', r.id, 'from', r.from_place, 'to', r.to_place, 'now', r.depart_now, 'at', r.depart_at,
      'round', r.round_trip, 'seats', r.seats, 'parcels', r.parcels, 'price', r.price, 'note', r.note,
      'created', r.created_at, 'name', r.name, 'car', r.car, 'photo', r.photo, 'whatsapp', r.whatsapp,
      'site', r.listing_id is not null,
      'mine', auth.uid() is not null and r.driver_id = auth.uid(),
      'pro', r.driver_id is not null and public.driver_paid(r.driver_id)
    ) x
    from public.rides r
    left join public.listings l on l.id = r.listing_id
    where r.status = 'active' and r.expires_at > now()
      and (r.listing_id is null or l.status = 'published')
    order by r.created_at desc
    limit 80
  ) s
$function$;

revoke all on function public.post_ride(text, text, boolean, timestamptz, boolean, integer, boolean, integer, text, text, text, text, text) from public;
revoke all on function public.delete_ride(bigint, uuid) from public;
revoke all on function public.my_rides() from public;
revoke all on function public.public_rides() from public;
grant execute on function public.post_ride(text, text, boolean, timestamptz, boolean, integer, boolean, integer, text, text, text, text, text) to anon, authenticated;
grant execute on function public.delete_ride(bigint, uuid) to anon, authenticated;
grant execute on function public.my_rides() to authenticated;
grant execute on function public.public_rides() to anon, authenticated;
