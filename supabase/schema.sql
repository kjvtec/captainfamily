-- Family LINE Photo Gallery - Supabase PostgreSQL Schema
-- Run this in Supabase SQL Editor

create extension if not exists pgcrypto;

-- 1. App settings (singleton row id = 1)
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  google_refresh_token_enc text,
  google_email text,
  drive_root_folder_id text,
  drive_root_folder_name text default 'Family Line Photos',
  album_window_minutes integer not null default 10,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id)
values (1)
on conflict (id) do nothing;

-- 2. Albums
create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  drive_folder_id text,
  line_group_id text,
  share_token text unique,
  is_share_enabled boolean not null default true,
  cover_media_id uuid,
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_albums_group_activity
  on public.albums (line_group_id, last_activity_at desc);

create index if not exists idx_albums_created_at
  on public.albums (created_at desc);

-- 3. Media items (images & videos)
create table if not exists public.media_items (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.albums(id) on delete cascade,
  drive_file_id text not null unique,
  file_name text not null,
  media_type text not null check (media_type in ('image', 'video')),
  mime_type text not null,
  size_bytes bigint,
  line_message_id text,
  uploaded_by text,
  created_at timestamptz not null default now()
);

create index if not exists idx_media_album_created
  on public.media_items (album_id, created_at asc);

-- Enable RLS on all tables (no anon/authenticated policies: server-only via service_role)
alter table public.app_settings enable row level security;
alter table public.albums enable row level security;
alter table public.media_items enable row level security;

-- Atomic helper to avoid race conditions when LINE sends multiple photos simultaneously
create or replace function public.get_or_create_active_album(
  p_group_id text,
  p_default_title text,
  p_share_token text,
  p_window_minutes integer default 10
)
returns table (
  id uuid,
  title text,
  drive_folder_id text,
  share_token text,
  is_new boolean
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_album public.albums%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext(coalesce(p_group_id, 'default')));

  select *
  into v_album
  from public.albums a
  where a.line_group_id = p_group_id
    and (a.created_at at time zone 'Asia/Bangkok')::date = (now() at time zone 'Asia/Bangkok')::date
  order by a.created_at desc
  limit 1;

  if found then
    update public.albums a
    set last_activity_at = now()
    where a.id = v_album.id;

    return query
    select v_album.id, v_album.title, v_album.drive_folder_id, v_album.share_token, false;
  else
    insert into public.albums (title, line_group_id, share_token, is_share_enabled, last_activity_at)
    values (p_default_title, p_group_id, p_share_token, true, now())
    returning * into v_album;

    return query
    select v_album.id, v_album.title, v_album.drive_folder_id, v_album.share_token, true;
  end if;
end;
$$;

revoke all on function public.get_or_create_active_album(text, text, text, integer) from public;
grant execute on function public.get_or_create_active_album(text, text, text, integer) to service_role;
