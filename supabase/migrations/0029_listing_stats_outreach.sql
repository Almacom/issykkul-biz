-- Admin → «Статистика»: per-stay demand for a period (WhatsApp / Telegram / phone clicks, availability questions)
-- and the host outreach list for selling plans (host contact, status, note).
create table if not exists public.host_outreach (
  listing_id bigint primary key references public.listings on delete cascade,
  contact text check (char_length(contact) <= 120),
  status text not null default 'todo' check (status in ('todo', 'sent', 'agreed', 'refused', 'remove')),
  note text check (char_length(note) <= 1000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles on delete set null
);
alter table public.host_outreach enable row level security;
drop policy if exists "admin manages outreach" on public.host_outreach;
create policy "admin manages outreach" on public.host_outreach for all using (public.is_admin()) with check (public.is_admin());

create or replace function public.admin_listing_stats(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with c as (
    select listing_slug s,
           count(*) filter (where channel = 'whatsapp') wa,
           count(*) filter (where channel = 'telegram') tg,
           count(*) filter (where channel = 'phone') ph
    from public.contact_clicks where created_at >= p_from and created_at < p_to + 1 group by 1
  ), q as (
    select listing_slug s, count(*) n from public.inquiries where created_at >= p_from and created_at < p_to + 1 group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'slug', l.slug, 'name', l.name, 'village', l.data->>'village', 'status', l.status,
    'plan', l.plan, 'plan_until', l.plan_until, 'owner', p.email, 'owner_phone', p.phone,
    'whatsapp', l.whatsapp, 'phone', l.phone,
    'wa', coalesce(c.wa, 0), 'tg', coalesce(c.tg, 0), 'ph', coalesce(c.ph, 0), 'inq', coalesce(q.n, 0),
    'o_contact', o.contact, 'o_status', coalesce(o.status, 'todo'), 'o_note', o.note, 'o_at', o.updated_at
  ) order by coalesce(c.wa, 0) + coalesce(c.tg, 0) + coalesce(c.ph, 0) + coalesce(q.n, 0) desc, l.name), '[]'::jsonb)
  from public.listings l
  left join public.profiles p on p.id = l.owner_id
  left join c on c.s = l.slug
  left join q on q.s = l.slug
  left join public.host_outreach o on o.listing_id = l.id
  where l.kind = 'stay' and public.is_admin()
$$;
grant execute on function public.admin_listing_stats(date, date) to authenticated;
