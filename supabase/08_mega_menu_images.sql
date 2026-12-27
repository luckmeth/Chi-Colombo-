-- Add independent admin-managed images for the two featured mega-menu cards.
-- Safe to run on existing or new installations.
alter table public.app_settings
  add column if not exists mega_menu_images jsonb not null default '[]'::jsonb;
