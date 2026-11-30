-- Photos uploaded from the dashboard (rooms, later albums): public Storage bucket "listing-photos",
-- one folder per listing (<slug>/<uuid>.jpg). Admins upload to any folder, owners only to their own listings'.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 4194304, array['image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 4194304, allowed_mime_types = array['image/jpeg', 'image/webp'];

create or replace function public.can_edit_listing_photos(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_name ~ '^[a-z0-9_-]+/[0-9a-f-]{36}\.(jpg|webp)$'
     and (public.is_admin() or exists (
       select 1 from public.listings l where l.slug = split_part(p_name, '/', 1) and l.owner_id = auth.uid()));
$$;

drop policy if exists "owners and admins upload listing photos" on storage.objects;
create policy "owners and admins upload listing photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and public.can_edit_listing_photos(name));
drop policy if exists "owners and admins delete listing photos" on storage.objects;
create policy "owners and admins delete listing photos" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and public.can_edit_listing_photos(name));
