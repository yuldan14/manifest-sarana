-- Custom SID/password authentication; no Supabase Auth.
create extension if not exists pgcrypto;
do $$ begin
 create type public.app_role as enum ('admin','karyawan','driver');
exception when duplicate_object then null; end $$;

create table if not exists public.app_users (
 id uuid primary key default gen_random_uuid(),
 full_name text not null check (char_length(trim(full_name)) between 2 and 100),
 sid text not null unique check (sid ~ '^[A-Z0-9-]{3,32}$'),
 password_hash text not null,
 role public.app_role not null default 'karyawan',
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists public.buses (
 id uuid primary key default gen_random_uuid(), code text not null unique,
 name text not null, capacity integer not null default 40 check (capacity > 0),
 active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.poolings (
 id uuid primary key default gen_random_uuid(), name text not null unique,
 location text, active boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists public.shifts (
 id uuid primary key default gen_random_uuid(), name text not null unique,
 start_time time not null, end_time time not null,
 active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.checkins (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.app_users(id) on delete restrict,
 bus_id uuid not null references public.buses(id) on delete restrict,
 pooling_id uuid not null references public.poolings(id) on delete restrict,
 shift_id uuid not null references public.shifts(id) on delete restrict,
 travel_date date not null default current_date,
 checked_in_at timestamptz not null default now(),
 constraint checkins_one_per_schedule unique(user_id,bus_id,pooling_id,shift_id,travel_date)
);
create index if not exists checkins_manifest_idx on public.checkins(travel_date,bus_id,pooling_id,shift_id);
create index if not exists checkins_user_idx on public.checkins(user_id,travel_date);
create table if not exists public.auth_rate_limits (
 bucket_key text primary key, window_start timestamptz not null default now(),
 attempts integer not null default 0
);
alter table public.app_users enable row level security;
alter table public.buses enable row level security;
alter table public.poolings enable row level security;
alter table public.shifts enable row level security;
alter table public.checkins enable row level security;
alter table public.auth_rate_limits enable row level security;
revoke all on public.app_users, public.buses, public.poolings, public.shifts, public.checkins, public.auth_rate_limits from anon, authenticated;

create or replace function public.consume_auth_attempt(p_key text,p_limit integer,p_window_seconds integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_attempts integer;
begin
 if p_key is null or length(p_key)<16 or p_limit<1 or p_window_seconds<1 then return false; end if;
 insert into public.auth_rate_limits(bucket_key,window_start,attempts) values(p_key,now(),1)
 on conflict(bucket_key) do update set
 attempts=case when public.auth_rate_limits.window_start <= now()-make_interval(secs=>p_window_seconds) then 1 else public.auth_rate_limits.attempts+1 end,
 window_start=case when public.auth_rate_limits.window_start <= now()-make_interval(secs=>p_window_seconds) then now() else public.auth_rate_limits.window_start end
 returning attempts into v_attempts;
 return v_attempts<=p_limit;
end $$;
revoke all on function public.consume_auth_attempt(text,integer,integer) from public,anon,authenticated;
grant execute on function public.consume_auth_attempt(text,integer,integer) to service_role;

insert into public.buses(code,name,capacity) values
('BM-730','Bus BM 730',27),('BM-986','Bus BM 986',27),('BM-531','Bus BM 531',27)
on conflict(code) do nothing;
insert into public.poolings(name,location) values
('Kedaung','Kedaung'),('Colombus','Colombus'),('H. Isa','H. Isa'),('Ar. Variasi','Ar. Variasi'),('Parkiran Suaran KM 19','Parkiran Suaran KM 19')
on conflict(name) do nothing;
insert into public.shifts(name,start_time,end_time) values
('Shift 1 Berangkat','05:00','09:00'),('Shift 2 Berangkat','16:00','18:00'),
('Shift 1 Pulang','17:00','19:00'),('Shift 2 Pulang','05:00','07:00')
on conflict(name) do nothing;

-- After registering the intended admin: update public.app_users set role='admin' where sid='YOUR_ADMIN_SID';
