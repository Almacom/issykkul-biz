-- Buying a plan: the host / driver picks a plan and period, pays by MBank / Elsom / O!Dengi and presses "I have paid".
-- That is a plan request; the admin checks the payment and activates it (a subscription row → apply_subscription
-- updates listings.plan / plan_until). info@ gets an e-mail.
create table if not exists public.plan_requests (
  id bigint generated always as identity primary key,
  listing_id bigint not null references public.listings on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  plan text not null check (plan in ('standard', 'premium', 'driver')),
  period text not null check (period in ('month', 'year')),
  amount int not null check (amount > 0),
  method text check (char_length(method) <= 40),
  note text check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'activated', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists plan_requests_status_idx on public.plan_requests (status, created_at desc);
alter table public.plan_requests enable row level security;
drop policy if exists "own or admin reads plan requests" on public.plan_requests;
create policy "own or admin reads plan requests" on public.plan_requests for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "owner sends plan request" on public.plan_requests;
create policy "owner sends plan request" on public.plan_requests for insert with check (
  user_id = auth.uid() and status = 'pending'
  and exists (select 1 from public.listings l where l.id = listing_id and l.owner_id = auth.uid()));
drop policy if exists "admin manages plan requests" on public.plan_requests;
create policy "admin manages plan requests" on public.plan_requests for all using (public.is_admin()) with check (public.is_admin());

-- admin: activate (subscription from the current end date when the same plan is still running) or reject
create or replace function public.decide_plan_request(p_id bigint, p_activate boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r record; l record; starts date;
begin
  if not public.is_admin() then raise exception 'admins_only'; end if;
  select * into r from plan_requests where id = p_id for update;
  if r is null or r.status <> 'pending' then raise exception 'not_pending'; end if;
  if p_activate then
    select * into l from listings where id = r.listing_id;
    starts := case when l.plan = r.plan and l.plan_until >= current_date then l.plan_until else current_date end;
    insert into subscriptions (listing_id, plan, starts_at, ends_at, amount, note, created_by)
    values (r.listing_id, r.plan, starts, starts + (case when r.period = 'year' then interval '1 year' else interval '1 month' end),
            r.amount, concat_ws(' · ', 'заявка #' || r.id, r.method, r.note), auth.uid());
  end if;
  update plan_requests set status = case when p_activate then 'activated' else 'rejected' end, decided_at = now() where id = p_id;
end $$;
revoke all on function public.decide_plan_request from public;
grant execute on function public.decide_plan_request to authenticated;

create or replace function public.mail_on_plan_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l record; who text;
begin
  select name, slug, kind into l from public.listings where id = new.listing_id;
  select coalesce(nullif(full_name, ''), email) || ', ' || email || coalesce(', ' || nullif(phone, ''), '') into who from public.profiles where id = new.user_id;
  perform public.notify_email(
    'Оплата тарифа: ' || l.name || ' — ' || new.amount || ' сом',
    'Пользователь сообщает об оплате тарифа.' || chr(10) || chr(10) ||
    'Объект: ' || l.name || chr(10) ||
    'Тариф: ' || new.plan || ', ' || (case when new.period = 'year' then 'год' else 'месяц' end) || ' — ' || new.amount || ' сом' || chr(10) ||
    coalesce('Способ: ' || new.method || chr(10), '') ||
    coalesce('Комментарий: ' || new.note || chr(10), '') ||
    'Кто: ' || coalesce(who, '?') || chr(10) || chr(10) ||
    'Проверьте поступление и активируйте: ' || public.site() || '/admin#payments');
  return new;
exception when others then return new;
end $$;
drop trigger if exists mail_plan_request on public.plan_requests;
create trigger mail_plan_request after insert on public.plan_requests for each row execute function public.mail_on_plan_request();
