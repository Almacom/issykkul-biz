-- Photos in tourists' reviews: up to 6 per review, in the public Storage bucket "review-photos".
-- Anyone may upload (no sign-in, like the review itself) but only small images under pending/ with a random name;
-- the review stays pending until the admin approves it, and the admin can delete files.
alter table public.reviews add column if not exists photos text[] not null default '{}';

create or replace function public.valid_review_photos(p text[]) returns boolean
language sql immutable as $$
  select coalesce(array_length(p, 1), 0) <= 6
     and not exists (select 1 from unnest(p) k where k !~ '^pending/[0-9a-f-]{36}\.(jpg|webp)$')
$$;
alter table public.reviews drop constraint if exists reviews_photos_check;
alter table public.reviews add constraint reviews_photos_check check (public.valid_review_photos(photos));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-photos', 'review-photos', true, 3145728, array['image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg', 'image/webp'];

drop policy if exists "anyone uploads review photos" on storage.objects;
create policy "anyone uploads review photos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'review-photos' and name ~ '^pending/[0-9a-f-]{36}\.(jpg|webp)$');
drop policy if exists "admin manages review photos" on storage.objects;
create policy "admin manages review photos" on storage.objects for all to authenticated
  using (bucket_id = 'review-photos' and public.is_admin())
  with check (bucket_id = 'review-photos' and public.is_admin());
