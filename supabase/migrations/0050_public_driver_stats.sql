-- Route pages list "our drivers" without contacts: build time reads only the rating and completed trips per driver listing.
create or replace function public.public_driver_stats()
 returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_object_agg(l.slug, jsonb_build_object(
    'trips', public.driver_completed(l.owner_id),
    'rating', (select round(avg(rating)::numeric, 1) from public.transfer_ratings where target_id = l.owner_id and author_role = 'tourist'),
    'n', (select count(*) from public.transfer_ratings where target_id = l.owner_id and author_role = 'tourist'),
    'super', public.is_super_driver(l.owner_id)
  )), '{}'::jsonb)
  from public.listings l
  where l.kind = 'driver' and l.status = 'published' and l.owner_id is not null
$function$;
revoke all on function public.public_driver_stats() from public;
grant execute on function public.public_driver_stats() to anon, authenticated;
