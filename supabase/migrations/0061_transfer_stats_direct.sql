-- Admin → «Статистика трансферов» also counts the WhatsApp buttons on the driver cards of /transfers (Dec 2026):
-- contact_clicks «driver-<listing slug>» → total `wa_direct` and `direct` per driver (drivers with clicks but no prices are listed too).
create or replace function public.admin_transfer_stats(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with r as (
    select * from public.transfer_requests
    where public.is_admin() and created_at >= p_from and created_at < p_to + 1
  ), o as (
    select o.*, r.code, r.from_place, r.to_place, (r.chosen_offer = o.id) won from public.transfer_offers o join r on r.id = o.request_id
  ), first_price as (
    select r.id, min(o.created_at) - r.created_at dt from r join o on o.request_id = r.id group by r.id, r.created_at
  ), clk as (
    select nullif(split_part(c.listing_slug, '-o', 2), '')::bigint offer_id, count(*) n
    from public.contact_clicks c
    where c.listing_slug like 'trip-%-o%' and c.channel = 'whatsapp' and split_part(c.listing_slug, '-o', 2) ~ '^[0-9]+$'
    group by 1
  ), oc as (
    select o.*, coalesce(clk.n, 0) clicks from o left join clk on clk.offer_id = o.id
  ), direct as (
    -- WhatsApp buttons on the driver cards of /transfers (DriverWaButton, «driver-<slug>»), by click date
    select l.owner_id driver_id, count(*) n
    from public.contact_clicks c join public.listings l on c.listing_slug = 'driver-' || l.slug and l.kind = 'driver'
    where c.channel = 'whatsapp' and c.created_at >= p_from and c.created_at < p_to + 1 and l.owner_id is not null
    group by l.owner_id
  ), ids as (
    select driver_id from oc union select driver_id from direct
  ), drv as (
    select i.driver_id,
      (select l.name from public.listings l where l.owner_id = i.driver_id and l.kind = 'driver' order by (l.status = 'published') desc, l.id limit 1) name,
      count(o.id) offers, count(o.id) filter (where o.won) won, coalesce(sum(o.clicks), 0) clicks, round(avg(o.price)) avg_price,
      coalesce((select n from direct d where d.driver_id = i.driver_id), 0) direct,
      public.driver_paid(i.driver_id) pro
    from ids i left join oc o on o.driver_id = i.driver_id group by i.driver_id
  )
  select case when not public.is_admin() then null else jsonb_build_object(
    'totals', (select jsonb_build_object(
      'requests', count(*),
      'priced', count(*) filter (where exists (select 1 from o where o.request_id = r.id)),
      'open', count(*) filter (where status = 'open'),
      'chosen', count(*) filter (where status in ('chosen', 'completed')),
      'completed', count(*) filter (where status = 'completed'),
      'expired', count(*) filter (where status = 'expired'),
      'cancelled', count(*) filter (where status = 'cancelled'),
      'passengers', coalesce(sum(passengers), 0),
      'offers', (select count(*) from o),
      'drivers', (select count(distinct driver_id) from o),
      'avg_price', (select round(avg(price)) from o),
      'median_first_price_min', (select round(extract(epoch from percentile_cont(0.5) within group (order by dt)) / 60) from first_price),
      'wa_clicks', (select coalesce(sum(clicks), 0) from oc),
      'wa_requests', (select count(distinct request_id) from oc where clicks > 0),
      'wa_direct', (select coalesce(sum(n), 0) from direct),
      'rides', (select count(*) from public.rides x where x.created_at >= p_from and x.created_at < p_to + 1),
      'ride_clicks', (select count(*) from public.contact_clicks c where c.listing_slug like 'ride-%' and c.created_at >= p_from and c.created_at < p_to + 1)
    ) from r),
    'weeks', coalesce((select jsonb_agg(w order by w->>'week') from (
      select jsonb_build_object('week', to_char(date_trunc('week', r.created_at at time zone 'Asia/Bishkek'), 'YYYY-MM-DD'),
        'requests', count(*),
        'priced', count(*) filter (where exists (select 1 from o where o.request_id = r.id)),
        'chosen', count(*) filter (where r.status in ('chosen', 'completed')),
        'clicks', coalesce(sum((select sum(clicks) from oc where oc.request_id = r.id)), 0)) w
      from r group by date_trunc('week', r.created_at at time zone 'Asia/Bishkek')) s), '[]'::jsonb),
    'routes', coalesce((select jsonb_agg(x order by (x->>'requests')::int desc) from (
      select jsonb_build_object('from', r.from_place, 'to', r.to_place, 'requests', count(*),
        'priced', count(*) filter (where exists (select 1 from o where o.request_id = r.id)),
        'chosen', count(*) filter (where r.status in ('chosen', 'completed')),
        'avg_price', (select round(avg(o.price)) from o where o.from_place = r.from_place and o.to_place = r.to_place)) x
      from r group by r.from_place, r.to_place order by count(*) desc limit 20) s), '[]'::jsonb),
    'drivers', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(d.name, 'Водитель'), 'offers', d.offers, 'won', d.won,
        'clicks', d.clicks, 'direct', d.direct, 'avg_price', d.avg_price, 'pro', d.pro) order by d.offers desc, d.direct desc) from drv d), '[]'::jsonb)
  ) end
$$;
revoke all on function public.admin_transfer_stats(date, date) from public;
grant execute on function public.admin_transfer_stats(date, date) to authenticated;
