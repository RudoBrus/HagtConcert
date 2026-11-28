create table if not exists public.rsvps (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  attendance text not null check (attendance in ('yes', 'maybe', 'no')),
  playing text not null check (playing in ('yes', 'not-sure')),
  performance text,
  dinner text not null check (dinner in ('yes', 'no', 'unsure')),
  created_at timestamptz not null default now(),
  constraint rsvps_name_length check (char_length(btrim(name)) between 1 and 120),
  constraint rsvps_performance_length check (
    performance is null or char_length(btrim(performance)) between 1 and 240
  ),
  constraint rsvps_performance_matches_playing check (
    (playing = 'yes' and performance is not null and char_length(btrim(performance)) between 1 and 240)
    or (playing = 'not-sure' and performance is null)
  )
);

alter table public.rsvps enable row level security;

revoke all on table public.rsvps from anon, authenticated;
grant insert on table public.rsvps to anon, authenticated;

drop policy if exists "Anyone can submit an RSVP" on public.rsvps;
create policy "Anyone can submit an RSVP"
  on public.rsvps
  for insert
  to anon, authenticated
  with check (
    char_length(btrim(name)) between 1 and 120
    and attendance in ('yes', 'maybe', 'no')
    and dinner in ('yes', 'no', 'unsure')
    and (
      (playing = 'yes' and performance is not null and char_length(btrim(performance)) between 1 and 240)
      or (playing = 'not-sure' and performance is null)
    )
  );
