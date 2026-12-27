-- «PRO» badge: drivers with an active paid driver plan (driver_paid()) are marked in offers (trip page) and on route pages

CREATE OR REPLACE FUNCTION public.get_transfer_request(p_token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        'car', l.data->>'car', 'seats', l.data->>'seats', 'vehicle', l.data->>'vehicle', 'drive', l.data->>'drive', 'year', l.data->>'year',
        'company', coalesce((l.data->>'company')::boolean, false),
        'photos', coalesce(l.data->'photos', '[]'::jsonb),
        'languages', coalesce(l.data->'languages', '[]'::jsonb),
        'cities', coalesce(l.data->'cities', '[]'::jsonb),
        'about', l.data->>'description',
        'since', l.created_at,
        'trips', public.driver_completed(o.driver_id),
        'super', public.is_super_driver(o.driver_id),
        'pro', public.driver_paid(o.driver_id),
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

CREATE OR REPLACE FUNCTION public.public_driver_stats()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_object_agg(l.slug, jsonb_build_object(
    'trips', public.driver_completed(l.owner_id),
    'rating', (select round(avg(rating)::numeric, 1) from public.transfer_ratings where target_id = l.owner_id and author_role = 'tourist'),
    'n', (select count(*) from public.transfer_ratings where target_id = l.owner_id and author_role = 'tourist'),
    'super', public.is_super_driver(l.owner_id),
    'pro', public.driver_paid(l.owner_id)
  )), '{}'::jsonb)
  from public.listings l
  where l.kind = 'driver' and l.status = 'published' and l.owner_id is not null
$function$;
