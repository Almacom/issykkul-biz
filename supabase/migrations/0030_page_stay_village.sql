-- Text pages: which stays to show under an article. null = as on the old site (its related stays),
-- a village slug = stays in that village, 'none' = no stays block.
alter table public.page_overrides add column if not exists stay_village text check (char_length(stay_village) <= 60);
