-- Transfer requests without an account again (owner's choice): a guest sends the form, the request opens by its link.
-- Signing in or registering from the request page attaches it to the account (claim_transfer_request), then the
-- tourist sees it in the dashboard and can rate the driver. Signed-in tourists' requests belong to them at once.
create or replace function public.create_transfer_request(
  p_from text, p_to text, p_date date, p_time text, p_passengers int, p_note text, p_name text, p_whatsapp text, p_email text
) returns table (code text, token uuid)
language plpgsql security definer set search_path = '' as $$
declare c text; t uuid; uid uuid := auth.uid(); em text;
begin
  if p_date < current_date then raise exception 'date_in_past'; end if;
  if (select count(*) from public.transfer_requests r
      where ((uid is not null and r.tourist_id = uid) or r.whatsapp = p_whatsapp) and r.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many_requests';
  end if;
  if uid is not null then select p.email into em from public.profiles p where p.id = uid; end if;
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
end $$;
grant execute on function public.create_transfer_request(text, text, date, text, int, text, text, text, text) to anon, authenticated;

-- a guest's request → the signed-in account (only while it has no owner)
create or replace function public.claim_transfer_request(p_token uuid) returns boolean
language sql security definer set search_path = '' as $$
  with u as (
    update public.transfer_requests set tourist_id = auth.uid()
    where token = p_token and tourist_id is null and auth.uid() is not null and not public.is_admin()
    returning 1
  ) select exists (select 1 from u)
$$;
grant execute on function public.claim_transfer_request(uuid) to authenticated;

-- request page: whose it is (mine: the signed-in tourist's; guest: no account yet)
create or replace function public.get_transfer_request(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date, 'time', r.trip_time,
    'passengers', r.passengers, 'note', r.note, 'name', r.name, 'status', r.status, 'chosen', r.chosen_offer,
    'created_at', r.created_at, 'completed_at', r.completed_at,
    'mine', r.tourist_id is not null and r.tourist_id = auth.uid(), 'guest', r.tourist_id is null,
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
