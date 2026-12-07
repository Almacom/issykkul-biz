-- /admin → «Трансферы» sorts by status (waiting for prices, chosen, completed, cancelled), then by trip date.
alter table public.transfer_requests add column if not exists status_rank smallint
  generated always as (case status when 'open' then 1 when 'chosen' then 2 when 'completed' then 3 else 4 end) stored;
create index if not exists transfer_requests_rank_date on public.transfer_requests (status_rank, trip_date);
