-- /become-driver shows real open transfer requests without the tourist's details (no name, WhatsApp, e-mail or note):
-- route, date, passengers and how many prices were sent. Anyone may read it; a signed-in driver also sees his price.
create or replace function public.public_open_requests()
 returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(x order by x->>'date', (x->>'id')::bigint), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', r.id, 'code', r.code, 'from', r.from_place, 'to', r.to_place, 'date', r.trip_date,
      'passengers', r.passengers,
      'offers', (select count(*) from public.transfer_offers o where o.request_id = r.id),
      'my_price', case when auth.uid() is not null then
        (select price from public.transfer_offers o where o.request_id = r.id and o.driver_id = auth.uid()) end
    ) x
    from public.transfer_requests r
    where r.status = 'open' and r.trip_date >= current_date
    order by r.trip_date, r.id
    limit 20
  ) s
$function$;
revoke all on function public.public_open_requests() from public;
grant execute on function public.public_open_requests() to anon, authenticated;
