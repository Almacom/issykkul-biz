-- A driver without completed trips and without a paid driver plan may keep up to 10 waiting offers (was 3: in Dec 2026 nobody had completed trips yet, so every unpaid driver hit it)

CREATE OR REPLACE FUNCTION public.make_transfer_offer(p_request bigint, p_price integer, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      where o.driver_id = auth.uid() and o.request_id <> p_request and r.status = 'open' and r.trip_date >= current_date) >= 10 then
    raise exception 'new_driver_limit';
  end if;
  insert into public.transfer_offers (request_id, driver_id, listing_id, price, note)
  values (p_request, auth.uid(), lid, p_price, nullif(trim(p_note), ''))
  on conflict (request_id, driver_id) do update set price = excluded.price, note = excluded.note, listing_id = excluded.listing_id, created_at = now();
end $function$;
