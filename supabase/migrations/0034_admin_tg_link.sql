-- Admin creates a Telegram link for a driver: the driver only taps it and presses «Старт» in @IssykkulBizBot.
create or replace function public.admin_tg_link_for(p_listing bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid; c text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select owner_id into uid from public.listings where id = p_listing and kind = 'driver';
  if uid is null then raise exception 'no_owner'; end if;
  c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
  update public.profiles set tg_link_code = c where id = uid;
  return c;
end $$;
revoke execute on function public.admin_tg_link_for(bigint) from public, anon;
grant execute on function public.admin_tg_link_for(bigint) to authenticated;
