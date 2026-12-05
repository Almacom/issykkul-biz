-- Protection against dishonest drivers and tourists:
--   complaints (tourist ⇄ driver), block list (phone / e-mail), «турист не пришёл» counter,
--   limits (open requests per WhatsApp, offers of new drivers, switching the chosen driver),
--   automatic hiding of a driver after 2 complaints or a low rating (< 3.5 after 3+ ratings).

-- digits of a phone number, for comparing numbers written differently
create or replace function public.phone_digits(p text) returns text
language sql immutable set search_path = '' as $$ select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') $$;

-- ---------- block list ----------
create table if not exists public.blocklist (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('phone', 'email')),
  value text not null,
  reason text,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (kind, value)
);
alter table public.blocklist enable row level security; -- no policies: only through the functions below

create or replace function public.is_blocked(p_phone text, p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocklist b where
    (b.kind = 'phone' and b.value = public.phone_digits(p_phone))
    or (b.kind = 'email' and b.value = lower(trim(coalesce(p_email, '')))))
$$;
revoke execute on function public.is_blocked(text, text) from public, anon, authenticated;

create or replace function public.admin_block(p_kind text, p_value text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := case when p_kind = 'phone' then public.phone_digits(p_value) else lower(trim(coalesce(p_value, ''))) end;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_kind not in ('phone', 'email') or coalesce(v, '') = '' then raise exception 'bad_value'; end if;
  insert into public.blocklist (kind, value, reason, created_by) values (p_kind, v, nullif(trim(coalesce(p_reason, '')), ''), auth.uid())
  on conflict (kind, value) do update set reason = excluded.reason;
  -- a blocked driver disappears at once
  update public.listings l set status = 'hidden'
  where l.kind = 'driver' and l.status <> 'hidden' and (
    (p_kind = 'phone' and (public.phone_digits(l.whatsapp) = v or public.phone_digits(l.phone) = v))
    or (p_kind = 'email' and lower(l.data->>'email') = v)
    or l.owner_id in (select p.id from public.profiles p where
        (p_kind = 'phone' and (public.phone_digits(p.phone) = v or public.phone_digits(p.whatsapp) = v))
        or (p_kind = 'email' and lower(p.email) = v)));
end $$;

create or replace function public.admin_unblock(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  delete from public.blocklist where id = p_id;
end $$;

create or replace function public.admin_blocklist() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'kind', b.kind, 'value', b.value, 'reason', b.reason, 'at', b.created_at)
    order by b.created_at desc) from public.blocklist b), '[]'::jsonb);
end $$;

-- ---------- complaints ----------
create table if not exists public.transfer_reports (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.transfer_requests on delete cascade,
  author_role text not null check (author_role in ('tourist', 'driver')),
  author_id uuid,
  target_id uuid,           -- the driver (complaint from a tourist)
  target_phone text,        -- the tourist's WhatsApp digits (complaint from a driver)
  reason text not null check (reason in ('no_show', 'other_car', 'price_up', 'prepay', 'rude', 'cancelled', 'other')),
  text text,
  status text not null default 'new' check (status in ('new', 'resolved')),
  created_at timestamptz not null default now(),
  unique (request_id, author_role)
);
alter table public.transfer_reports enable row level security; -- no policies

