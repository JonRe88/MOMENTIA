create table public.designs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  template_id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.designs enable row level security;

create policy "Owners can read their designs"
  on public.designs for select to authenticated using (owner_id = auth.uid());
create policy "Owners can create their designs"
  on public.designs for insert to authenticated with check (owner_id = auth.uid());
create policy "Owners can update their designs"
  on public.designs for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "Owners can delete their designs"
  on public.designs for delete to authenticated using (owner_id = auth.uid());

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  design_id uuid not null references public.designs(id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  template_id text not null,
  payload jsonb not null,
  amount numeric(8, 2) not null check (amount = 199),
  currency text not null check (currency = 'MXN'),
  status text not null default 'pending',
  preference_id text unique,
  checkout_url text,
  provider_payment_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.payments enable row level security;

create policy "Owners can read their payments"
  on public.payments for select to authenticated using (owner_id = auth.uid());

create table public.momentia_invitations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique references public.payments(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  template_id text not null,
  payload jsonb not null,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.momentia_invitations enable row level security;

create policy "Published invitations are public"
  on public.momentia_invitations for select to anon, authenticated using (published = true);

grant select, insert, update, delete on public.designs to authenticated;
grant select on public.payments to authenticated;
grant select on public.momentia_invitations to anon, authenticated;

create index designs_owner_created_at_idx on public.designs (owner_id, created_at desc);
create index payments_owner_created_at_idx on public.payments (owner_id, created_at desc);
