-- New transfer status «expired» (Просрочена): an open request (no driver chosen) whose trip time has passed.
-- Set by pg_cron every 15 min (expire_transfer_requests()); sorted last in /admin → «Трансферы» (status_rank 5).
-- A chosen trip stays «chosen» after the date: the driver still presses «Завершить поездку».
alter table public.transfer_requests drop constraint if exists transfer_requests_status_check;
alter table public.transfer_requests add constraint transfer_requests_status_check
  check (status in ('open', 'chosen', 'completed', 'cancelled', 'expired'));

drop index if exists public.transfer_requests_rank_date;
alter table public.transfer_requests drop column if exists status_rank;
alter table public.transfer_requests add column status_rank smallint
  generated always as (case status when 'open' then 1 when 'chosen' then 2 when 'completed' then 3 when 'cancelled' then 4 else 5 end) stored;
create index if not exists transfer_requests_rank_date on public.transfer_requests (status_rank, trip_date);

create or replace function public.expire_transfer_requests() returns int
language plpgsql security definer set search_path to '' as $function$
declare n int;
begin
  update public.transfer_requests set status = 'expired'
  where status = 'open' and public.trip_at(trip_date, trip_time) < now();
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.expire_transfer_requests() from public, anon, authenticated;

select cron.unschedule('expire-transfer-requests') where exists (select 1 from cron.job where jobname = 'expire-transfer-requests');
select cron.schedule('expire-transfer-requests', '*/15 * * * *', 'select public.expire_transfer_requests()');

-- the tourist cannot choose a driver in an expired request
CREATE OR REPLACE FUNCTION public.choose_transfer_offer(p_token uuid, p_offer bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record;
begin
  select * into r from public.transfer_requests where token = p_token;
  if r is null or not public.can_see_trip(r.tourist_id) then raise exception 'not_found'; end if;
  if r.status in ('cancelled', 'completed', 'expired') then raise exception 'closed'; end if;
  if not exists (select 1 from public.transfer_offers o where o.id = p_offer and o.request_id = r.id) then raise exception 'bad_offer'; end if;
  if r.chosen_offer = p_offer then return; end if;
  if r.chosen_offer is not null and r.choice_changes >= 1 then raise exception 'choice_limit'; end if;
  update public.transfer_requests set status = 'chosen', chosen_offer = p_offer,
    choice_changes = choice_changes + case when r.chosen_offer is null then 0 else 1 end
  where id = r.id;
end $function$
;

select public.expire_transfer_requests();
