-- Admin → «Водители» → «Подробнее»: plan history (subscriptions, payment requests), tourists' reviews, trips.
create or replace function public.admin_drivers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'slug', l.slug, 'name', l.name, 'status', l.status, 'plan', l.plan, 'plan_until', l.plan_until,
    'whatsapp', l.whatsapp, 'phone', l.phone, 'telegram', l.telegram, 'data', l.data, 'created_at', l.created_at, 'updated_at', l.updated_at,
    'email', p.email, 'owner', p.full_name, 'owner_phone', p.phone, 'owner_since', p.created_at, 'tg', p.tg_chat_id is not null,
    'offers', (select count(*) from public.transfer_offers o where o.listing_id = l.id),
    'won', (select count(*) from public.transfer_offers o join public.transfer_requests r on r.chosen_offer = o.id where o.listing_id = l.id),
    'completed', case when l.owner_id is not null then public.driver_completed(l.owner_id) else 0 end,
    'rating', case when l.owner_id is not null then public.person_rating(l.owner_id, 'tourist') end,
    'super', case when l.owner_id is not null then public.is_super_driver(l.owner_id) else false end,
    'subs', coalesce((select jsonb_agg(jsonb_build_object('plan', s.plan, 'starts', s.starts_at, 'ends', s.ends_at, 'amount', s.amount,
                       'note', s.note, 'at', s.created_at) order by s.created_at desc)
                      from public.subscriptions s where s.listing_id = l.id), '[]'::jsonb),
    'pay', coalesce((select jsonb_agg(jsonb_build_object('plan', q.plan, 'period', q.period, 'amount', q.amount, 'method', q.method,
                       'note', q.note, 'status', q.status, 'at', q.created_at, 'decided', q.decided_at) order by q.created_at desc)
                      from public.plan_requests q where q.listing_id = l.id), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('rating', x.rating, 'text', x.text, 'at', x.created_at, 'code', r.code,
                       'tourist', r.name, 'route', r.from_place || ' → ' || r.to_place) order by x.created_at desc)
                      from public.transfer_ratings x join public.transfer_requests r on r.id = x.request_id
                      where x.author_role = 'tourist' and l.owner_id is not null and x.target_id = l.owner_id), '[]'::jsonb),
    'trips', coalesce((select jsonb_agg(jsonb_build_object('code', r.code, 'route', r.from_place || ' → ' || r.to_place, 'date', r.trip_date,
                       'status', r.status, 'price', o.price) order by r.trip_date desc)
                      from public.transfer_offers o join public.transfer_requests r on r.chosen_offer = o.id where o.listing_id = l.id), '[]'::jsonb)
  ) order by (l.status = 'pending') desc, l.created_at desc), '[]'::jsonb)
  from public.listings l left join public.profiles p on p.id = l.owner_id
  where l.kind = 'driver' and public.is_admin()
$$;