-- tourist → driver (by the request link)
create or replace function public.report_driver(p_token uuid, p_reason text, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; d uuid;
begin
  select * into r from public.transfer_requests where token = p_token;
  if r is null or not public.can_see_trip(r.tourist_id) then raise exception 'not_found'; end if;
  if r.chosen_offer is null then raise exception 'no_driver'; end if;
  if p_reason not in ('no_show', 'other_car', 'price_up', 'prepay', 'rude', 'other') then raise exception 'bad_reason'; end if;
  select driver_id into d from public.transfer_offers where id = r.chosen_offer;
  insert into public.transfer_reports (request_id, author_role, author_id, target_id, reason, text)
  values (r.id, 'tourist', auth.uid(), d, p_reason, nullif(left(trim(coalesce(p_text, '')), 1000), ''))
  on conflict (request_id, author_role) do update set reason = excluded.reason, text = excluded.text, created_at = now(), status = 'new';
end $$;
grant execute on function public.report_driver(uuid, text, text) to anon, authenticated;

-- chosen driver → tourist
create or replace function public.report_tourist(p_request bigint, p_reason text, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.transfer_requests where id = p_request;
  if r is null or auth.uid() is null
     or not exists (select 1 from public.transfer_offers o where o.id = r.chosen_offer and o.driver_id = auth.uid()) then
    raise exception 'not_found';
  end if;
  if p_reason not in ('no_show', 'cancelled', 'rude', 'other') then raise exception 'bad_reason'; end if;
  if p_reason = 'no_show' and r.trip_date > current_date then raise exception 'too_early'; end if;
  insert into public.transfer_reports (request_id, author_role, author_id, target_phone, reason, text)
  values (r.id, 'driver', auth.uid(), public.phone_digits(r.whatsapp), p_reason, nullif(left(trim(coalesce(p_text, '')), 1000), ''))
  on conflict (request_id, author_role) do update set reason = excluded.reason, text = excluded.text, created_at = now(), status = 'new';
end $$;
grant execute on function public.report_tourist(bigint, text, text) to authenticated;

-- how many times drivers reported «турист не пришёл» for this WhatsApp
create or replace function public.tourist_no_shows(p_phone text) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.transfer_reports where author_role = 'driver' and reason = 'no_show'
    and target_phone = public.phone_digits(p_phone)
$$;
revoke execute on function public.tourist_no_shows(text) from public, anon, authenticated;

-- send a Telegram message to every admin who linked the bot
create or replace function public.tg_admins(p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  for d in select distinct p.tg_chat_id from public.profiles p where p.tg_chat_id is not null and p.role in ('admin', 'superadmin')
  loop perform public.tg_send(d.tg_chat_id, p_text); end loop;
end $$;
revoke execute on function public.tg_admins(text) from public, anon, authenticated;

-- hide a driver until an admin checks: 2+ complaints from tourists or average < 3.5 after 3+ ratings
create or replace function public.check_driver_trust(p_uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n int; rt jsonb; why text; hidden int;
begin
  if p_uid is null then return; end if;
  select count(distinct request_id) into n from public.transfer_reports where author_role = 'tourist' and target_id = p_uid;
  rt := public.person_rating(p_uid, 'tourist');
  if n >= 2 then why := 'жалоб от туристов: ' || n;
  elsif (rt->>'n')::int >= 3 and (rt->>'avg')::numeric < 3.5 then why := 'средняя оценка ' || (rt->>'avg') || ' (' || (rt->>'n') || ' оценок)';
  else return; end if;
  update public.listings set status = 'hidden' where owner_id = p_uid and kind = 'driver' and status = 'published';
  get diagnostics hidden = row_count;
  if hidden > 0 then
    perform public.tg_admins('⛔ <b>Водитель скрыт до проверки</b>: ' || why || chr(10)
      || public.tg_esc(coalesce((select full_name from public.profiles where id = p_uid), '')) || chr(10)
      || 'Проверьте и снова опубликуйте или заблокируйте: ' || public.setting('site_url') || '/admin#reports');
  end if;
end $$;
revoke execute on function public.check_driver_trust(uuid) from public, anon, authenticated;

create or replace function public.on_transfer_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; who text; reason text;
begin
  select * into r from public.transfer_requests where id = new.request_id;
  reason := case new.reason when 'no_show' then case new.author_role when 'tourist' then 'водитель не приехал' else 'турист не пришёл' end
    when 'other_car' then 'приехала другая машина / другой водитель' when 'price_up' then 'поднял цену'
    when 'prepay' then 'просил предоплату' when 'rude' then 'грубое поведение' when 'cancelled' then 'отменил на месте' else 'другое' end;
  if new.author_role = 'tourist' then
    who := 'Турист ' || coalesce(r.name, '') || ' жалуется на водителя '
      || coalesce((select coalesce(l.name, p.full_name) from public.transfer_offers o join public.profiles p on p.id = o.driver_id
                   left join public.listings l on l.id = o.listing_id where o.id = r.chosen_offer), '');
  else
    who := 'Водитель ' || coalesce((select full_name from public.profiles where id = new.author_id), '') || ' жалуется на туриста ' || coalesce(r.name, '')
      || ' (WhatsApp ' || coalesce(r.whatsapp, '') || ')';
  end if;
  perform public.tg_admins('⚠️ <b>Жалоба</b> · заявка ' || r.code || chr(10) || public.tg_esc(who) || chr(10)
    || 'Причина: ' || reason || coalesce(chr(10) || public.tg_esc(new.text), '') || chr(10) || chr(10)
    || public.setting('site_url') || '/admin#reports');
  begin
    perform public.notify_email('Жалоба по заявке ' || r.code || ': ' || reason,
      who || chr(10) || 'Причина: ' || reason || coalesce(chr(10) || new.text, '') || chr(10) || chr(10)
      || 'Маршрут: ' || r.from_place || ' → ' || r.to_place || ', ' || to_char(r.trip_date, 'DD.MM.YYYY') || chr(10)
      || 'Все жалобы: ' || public.setting('site_url') || '/admin#reports');
  exception when others then null; end;
  if new.author_role = 'tourist' then perform public.check_driver_trust(new.target_id); end if;
  return new;
end $$;
drop trigger if exists on_report on public.transfer_reports;
create trigger on_report after insert or update of reason, text on public.transfer_reports for each row execute function public.on_transfer_report();

create or replace function public.on_driver_rating() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.author_role = 'tourist' then perform public.check_driver_trust(new.target_id); end if;
  return new;
end $$;
drop trigger if exists trust_rating on public.transfer_ratings;
create trigger trust_rating after insert or update of rating on public.transfer_ratings for each row execute function public.on_driver_rating();

create or replace function public.admin_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', x.id, 'role', x.author_role, 'reason', x.reason, 'text', x.text, 'status', x.status, 'at', x.created_at,
    'code', r.code, 'token', r.token, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date,
    'tourist', r.name, 'tourist_whatsapp', r.whatsapp, 'tourist_email', r.email,
    'tourist_no_shows', public.tourist_no_shows(r.whatsapp),
    'driver', coalesce(l.name, p.full_name), 'driver_whatsapp', coalesce(l.whatsapp, p.whatsapp, p.phone), 'driver_email', p.email,
    'driver_listing', l.id, 'driver_status', l.status,
    'driver_reports', (select count(distinct y.request_id) from public.transfer_reports y where y.author_role = 'tourist' and y.target_id = o.driver_id),
    'driver_rating', public.person_rating(o.driver_id, 'tourist')
  ) order by x.status, x.created_at desc)
  from public.transfer_reports x
  join public.transfer_requests r on r.id = x.request_id
  left join public.transfer_offers o on o.id = r.chosen_offer
  left join public.profiles p on p.id = o.driver_id
  left join public.listings l on l.id = o.listing_id), '[]'::jsonb);
