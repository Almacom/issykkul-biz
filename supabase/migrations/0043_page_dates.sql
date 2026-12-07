-- Article pages show their date: created_at of pages added in the admin, updated_at of edited ones.
alter table public.page_overrides add column if not exists created_at timestamptz not null default now();
update public.page_overrides set created_at = updated_at where created_at > updated_at;
