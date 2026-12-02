-- Tourist's request page: full driver/car details for the offer popup
-- (car type, photos, languages, places, company, trips done, on the site since). Contacts and plate stay hidden until chosen.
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
        'car', l.data->>'car', 'seats', l.data->>'seats', 'vehicle', l.data->>'vehicle',
        'company', coalesce((l.data->>'company')::boolean, false),
        'photos', coalesce(l.data->'photos', '[]'::jsonb),
        'languages', coalesce(l.data->'languages', '[]'::jsonb),
        'cities', coalesce(l.data->'cities', '[]'::jsonb),
        'about', l.data->>'description',
        'since', l.created_at,
        'trips', (select count(*) from public.transfer_requests x join public.transfer_offers y on y.id = x.chosen_offer
                  where y.listing_id = l.id and x.status = 'chosen' and x.trip_date < current_date),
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
