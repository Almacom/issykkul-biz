-- Admin edits of reviews migrated from the old site (public/content/reviews/*.json): fix the text, the name
-- or the rating, or hide a review. Merged into the site at build time (getReviews in src/lib/content.ts).
-- Reviews written on the new site are edited directly in public.reviews.
create table if not exists public.review_overrides (
  review_id bigint primary key,
  listing_slug text not null,
  author text check (char_length(author) <= 80),
  title text check (char_length(title) <= 200),
  text text check (char_length(text) <= 10000),
  rating smallint check (rating between 1 and 5),
  hidden boolean not null default false,
  updated_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists review_overrides_slug_idx on public.review_overrides (listing_slug);
alter table public.review_overrides enable row level security;
drop policy if exists "public reads review overrides" on public.review_overrides;
create policy "public reads review overrides" on public.review_overrides for select using (true);
drop policy if exists "admins edit review overrides" on public.review_overrides;
create policy "admins edit review overrides" on public.review_overrides for all using (public.is_admin()) with check (public.is_admin());
