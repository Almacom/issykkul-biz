-- Public reply under a review: from the host or from the service (Issykkul.Biz), written by an admin.
alter table public.reviews add column if not exists reply text check (char_length(reply) <= 2000);
alter table public.reviews add column if not exists reply_by text check (reply_by in ('owner', 'service'));
alter table public.reviews add column if not exists reply_at timestamptz;
alter table public.review_overrides add column if not exists reply text check (char_length(reply) <= 2000);
alter table public.review_overrides add column if not exists reply_by text check (reply_by in ('owner', 'service'));
alter table public.review_overrides add column if not exists reply_at timestamptz;

-- tourists cannot send a reply with their own review (only admins write replies)
drop policy if exists "anyone sends a review" on public.reviews;
create policy "anyone sends a review" on public.reviews for insert
  with check (status = 'pending' and reply is null and reply_by is null and reply_at is null);
