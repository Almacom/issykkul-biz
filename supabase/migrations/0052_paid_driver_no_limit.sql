-- A driver with an active paid «Водитель» plan is not bound by the new-driver limit
-- (at most 3 waiting offers until the first completed trip). Owner's decision, Dec 2026.
create or replace function public.driver_paid(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.listings
    where owner_id = uid and kind = 'driver' and status = 'published'
      and plan = 'driver' and (plan_until is null or plan_until >= current_date))
$$;
revoke execute on function public.driver_paid(uuid) from public, anon, authenticated;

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
  -- a driver without completed trips and without a paid plan may keep at most 3 offers waiting for an answer
  if public.driver_completed(auth.uid()) = 0 and not public.driver_paid(auth.uid()) and (
      select count(*) from public.transfer_offers o join public.transfer_requests r on r.id = o.request_id
      where o.driver_id = auth.uid() and o.request_id <> p_request and r.status = 'open' and r.trip_date >= current_date) >= 3 then
    raise exception 'new_driver_limit';
  end if;
  insert into public.transfer_offers (request_id, driver_id, listing_id, price, note)
  values (p_request, auth.uid(), lid, p_price, nullif(trim(p_note), ''))
  on conflict (request_id, driver_id) do update set price = excluded.price, note = excluded.note, listing_id = excluded.listing_id, created_at = now();
end $function$;
