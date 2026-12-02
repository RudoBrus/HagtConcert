create table if not exists public.rsvps (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  registration_group uuid not null default gen_random_uuid(),
  registration_type text,
  artist_name text,
  instrument text,
  band_name text,
  band_members text,
  photo_path text,
  photo_position_x integer not null default 50,
  photo_position_y integer not null default 50,
  created_at timestamptz not null default now()
);

alter table public.rsvps add column if not exists registration_type text;
alter table public.rsvps add column if not exists registration_group uuid;
alter table public.rsvps add column if not exists artist_name text;
alter table public.rsvps add column if not exists instrument text;
alter table public.rsvps add column if not exists band_name text;
alter table public.rsvps add column if not exists band_members text;
alter table public.rsvps add column if not exists photo_path text;
alter table public.rsvps add column if not exists photo_position_x integer not null default 50;
alter table public.rsvps add column if not exists photo_position_y integer not null default 50;
alter table public.rsvps drop constraint if exists rsvps_photo_position_range;
alter table public.rsvps
  add constraint rsvps_photo_position_range
  check (
    photo_position_x between 0 and 100
    and photo_position_y between 0 and 100
  );

update public.rsvps
set registration_group = gen_random_uuid()
where registration_group is null;

alter table public.rsvps
  alter column registration_group set default gen_random_uuid(),
  alter column registration_group set not null;
create index if not exists rsvps_registration_group_idx
  on public.rsvps (registration_group);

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

