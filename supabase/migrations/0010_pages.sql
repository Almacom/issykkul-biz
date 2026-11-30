-- Admin edits of text pages (guide, villages, excursions, beaches, blog, FAQ…) on top of the migrated JSON,
-- plus pages created in the admin panel. Merged into the site at build time (src/lib/content.ts).
create table if not exists public.page_overrides (
  path text primary key check (path ~ '^/[a-z0-9/_-]+$'),
  section text,
  h1 text,
  seo_title text,
  seo_description text,
  html text,
  photo text,
  hidden boolean not null default false,
  is_new boolean not null default false,
  updated_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.page_overrides enable row level security;
create policy "public reads page overrides" on public.page_overrides for select using (true);
create policy "admins edit pages" on public.page_overrides for all using (public.is_admin()) with check (public.is_admin());
