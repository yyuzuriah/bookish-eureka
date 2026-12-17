create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  name text not null default 'Halo user',
  bio text not null default '',
  location text not null default '',
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array'),
  accent text not null default '#b89af3' check (accent ~ '^#[0-9A-Fa-f]{6}$'),
  background text not null default '#29243a' check (background ~ '^#[0-9A-Fa-f]{6}$'),
  font text not null default 'manrope' check (font in ('manrope', 'dm-sans', 'serif')),
  is_public boolean not null default true,
  avatar_url text not null default '',
  layout_mode text not null default 'panel' check (layout_mode in ('panel', 'bleed')),
  background_url text not null default '',
  background_kind text not null default 'image' check (background_kind in ('image', 'video')),
  overlay_opacity integer not null default 35 check (overlay_opacity between 0 and 80),
  audio_url text not null default '',
  audio_loop boolean not null default true,
  cursor_url text not null default '',
  cursor_preset text not null default 'default' check (cursor_preset in ('default', 'sparkle', 'crosshair', 'pointer')),
  cursor_size integer not null default 32 check (cursor_size between 12 and 96),
  cursor_hotspot_x integer not null default 0 check (cursor_hotspot_x between 0 and 96),
  cursor_hotspot_y integer not null default 0 check (cursor_hotspot_y between 0 and 96),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
grant select on public.profiles to anon, authenticated;
grant update on public.profiles to authenticated;

drop policy if exists "halo profiles are public or owned" on public.profiles;
create policy "halo profiles are public or owned"
  on public.profiles for select to anon, authenticated
  using (is_public or id = (select auth.uid()));

drop policy if exists "halo owners update their profile" on public.profiles;
create policy "halo owners update their profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create or replace function public.create_halo_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  settings jsonb := coalesce(new.raw_user_meta_data->'profile_settings', '{}'::jsonb);
  requested_username text := lower(coalesce(new.raw_user_meta_data->>'username', ''));
begin
  if requested_username !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'Choose a username with 3-20 letters, numbers, or underscores.';
  end if;

  insert into public.profiles (
    id, username, name, bio, location, links, accent, background, font, is_public,
    avatar_url, layout_mode, background_url, background_kind, overlay_opacity,
    audio_url, audio_loop, cursor_url, cursor_preset, cursor_size,
    cursor_hotspot_x, cursor_hotspot_y
  ) values (
    new.id,
    requested_username,
    left(coalesce(new.raw_user_meta_data->>'name', 'Halo user'), 40),
    left(coalesce(settings->>'bio', ''), 180),
    left(coalesce(settings->>'location', ''), 60),
    case when jsonb_typeof(settings->'links') = 'array' then settings->'links' else '[]'::jsonb end,
    case when settings->>'accent' ~ '^#[0-9A-Fa-f]{6}$' then settings->>'accent' else '#b89af3' end,
    case when settings->>'background' ~ '^#[0-9A-Fa-f]{6}$' then settings->>'background' else '#29243a' end,
    case when settings->>'font' in ('manrope', 'dm-sans', 'serif') then settings->>'font' else 'manrope' end,
    case when settings->>'is_public' in ('true', 'false') then (settings->>'is_public')::boolean else true end,
    coalesce(settings->>'avatar_url', ''),
    case when settings->>'layout_mode' in ('panel', 'bleed') then settings->>'layout_mode' else 'panel' end,
    coalesce(settings->>'background_url', ''),
    case when settings->>'background_kind' in ('image', 'video') then settings->>'background_kind' else 'image' end,
    case when settings->>'overlay_opacity' ~ '^[0-9]{1,2}$'
      then least(80, greatest(0, (settings->>'overlay_opacity')::integer)) else 35 end,
    coalesce(settings->>'audio_url', ''),
    case when settings->>'audio_loop' in ('true', 'false') then (settings->>'audio_loop')::boolean else true end,
    coalesce(settings->>'cursor_url', ''),
    case when settings->>'cursor_preset' in ('default', 'sparkle', 'crosshair', 'pointer')
      then settings->>'cursor_preset' else 'default' end,
    case when settings->>'cursor_size' ~ '^[0-9]{1,3}$'
      then least(96, greatest(12, (settings->>'cursor_size')::integer)) else 32 end,
    case when settings->>'cursor_hotspot_x' ~ '^[0-9]{1,3}$'
      then least(96, greatest(0, (settings->>'cursor_hotspot_x')::integer)) else 0 end,
    case when settings->>'cursor_hotspot_y' ~ '^[0-9]{1,3}$'
      then least(96, greatest(0, (settings->>'cursor_hotspot_y')::integer)) else 0 end
  );
  return new;
end;
$$;

drop trigger if exists halo_create_profile_after_signup on auth.users;
create trigger halo_create_profile_after_signup
  after insert on auth.users
  for each row execute procedure public.create_halo_profile_for_new_user();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'halo-media',
  'halo-media',
  true,
  52428800,
  array[
    'image/*', 'video/mp4', 'video/webm', 'audio/*', 'application/octet-stream',
    'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "halo users upload to their own folder" on storage.objects;
create policy "halo users upload to their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'halo-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "halo users update files in their own folder" on storage.objects;
create policy "halo users update files in their own folder"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'halo-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'halo-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "halo users delete files in their own folder" on storage.objects;
create policy "halo users delete files in their own folder"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'halo-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
