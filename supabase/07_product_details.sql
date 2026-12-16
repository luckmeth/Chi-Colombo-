-- Run once in the Supabase SQL Editor for an existing store.
begin;
alter table public.products
  add column if not exists size_chart text,
  add column if not exists chart_image text,
  add column if not exists shipping_details text;

create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 60),
  rating smallint not null check (rating between 1 and 5),
  body text not null check (length(trim(body)) between 1 and 1500),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists product_reviews_lookup
  on public.product_reviews(product_id, approved, created_at desc);
-- All review reads and writes go through the API.
alter table public.product_reviews enable row level security;
revoke all on public.product_reviews from anon, authenticated;
grant select, insert, update, delete on public.product_reviews to service_role;
commit;
