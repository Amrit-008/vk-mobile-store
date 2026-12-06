-- Run once in Supabase > SQL Editor.
create table if not exists store_data (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists login_attempts (
  ip text not null,
  at timestamptz not null default now()
);
-- Row Level Security with no policies: only the server key can read or write.
alter table store_data enable row level security;
alter table login_attempts enable row level security;
-- Public bucket for product photos
insert into storage.buckets (id, name, public) values ('photos', 'photos', true) on conflict (id) do nothing;

-- Newer Supabase projects do not give the server key access to new tables automatically.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.store_data, public.login_attempts to service_role;

-- Customer sign-in (email one-time codes)
create table if not exists users (
  email text primary key,
  name text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists otp_codes (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null
);
alter table users enable row level security;
alter table otp_codes enable row level security;
grant select, insert, update, delete on table public.users, public.otp_codes to service_role;

-- Orders and synced wishlist (safe to re-run)
alter table users add column if not exists wishlist jsonb not null default '[]';
create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  no bigint generated always as identity (start with 1001),
  user_email text not null,
  items jsonb not null,
  total integer not null,
  status text not null default 'placed' check (status in ('placed','confirmed','shipped','delivered','cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists orders_user_idx on orders (user_email, created_at desc);
alter table orders enable row level security;
grant select, insert, update, delete on table public.orders to service_role;
