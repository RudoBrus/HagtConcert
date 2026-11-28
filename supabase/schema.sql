create table if not exists public.rsvps (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  registration_type text,
  artist_name text,
  instrument text,
  band_name text,
  band_members text,
  created_at timestamptz not null default now()
);

alter table public.rsvps add column if not exists registration_type text;
alter table public.rsvps add column if not exists artist_name text;
alter table public.rsvps add column if not exists instrument text;
alter table public.rsvps add column if not exists band_name text;
alter table public.rsvps add column if not exists band_members text;

alter table public.rsvps drop constraint if exists rsvps_attendance_check;
alter table public.rsvps drop constraint if exists rsvps_playing_check;
alter table public.rsvps drop constraint if exists rsvps_dinner_check;
alter table public.rsvps drop constraint if exists rsvps_name_length;
alter table public.rsvps drop constraint if exists rsvps_performance_length;
alter table public.rsvps drop constraint if exists rsvps_performance_matches_playing;
alter table public.rsvps drop constraint if exists rsvps_registration_fields;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'rsvps'
      and column_name = 'playing'
  ) then
    execute $migration$
      update public.rsvps
      set registration_type = case when playing = 'yes' then 'artist' else 'audience' end
      where registration_type is null
    $migration$;
  else
    update public.rsvps
    set registration_type = 'audience'
    where registration_type is null;
  end if;
end
$$;

alter table public.rsvps alter column registration_type set not null;
drop policy if exists "Anyone can submit an RSVP" on public.rsvps;
alter table public.rsvps
  drop column if exists attendance,
  drop column if exists playing,
  drop column if exists performance,
  drop column if exists dinner;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.rsvps'::regclass and conname = 'rsvps_name_length'
  ) then
    alter table public.rsvps
      add constraint rsvps_name_length
      check (char_length(btrim(name)) between 1 and 120);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.rsvps'::regclass and conname = 'rsvps_registration_fields'
  ) then
    alter table public.rsvps
      add constraint rsvps_registration_fields
      check (
        (
          registration_type = 'artist'
          and band_name is null
          and band_members is null
          and (instrument is null or char_length(btrim(instrument)) between 1 and 120)
          and (artist_name is null or char_length(btrim(artist_name)) between 1 and 120)
        )
        or (
          registration_type = 'band'
          and artist_name is null
          and instrument is null
          and band_name is not null
          and char_length(btrim(band_name)) between 1 and 120
          and band_members is not null
          and char_length(btrim(band_members)) between 1 and 500
        )
        or (
          registration_type = 'audience'
          and artist_name is null
          and instrument is null
          and band_name is null
          and band_members is null
        )
      );
  end if;
end
$$;

alter table public.rsvps enable row level security;
revoke all on table public.rsvps from anon, authenticated;
grant insert (name, registration_type, artist_name, instrument, band_name, band_members)
  on table public.rsvps to anon, authenticated;

create policy "Anyone can submit an RSVP"
  on public.rsvps
  for insert
  to anon, authenticated
  with check (true);

