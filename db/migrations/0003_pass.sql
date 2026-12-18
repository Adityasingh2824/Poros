-- Synthetic checkout only. A changing preview never overwrites accepted terms.
alter table traveler_details add column existing_permission text check (existing_permission in ('yes','no','unsure'));
alter table traveler_details add column transit text[] not null default '{}';

create table pass_consents (
  trip_id uuid not null,
  account_id uuid not null,
  fingerprint text not null,
  agreed_at timestamptz not null default now(),
  primary key (trip_id,account_id),
  foreign key (trip_id,account_id) references memberships on delete cascade
);

create table pass_orders (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips on delete cascade,
  payer_id uuid not null references accounts,
  provider text not null check (provider in ('local','stripe')),
  fingerprint text not null,
  total_minor integer not null check (total_minor > 0),
  discount_minor integer not null check (discount_minor >= 0),
  currency text not null check (currency = 'USD'),
  status text not null default 'pending' check (status in ('pending','paid','expired')),
  accepted_at timestamptz not null default now(),
  session_id text unique,
  payment_id text unique,
  paid_at timestamptz,
  unique (id,trip_id),
  check (status <> 'paid' or (paid_at is not null and payment_id is not null))
);
create unique index one_order_in_progress on pass_orders(trip_id) where status = 'pending';

-- Each row is a frozen allocation. Only confirmed payments issue a review.
create table trip_passes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  trip_id uuid not null,
  account_id uuid not null references accounts,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency = 'USD'),
  agreement jsonb not null,
  facts_hash text not null,
  state text not null default 'pending' check (state in ('pending','active','paused','refunding','refunded','expired')),
  attempt text not null default 'none' check (attempt in ('none','unknown','not_sent','filed','refused')),
  lost_channels text[] not null default '{}',
  replacement jsonb,
  consent_at timestamptz,
  foreign key (order_id,trip_id) references pass_orders (id,trip_id) on delete cascade,
  unique (order_id,account_id),
  unique (id,trip_id,account_id)
);
create unique index one_pass_per_person on trip_passes (trip_id,account_id) where state <> 'expired';

create table included_reviews (
  trip_id uuid not null,
  account_id uuid not null,
  pass_id uuid not null unique,
  issued_at timestamptz not null default now(),
  ended_at timestamptz,
  primary key (trip_id,account_id),
  foreign key (pass_id,trip_id,account_id) references trip_passes (id,trip_id,account_id) on delete cascade
);

create table pass_refunds (
  id uuid primary key default gen_random_uuid(),
  pass_id uuid not null unique references trip_passes on delete cascade,
  payer_id uuid not null references accounts,
  payment_id text not null references pass_orders(payment_id),
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency = 'USD'),
  requested_at timestamptz not null default now(),
  provider_ref text unique,
  confirmed_at timestamptz
);
-- A supplier refund cannot credit or end a Poros pass.
create table separate_charges (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips on delete cascade,
  account_id uuid not null references accounts,
  kind text not null check (kind in ('flight','lodging','official','third_party')),
  payee text not null,
  terms text not null,
  amount_minor integer not null check (amount_minor > 0),
  currency char(3) not null,
  refunded_minor integer not null default 0 check (refunded_minor between 0 and amount_minor),
  refund_ref text unique
);
create table payment_events (
  provider text not null,
  event_id text not null,
  order_id uuid not null references pass_orders on delete cascade,
  kind text not null,
  received_at timestamptz not null default now(),
  primary key (provider,event_id)
);
-- Local provider ledger is separate from pass status. A return URL has no authority.
create table sandbox_receipts (
  operation_id uuid primary key,
  order_id uuid not null references pass_orders on delete cascade,
  payload text not null,
  signature text not null
);

-- Group totals and redacted service summaries are projected only by the server.
-- No client role may write commerce records, even for its own account.
alter table pass_consents enable row level security;
alter table pass_orders enable row level security;
alter table trip_passes enable row level security;
alter table included_reviews enable row level security;
alter table pass_refunds enable row level security;
alter table separate_charges enable row level security;
alter table payment_events enable row level security;
alter table sandbox_receipts enable row level security;
grant select (id,trip_id) on pass_orders to poros_app;
create policy payer on pass_orders for select using (payer_id = poros_me() and poros_member(trip_id));
grant select on pass_consents, trip_passes, included_reviews, separate_charges to poros_app;
create policy personal on pass_consents for select using (account_id = poros_me() and poros_member(trip_id));
create policy personal on trip_passes for select using (account_id = poros_me() and poros_member(trip_id));
create policy personal on included_reviews for select using (account_id = poros_me() and poros_member(trip_id));
create policy personal on separate_charges for select using (account_id = poros_me() and poros_member(trip_id));

-- Phase 2 trip events are group-readable by default. Restrict private route decisions.
alter table events add column private_to uuid references accounts;
create policy private_event on events as restrictive for select using (private_to is null or private_to = poros_me());