create table if not exists public.program_items (
  id uuid primary key default gen_random_uuid(),
  position integer not null,
  entry_type text not null check (entry_type in ('performance', 'break')),
  act_name text not null,
  songs jsonb not null default '[]'::jsonb,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.program_items drop constraint if exists program_items_content;
alter table public.program_items
  add constraint program_items_content
  check (
    char_length(btrim(act_name)) between 1 and 160
    and (
      (
        entry_type = 'performance'
        and case
          when jsonb_typeof(songs) = 'array' then jsonb_array_length(songs) > 0
          else false
        end
      )
      or (
        entry_type = 'break'
        and songs = '[]'::jsonb
      )
    )
  );

create index if not exists program_items_position_idx
  on public.program_items (position, created_at);

alter table public.program_items enable row level security;
revoke all on table public.program_items from anon, authenticated;
grant select on table public.program_items to anon, authenticated;
grant insert, update, delete on table public.program_items to authenticated;

drop policy if exists "Anyone can view published program" on public.program_items;
create policy "Anyone can view published program"
  on public.program_items
  for select
  to anon, authenticated
  using (is_published);

drop policy if exists "Organizers can view all program items" on public.program_items;
create policy "Organizers can view all program items"
  on public.program_items
  for select
  to authenticated
  using (true);

drop policy if exists "Organizers can add program items" on public.program_items;
create policy "Organizers can add program items"
  on public.program_items
  for insert
  to authenticated
  with check (true);

drop policy if exists "Organizers can edit program items" on public.program_items;
create policy "Organizers can edit program items"
  on public.program_items
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Organizers can remove program items" on public.program_items;
create policy "Organizers can remove program items"
  on public.program_items
  for delete
  to authenticated
  using (true);

create or replace function public.move_program_item(p_item_id uuid, p_direction integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_position integer;
  neighbor_id uuid;
  neighbor_position integer;
begin
  if auth.uid() is null or p_direction is null or p_direction not in (-1, 1) then
    raise exception 'Not authorized or invalid direction';
  end if;

  select position into current_position
  from public.program_items
  where id = p_item_id;

  if not found then
    return;
  end if;

  if p_direction = -1 then
    select id, position into neighbor_id, neighbor_position
    from public.program_items
    where position < current_position
    order by position desc, created_at desc
    limit 1;
  else
    select id, position into neighbor_id, neighbor_position
    from public.program_items
    where position > current_position
    order by position, created_at
    limit 1;
  end if;

  if neighbor_id is null then
    return;
  end if;

  update public.program_items set position = neighbor_position where id = p_item_id;
  update public.program_items set position = current_position where id = neighbor_id;
end;
$$;

revoke all on function public.move_program_item(uuid, integer) from public, anon, authenticated;
grant execute on function public.move_program_item(uuid, integer) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'program_items'
    ) then
    alter publication supabase_realtime add table public.program_items;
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
grant insert (id, name, registration_group, registration_type, artist_name, instrument, band_name, band_members)
  on table public.rsvps to anon, authenticated;
grant select on table public.rsvps to authenticated;
grant delete on table public.rsvps to authenticated;

create policy "Anyone can submit an RSVP"
  on public.rsvps
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Shared organizers can view RSVP list" on public.rsvps;
create policy "Shared organizers can view RSVP list"
  on public.rsvps
  for select
  to authenticated
  using (true);

drop policy if exists "Shared organizers can remove RSVP registrations" on public.rsvps;
create policy "Shared organizers can remove RSVP registrations"
  on public.rsvps
  for delete
  to authenticated
  using (true);

create table if not exists public.lineup (
  id uuid primary key default gen_random_uuid(),
  rsvp_id uuid not null references public.rsvps(id) on delete cascade,
  entry_type text not null check (entry_type in ('artist', 'band')),
  position integer,
  display_name text not null,
  instrument text,
  members text,
  photo_path text,
  photo_position_x integer not null default 50,
  photo_position_y integer not null default 50,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.lineup add column if not exists rsvp_id uuid;
alter table public.lineup add column if not exists position integer;
update public.lineup
set rsvp_id = id
where rsvp_id is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.lineup'::regclass
      and conname = 'lineup_rsvp_id_fkey'
  ) then
    alter table public.lineup
      add constraint lineup_rsvp_id_fkey
      foreign key (rsvp_id) references public.rsvps(id) on delete cascade;
  end if;
end
$$;

alter table public.lineup alter column id set default gen_random_uuid();
alter table public.lineup alter column rsvp_id set not null;
alter table public.lineup drop constraint if exists lineup_id_fkey;
create index if not exists lineup_rsvp_id_idx
  on public.lineup (rsvp_id);

with current_max as (
  select coalesce(max(position), 0) as position from public.lineup
),
ranked_null_positions as (
  select lineup.id, current_max.position + row_number() over (order by lineup.created_at, lineup.id) as position
  from public.lineup
  cross join current_max
  where lineup.position is null
)
update public.lineup
set position = ranked_null_positions.position
from ranked_null_positions
where public.lineup.id = ranked_null_positions.id;

create sequence if not exists public.lineup_position_seq;
select setval(
  'public.lineup_position_seq',
  coalesce((select max(position) from public.lineup), 0) + 1,
  false
);
alter table public.lineup
  alter column position set default nextval('public.lineup_position_seq'::regclass),
  alter column position set not null;
create index if not exists lineup_position_idx
  on public.lineup (position, created_at);

alter table public.lineup add column if not exists instrument text;
alter table public.lineup add column if not exists photo_path text;
alter table public.lineup add column if not exists photo_position_x integer not null default 50;
alter table public.lineup add column if not exists photo_position_y integer not null default 50;
alter table public.lineup add column if not exists is_published boolean not null default true;

alter table public.lineup drop constraint if exists lineup_display_name_length;
alter table public.lineup drop constraint if exists lineup_entry_fields;
alter table public.lineup drop constraint if exists lineup_photo_position_range;
alter table public.lineup
  add constraint lineup_display_name_length
    check (char_length(btrim(display_name)) between 1 and 120),
  add constraint lineup_photo_position_range
    check (
      photo_position_x between 0 and 100
      and photo_position_y between 0 and 100
    ),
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

create or replace function public.move_lineup_act(p_act_id uuid, p_direction integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_position integer;
  neighbor_id uuid;
  neighbor_position integer;
begin
  if auth.uid() is null or p_direction is null or p_direction not in (-1, 1) then
    raise exception 'Not authorized or invalid direction';
  end if;

  select position into current_position
  from public.lineup
  where id = p_act_id
  for update;

  if not found then
    return;
  end if;

  if p_direction = -1 then
    select id, position into neighbor_id, neighbor_position
    from public.lineup
    where position < current_position
    order by position desc, created_at desc, id desc
    limit 1
    for update;
  else
    select id, position into neighbor_id, neighbor_position
    from public.lineup
    where position > current_position
    order by position, created_at, id
    limit 1
    for update;
  end if;

  if neighbor_id is null then
    return;
  end if;

  update public.lineup set position = neighbor_position where id = p_act_id;
  update public.lineup set position = current_position where id = neighbor_id;
end;
$$;

revoke all on function public.move_lineup_act(uuid, integer) from public, anon, authenticated;
grant execute on function public.move_lineup_act(uuid, integer) to authenticated;

alter table public.lineup enable row level security;
revoke all on table public.lineup from anon, authenticated;
grant select on table public.lineup to anon, authenticated;
grant update (
  display_name, instrument, members, photo_path,
  photo_position_x, photo_position_y, is_published
)
  on table public.lineup to authenticated;
grant delete on table public.lineup to authenticated;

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

drop policy if exists "Shared organizers can remove lineup acts" on public.lineup;
create policy "Shared organizers can remove lineup acts"
  on public.lineup
  for delete
  to authenticated
  using (true);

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

drop trigger if exists rsvps_audience_bump_revision on public.rsvps;
create trigger rsvps_audience_bump_revision
  after insert on public.rsvps
  for each row
  when (new.registration_type = 'audience')
  execute function public.bump_lineup_revision();

drop trigger if exists program_items_bump_revision on public.program_items;
create trigger program_items_bump_revision
  after insert or update or delete on public.program_items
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

create or replace function public.can_upload_rsvp_photo(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.rsvps as rsvp
    where rsvp.registration_type in ('artist', 'band')
      and rsvp.photo_path is null
      and rsvp.created_at >= now() - interval '30 minutes'
      and split_part(p_object_name, '/', 1) = 'rsvp-submissions'
      and split_part(p_object_name, '/', 2) = rsvp.id::text
      and array_length(string_to_array(p_object_name, '/'), 1) = 3
      and split_part(p_object_name, '/', 3) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
      and not exists (
        select 1
        from storage.objects as existing_object
        where existing_object.bucket_id = 'lineup-photos'
          and split_part(existing_object.name, '/', 1) = 'rsvp-submissions'
          and split_part(existing_object.name, '/', 2) = rsvp.id::text
      )
  );
$$;

create or replace function public.can_delete_pending_rsvp_photo(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.rsvps as rsvp
    where rsvp.registration_type in ('artist', 'band')
      and rsvp.photo_path is null
      and rsvp.created_at >= now() - interval '30 minutes'
      and split_part(p_object_name, '/', 1) = 'rsvp-submissions'
      and split_part(p_object_name, '/', 2) = rsvp.id::text
      and array_length(string_to_array(p_object_name, '/'), 1) = 3
      and split_part(p_object_name, '/', 3) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
  );
$$;

revoke all on function public.can_upload_rsvp_photo(text) from public;
revoke all on function public.can_delete_pending_rsvp_photo(text) from public;
grant execute on function public.can_upload_rsvp_photo(text) to anon, authenticated;
grant execute on function public.can_delete_pending_rsvp_photo(text) to anon, authenticated;

drop policy if exists "Performers can upload one RSVP photo" on storage.objects;
create policy "Performers can upload one RSVP photo"
  on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'lineup-photos'
    and public.can_upload_rsvp_photo(name)
  );

drop policy if exists "Performers can clean up an unlinked RSVP photo" on storage.objects;
create policy "Performers can clean up an unlinked RSVP photo"
  on storage.objects
  for delete
  to anon, authenticated
  using (
    bucket_id = 'lineup-photos'
    and public.can_delete_pending_rsvp_photo(name)
  );

create or replace function public.attach_rsvp_photo(
  p_rsvp_id uuid,
  p_object_name text,
  p_photo_position_x integer,
  p_photo_position_y integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.rsvps as rsvp
  set photo_path = p_object_name,
      photo_position_x = p_photo_position_x,
      photo_position_y = p_photo_position_y
  where rsvp.id = p_rsvp_id
    and rsvp.registration_type in ('artist', 'band')
    and rsvp.photo_path is null
    and p_photo_position_x between 0 and 100
    and p_photo_position_y between 0 and 100
    and rsvp.created_at >= now() - interval '30 minutes'
    and split_part(p_object_name, '/', 2) = p_rsvp_id::text
    and public.can_delete_pending_rsvp_photo(p_object_name)
    and exists (
      select 1
      from storage.objects as uploaded_object
      where uploaded_object.bucket_id = 'lineup-photos'
        and uploaded_object.name = p_object_name
    );

  if not found then
    raise exception 'Photo upload could not be linked to this RSVP';
  end if;
end;
$$;

drop function if exists public.attach_rsvp_photo(uuid, text);
revoke all on function public.attach_rsvp_photo(uuid, text, integer, integer) from public;
grant execute on function public.attach_rsvp_photo(uuid, text, integer, integer) to anon, authenticated;

create or replace function public.sync_rsvp_photo_to_lineup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.lineup
  set photo_path = new.photo_path,
      photo_position_x = new.photo_position_x,
      photo_position_y = new.photo_position_y
  where rsvp_id = new.id;
  return new;
end;
$$;

revoke all on function public.sync_rsvp_photo_to_lineup() from public, anon, authenticated;

drop trigger if exists rsvps_sync_photo_to_lineup on public.rsvps;
create trigger rsvps_sync_photo_to_lineup
  after update of photo_path on public.rsvps
  for each row
  when (new.photo_path is distinct from old.photo_path)
  execute function public.sync_rsvp_photo_to_lineup();

create or replace function public.add_rsvp_to_lineup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.registration_type in ('artist', 'band') then
    insert into public.lineup (rsvp_id, entry_type, display_name, instrument, members, created_at)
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
    );
  end if;
  return new;
end;
$$;

revoke all on function public.add_rsvp_to_lineup() from public, anon, authenticated;

drop trigger if exists rsvps_add_to_lineup on public.rsvps;
create trigger rsvps_add_to_lineup
  after insert on public.rsvps
  for each row execute function public.add_rsvp_to_lineup();

insert into public.lineup (id, rsvp_id, entry_type, display_name, instrument, members, created_at)
select
  id,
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
  and not exists (
    select 1 from public.lineup
    where lineup.rsvp_id = rsvps.id
  );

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