create table if not exists public.lineup (
  id uuid primary key references public.rsvps(id) on delete cascade,
  entry_type text not null check (entry_type in ('artist', 'band')),
  display_name text not null,
  instrument text,
  members text,
  photo_path text,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.lineup add column if not exists instrument text;
alter table public.lineup add column if not exists photo_path text;
alter table public.lineup add column if not exists is_published boolean not null default true;

alter table public.lineup drop constraint if exists lineup_display_name_length;
alter table public.lineup drop constraint if exists lineup_entry_fields;
alter table public.lineup
  add constraint lineup_display_name_length
    check (char_length(btrim(display_name)) between 1 and 120),
  add constraint lineup_entry_fields
    check (
      (
        entry_type = 'artist'
        and (instrument is null or char_length(btrim(instrument)) between 1 and 120)
        and members is null
      )
      or (
        entry_type = 'band'
        and instrument is null
        and members is not null
        and char_length(btrim(members)) between 1 and 500
      )
    );

alter table public.lineup enable row level security;
revoke all on table public.lineup from anon, authenticated;
grant select on table public.lineup to anon, authenticated;
grant update (display_name, instrument, members, photo_path, is_published)
  on table public.lineup to authenticated;

drop policy if exists "Anyone can view the public lineup" on public.lineup;
create policy "Anyone can view the public lineup"
  on public.lineup
  for select
  to anon, authenticated
  using (is_published);

drop policy if exists "Approved organizers can update lineup photos" on public.lineup;
drop policy if exists "Shared organizers can view all lineup entries" on public.lineup;
create policy "Shared organizers can view all lineup entries"
  on public.lineup
  for select
  to authenticated
  using (true);

drop policy if exists "Shared organizers can edit lineup" on public.lineup;
create policy "Shared organizers can edit lineup"
  on public.lineup
  for update
  to authenticated
  using (true)
  with check (true);

create table if not exists public.lineup_revision (
  id boolean primary key default true check (id),
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.lineup_revision (id)
values (true)
on conflict (id) do nothing;

alter table public.lineup_revision enable row level security;
revoke all on table public.lineup_revision from anon, authenticated;
grant select on table public.lineup_revision to anon, authenticated;

drop policy if exists "Anyone can read lineup revision" on public.lineup_revision;
create policy "Anyone can read lineup revision"
  on public.lineup_revision
  for select
  to anon, authenticated
  using (true);

create or replace function public.bump_lineup_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.lineup_revision
  set revision = revision + 1,
      updated_at = now()
  where id = true;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.bump_lineup_revision() from public, anon, authenticated;

drop trigger if exists lineup_bump_revision on public.lineup;
create trigger lineup_bump_revision
  after insert or update or delete on public.lineup
  for each row execute function public.bump_lineup_revision();

drop policy if exists "Lineup editors can upload photos" on storage.objects;
drop policy if exists "Lineup editors can replace photos" on storage.objects;
drop policy if exists "Lineup editors can remove photos" on storage.objects;
drop function if exists public.is_lineup_editor();
drop table if exists public.lineup_editors;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lineup-photos',
  'lineup-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Lineup editors can upload photos" on storage.objects;
create policy "Lineup editors can upload photos"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'lineup-photos');

drop policy if exists "Lineup editors can replace photos" on storage.objects;
create policy "Lineup editors can replace photos"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'lineup-photos')
  with check (bucket_id = 'lineup-photos');

drop policy if exists "Lineup editors can remove photos" on storage.objects;
create policy "Lineup editors can remove photos"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'lineup-photos');

create or replace function public.add_rsvp_to_lineup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.registration_type in ('artist', 'band') then
    insert into public.lineup (id, entry_type, display_name, instrument, members, created_at)
    values (
      new.id,
      new.registration_type,
      case
        when new.registration_type = 'artist'
          then coalesce(nullif(btrim(new.artist_name), ''), new.name)
        else new.band_name
      end,
      new.instrument,
      new.band_members,
      new.created_at
    )
    on conflict (id) do update
    set entry_type = excluded.entry_type,
        display_name = excluded.display_name,
        instrument = excluded.instrument,
        members = excluded.members,
        created_at = excluded.created_at;
  end if;
  return new;
end;
$$;

revoke all on function public.add_rsvp_to_lineup() from public, anon, authenticated;

drop trigger if exists rsvps_add_to_lineup on public.rsvps;
create trigger rsvps_add_to_lineup
  after insert on public.rsvps
  for each row execute function public.add_rsvp_to_lineup();

insert into public.lineup (id, entry_type, display_name, instrument, members, created_at)
select
  id,
  registration_type,
  case
    when registration_type = 'artist' then coalesce(nullif(btrim(artist_name), ''), name)
    else band_name
  end,
  instrument,
  band_members,
  created_at
from public.rsvps
where registration_type in ('artist', 'band')
on conflict (id) do nothing;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'lineup'
    ) then
    alter publication supabase_realtime add table public.lineup;
  end if;

  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'lineup_revision'
    ) then
    alter publication supabase_realtime add table public.lineup_revision;
  end if;
end
$$;