end $$;

create or replace function public.admin_resolve_report(p_id bigint, p_resolved boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.transfer_reports set status = case when p_resolved then 'resolved' else 'new' end where id = p_id;
end $$;

-- ---------- limits in the existing functions ----------
alter table public.transfer_requests add column if not exists choice_changes smallint not null default 0;

create or replace function public.create_transfer_request(p_from text, p_to text, p_date date, p_time text, p_passengers integer, p_note text, p_name text, p_whatsapp text, p_email text)
 returns table(code text, token uuid)
 language plpgsql security definer set search_path to '' as $function$
declare c text; t uuid; uid uuid := auth.uid(); em text; wa text := public.phone_digits(p_whatsapp);
begin
  if p_date < current_date then raise exception 'date_in_past'; end if;
  if uid is not null then select p.email into em from public.profiles p where p.id = uid; end if;
  if public.is_blocked(p_whatsapp, coalesce(nullif(trim(p_email), ''), em)) or public.tourist_no_shows(p_whatsapp) >= 2 then
    raise exception 'blocked';
  end if;
  if (select count(*) from public.transfer_requests r
      where ((uid is not null and r.tourist_id = uid) or public.phone_digits(r.whatsapp) = wa) and r.created_at > now() - interval '1 day') >= 5
     or (select count(*) from public.transfer_requests r
      where public.phone_digits(r.whatsapp) = wa and r.status in ('open', 'chosen') and r.trip_date >= current_date) >= 3 then
    raise exception 'too_many_requests';
  end if;
  loop
    c := 'IK-' || lpad((floor(random() * 90000) + 10000)::int::text, 5, '0');
    exit when not exists (select 1 from public.transfer_requests r where r.code = c);
  end loop;
  insert into public.transfer_requests (code, from_place, to_place, trip_date, trip_time, passengers, note, name, whatsapp, email, tourist_id)
  values (c, trim(p_from), trim(p_to), p_date, nullif(trim(p_time), ''), p_passengers, nullif(trim(p_note), ''), trim(p_name), trim(p_whatsapp),
          coalesce(nullif(trim(p_email), ''), em), uid)
  returning transfer_requests.token into t;
  if uid is not null then
    update public.profiles p set phone = left(trim(p_whatsapp), 30) where p.id = uid and coalesce(p.phone, '') = '';
  end if;
  return query select c, t;
end $function$;

create or replace function public.make_transfer_offer(p_request bigint, p_price integer, p_note text)
 returns void language plpgsql security definer set search_path to '' as $function$
declare lid bigint; pr record;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into pr from public.profiles where id = auth.uid();
  if public.is_blocked(coalesce(pr.phone, pr.whatsapp), pr.email) then raise exception 'blocked'; end if;
  lid := public.active_driver_listing(auth.uid());
  if lid is null then raise exception 'plan_required'; end if;
  if not exists (select 1 from public.transfer_requests r where r.id = p_request and r.status = 'open' and r.trip_date >= current_date) then
    raise exception 'closed';
  end if;
  -- a driver without completed trips may keep at most 3 offers waiting for an answer
  if public.driver_completed(auth.uid()) = 0 and (
      select count(*) from public.transfer_offers o join public.transfer_requests r on r.id = o.request_id
      where o.driver_id = auth.uid() and o.request_id <> p_request and r.status = 'open' and r.trip_date >= current_date) >= 3 then
    raise exception 'new_driver_limit';
  end if;
  insert into public.transfer_offers (request_id, driver_id, listing_id, price, note)
  values (p_request, auth.uid(), lid, p_price, nullif(trim(p_note), ''))
  on conflict (request_id, driver_id) do update set price = excluded.price, note = excluded.note, listing_id = excluded.listing_id, created_at = now();
end $function$;

-- the tourist may change the chosen driver once (otherwise one request could collect every driver's WhatsApp)
create or replace function public.choose_transfer_offer(p_token uuid, p_offer bigint)
 returns void language plpgsql security definer set search_path to '' as $function$
declare r record;
begin
  select * into r from public.transfer_requests where token = p_token;
  if r is null or not public.can_see_trip(r.tourist_id) then raise exception 'not_found'; end if;
  if r.status in ('cancelled', 'completed') then raise exception 'closed'; end if;
  if not exists (select 1 from public.transfer_offers o where o.id = p_offer and o.request_id = r.id) then raise exception 'bad_offer'; end if;
  if r.chosen_offer = p_offer then return; end if;
  if r.chosen_offer is not null and r.choice_changes >= 1 then raise exception 'choice_limit'; end if;
  update public.transfer_requests set status = 'chosen', chosen_offer = p_offer,
    choice_changes = choice_changes + case when r.chosen_offer is null then 0 else 1 end
  where id = r.id;
end $function$;

-- driver sees how often the tourist did not show up
create or replace function public.driver_open_requests()
 returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'passengers', r.passengers, 'note', r.note, 'created_at', r.created_at,
    'offers', (select count(*) from public.transfer_offers o where o.request_id = r.id),
    'best', (select min(price) from public.transfer_offers o where o.request_id = r.id),
    'my_price', (select price from public.transfer_offers o where o.request_id = r.id and o.driver_id = auth.uid()),
    'tourist_rating', case when r.tourist_id is not null then public.person_rating(r.tourist_id, 'driver') end,
    'no_shows', public.tourist_no_shows(r.whatsapp)
  ) order by r.trip_date, r.created_at), '[]'::jsonb)
  from public.transfer_requests r
  where r.status = 'open' and r.trip_date >= current_date and auth.uid() is not null
    and public.driver_serves(auth.uid(), r.from_place, r.to_place)
