-- Super admin: everything an admin can do, plus managing admins and deleting/hiding any listing.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('owner', 'driver', 'admin', 'superadmin'));

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'superadmin'))
$$;

create or replace function public.is_superadmin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'superadmin')
$$;

-- emails that get a role on first sign-in
alter table public.admin_emails add column if not exists role text not null default 'admin' check (role in ('admin', 'superadmin'));
insert into public.admin_emails (email, role) values ('aspnetall@gmail.com', 'superadmin')
  on conflict (email) do update set role = 'superadmin';

drop policy if exists "admins read admin_emails" on public.admin_emails;
create policy "admins read admin_emails" on public.admin_emails for select using (public.is_admin());
create policy "superadmin manages admin_emails" on public.admin_emails for all using (public.is_superadmin()) with check (public.is_superadmin());

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    lower(new.email),
    coalesce((select a.role from public.admin_emails a where a.email = lower(new.email)), 'owner')
  );
  return new;
end $$;

-- only the super admin (or SQL run by the project owner) changes roles
create or replace function public.protect_profile_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_superadmin() then new.role := old.role; end if;
  return new;
end $$;

-- already signed in before this migration
update public.profiles p set role = a.role
from auth.users u, public.admin_emails a
where p.id = u.id and lower(u.email) = a.email and p.role <> a.role;

-- the public site must also hide migrated listings that an admin hid or deleted
create or replace function public.hidden_listing_slugs() returns setof text
language sql stable security definer set search_path = '' as $$
  select slug from public.listings where status in ('hidden', 'draft')
$$;
grant execute on function public.hidden_listing_slugs() to anon, authenticated;

-- super admin: role of a user by email (the user must have signed in once)
create or replace function public.set_user_role(p_email text, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_superadmin() then raise exception 'superadmin_only'; end if;
  if p_role not in ('owner', 'driver', 'admin', 'superadmin') then raise exception 'bad_role'; end if;
  update public.profiles set role = p_role where email = lower(trim(p_email));
end $$;
grant execute on function public.set_user_role(text, text) to authenticated;
