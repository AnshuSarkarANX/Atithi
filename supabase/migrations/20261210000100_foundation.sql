create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions, pg_catalog;

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(trim(code)) > 0),
  name text not null check (length(trim(name)) > 0),
  capacity smallint not null check (capacity > 0),
  nightly_rate_paise integer not null check (nightly_rate_paise >= 0),
  active boolean not null default true
);

create table public.meal_options (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(trim(code)) > 0),
  name text not null check (length(trim(name)) > 0),
  price_per_serving_paise integer not null check (price_per_serving_paise >= 0),
  active boolean not null default true
);

create type public.booking_status as enum ('awaiting_approval', 'confirmed', 'cancelled');

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete restrict,
  guest_user_id uuid references auth.users(id) on delete restrict,
  is_fixture boolean not null default false,
  guest_name text not null check (length(trim(guest_name)) > 0),
  guest_email text not null,
  guest_count smallint not null check (guest_count > 0),
  check_in date not null,
  check_out date not null,
  nightly_rate_paise integer not null check (nightly_rate_paise >= 0),
  status public.booking_status not null,
  constraint booking_has_guest check (is_fixture or guest_user_id is not null),
  constraint stay_has_nights check (check_in < check_out),
  constraint room_stays_do_not_overlap exclude using gist (
    room_id with =, daterange(check_in, check_out, '[)') with &&
  ) where (status in ('awaiting_approval', 'confirmed'))
);

create index bookings_guest_user_idx on public.bookings(guest_user_id);
create index bookings_room_idx on public.bookings(room_id);

alter table public.rooms enable row level security;
alter table public.meal_options enable row level security;
alter table public.bookings enable row level security;

-- All future client access to business data goes through Edge Functions.
revoke all on public.rooms, public.meal_options, public.bookings
  from public, anon, authenticated, service_role;
grant select on public.rooms, public.meal_options to service_role;