$function$;

create or replace function public.driver_my_offers()
 returns jsonb language sql stable security definer set search_path to '' as $function$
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
                  from public.transfer_ratings x where x.request_id = r.id and x.author_role = 'tourist') end,
    'my_report', case when r.chosen_offer = o.id then (select x.reason from public.transfer_reports x
                  where x.request_id = r.id and x.author_role = 'driver') end,
    'no_shows', case when r.chosen_offer = o.id then public.tourist_no_shows(r.whatsapp) end
  ) order by r.trip_date desc, o.created_at desc), '[]'::jsonb)
  from public.transfer_offers o join public.transfer_requests r on r.id = o.request_id
  where o.driver_id = auth.uid()
$function$;

-- the trip page: the tourist's own complaint and whether the choice can still change
create or replace function public.get_transfer_request(p_token uuid)
 returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object(
    'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'passengers', r.passengers, 'note', r.note, 'name', r.name, 'status', r.status, 'chosen', r.chosen_offer,
    'created_at', r.created_at, 'completed_at', r.completed_at,
    'mine', r.tourist_id is not null and r.tourist_id = auth.uid(), 'guest', r.tourist_id is null,
    'can_rate', r.status = 'completed' or (r.status = 'chosen' and r.trip_date <= current_date),
    'can_rechoose', r.chosen_offer is null or r.choice_changes < 1,
    'my_report', (select x.reason from public.transfer_reports x where x.request_id = r.id and x.author_role = 'tourist'),
    'my_rating', (select jsonb_build_object('rating', x.rating, 'text', x.text) from public.transfer_ratings x
                  where x.request_id = r.id and x.author_role = 'tourist'),
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'price', o.price, 'note', o.note, 'created_at', o.created_at,
        'driver', coalesce(l.name, p.full_name, 'Водитель'),
        'car', l.data->>'car', 'seats', l.data->>'seats', 'vehicle', l.data->>'vehicle', 'drive', l.data->>'drive',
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
$function$;

-- driver application: blocked phone / e-mail cannot apply again
create or replace function public.apply_driver_check_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'driver' and public.is_blocked(new.whatsapp, new.data->>'email') then raise exception 'blocked'; end if;
  return new;
end $$;
drop trigger if exists block_driver_apply on public.listings;
create trigger block_driver_apply before insert on public.listings for each row execute function public.apply_driver_check_block();

-- the chosen driver's Telegram message: the price is fixed, no prepayment
create or replace function public.tg_on_choice()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare chat bigint; o record;
begin
  if new.chosen_offer is null or new.chosen_offer is not distinct from old.chosen_offer then return new; end if;
  select * into o from public.transfer_offers where id = new.chosen_offer;
  select tg_chat_id into chat from public.profiles where id = o.driver_id;
  perform public.tg_send(chat,
    '🎉 <b>Вас выбрали!</b> Заявка ' || new.code || chr(10)
    || public.tg_esc(new.from_place) || ' → ' || public.tg_esc(new.to_place) || ', ' || to_char(new.trip_date, 'DD.MM.YYYY') || coalesce(', ' || new.trip_time, '') || chr(10)
    || 'Цена: <b>' || to_char(o.price, 'FM999G999G999') || ' сом</b> · пассажиров: ' || new.passengers || chr(10)
    || 'Турист: ' || public.tg_esc(new.name) || ', WhatsApp: ' || public.tg_esc(new.whatsapp)
    || coalesce(chr(10) || public.tg_esc(new.note), '') || chr(10) || chr(10)
    || '⚠️ Цена зафиксирована на сайте: не поднимайте её на месте и не просите предоплату — турист может пожаловаться, и после двух жалоб профиль скрывается.' || chr(10)
    || 'Если турист не пришёл — отметьте это в кабинете.' || chr(10) || chr(10)
    || '<i>Issykkul.Biz только соединяет водителей и туристов и не несёт ответственности за поведение туриста и оплату. После поездки отметьте её завершённой в кабинете.</i>');
  return new;
end $function$;
