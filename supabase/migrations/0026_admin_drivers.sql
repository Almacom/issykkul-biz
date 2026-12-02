-- Admin → «Водители»: every driver listing (any status) with its owner, plan and trip stats.
create or replace function public.admin_drivers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'slug', l.slug, 'name', l.name, 'status', l.status, 'plan', l.plan, 'plan_until', l.plan_until,
    'whatsapp', l.whatsapp, 'phone', l.phone, 'data', l.data, 'created_at', l.created_at,
    'email', p.email, 'owner', p.full_name, 'tg', p.tg_chat_id is not null,
    'offers', (select count(*) from public.transfer_offers o where o.listing_id = l.id),
    'completed', case when l.owner_id is not null then public.driver_completed(l.owner_id) else 0 end,
    'rating', case when l.owner_id is not null then public.person_rating(l.owner_id, 'tourist') end,
    'super', case when l.owner_id is not null then public.is_super_driver(l.owner_id) else false end
  ) order by (l.status = 'pending') desc, l.created_at desc), '[]'::jsonb)
  from public.listings l left join public.profiles p on p.id = l.owner_id
  where l.kind = 'driver' and public.is_admin()
$$;
grant execute on function public.admin_drivers() to authenticated;
