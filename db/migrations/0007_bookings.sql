-- Travel bookings with simulated suppliers. A booking permission covers one
-- purchase. It grants nothing on cases, evidence, filings or cancellations.
create table booking_orders (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips on delete cascade,
  service text not null check (service in ('flight','stay')),
  supplier text not null,
  created_by uuid not null references accounts,
  payer_id uuid not null references accounts,
  replaces uuid references booking_orders on delete set null,
  offer json not null,
  -- Fingerprint of the offer, shares, payer and attempt. Approvals quote it.
  token text not null,
  attempt integer not null default 1,
  total_minor bigint not null check (total_minor > 0),
  currency char(3) not null,
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  state text not null default 'draft' check (state in
    ('draft','held','redirected','unconfirmed','paid','ticketed','confirmed','sold_out','cancelled','refunded')),
  reason text,
  payer_token text,
  hold_reference text,
  hold_until timestamptz,
  reference text,
  confirmed_at timestamptz,
  refund_minor bigint not null default 0 check (refund_minor between 0 and total_minor),
  -- Set once, when the itinerary, stay and visa drafts are told.
  applied_at timestamptz,
  plan_note text,
  created_at timestamptz not null default now(),
  check (state not in ('paid','ticketed','confirmed','refunded') or (reference is not null and confirmed_at is not null)),
  check (state <> 'ticketed' or service = 'flight'),
  check (state <> 'confirmed' or service = 'stay')
);
create index booking_orders_trip on booking_orders (trip_id);

-- Immutable limits. A change is a withdrawal and a new permission.
create table booking_permissions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null,
  account_id uuid not null,
  organizer_id uuid not null,
  service text not null check (service in ('flight','stay')),
  from_id text,
  from_name text,
  to_id text not null,
  to_name text not null,
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  max_minor bigint not null check (max_minor > 0),
  currency char(3) not null,
  free_until date,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  used_by uuid references booking_orders on delete set null,
  check (account_id <> organizer_id),
  check ((service = 'flight') = (from_id is not null)),
  foreign key (trip_id, account_id) references memberships on delete cascade,
  foreign key (trip_id, organizer_id) references memberships on delete cascade
);
create index booking_permissions_trip on booking_permissions (trip_id);

create table booking_travelers (
  order_id uuid not null references booking_orders on delete cascade,
  account_id uuid not null references accounts,
  share_minor bigint not null check (share_minor >= 0),
  approved_token text,
  -- What allowed the purchase, recorded when the request was saved.
  authority text check (authority in ('self','permission')),
  permission_id uuid references booking_permissions on delete set null,
  primary key (order_id, account_id)
);

-- Saved before the supplier is called. At most one is open per booking.
create table booking_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references booking_orders on delete cascade,
  kind text not null check (kind in ('hold','book','redirect')),
  digest text not null,
  state text not null default 'open' check (state in ('open','accepted','refused','not_received','withdrawn')),
  created_at timestamptz not null default now()
);
create unique index one_open_booking_request on booking_requests (order_id) where state = 'open';

create table booking_messages (
  id bigserial primary key,
  order_id uuid not null references booking_orders on delete cascade,
  supplier text not null,
  event_id text not null,
  kind text not null,
  effect text not null,
  occurred_at timestamptz not null,
  unique (supplier, event_id)
);
alter table separate_charges add column booking_id uuid unique references booking_orders on delete cascade;

-- The simulated suppliers keep their own books, as a real one would.
create table sandbox_supplier_offers (
  trip_id uuid not null references trips on delete cascade,
  ref text not null,
  extra_minor integer not null default 0,
  shift_days integer not null default 0,
  sold_out boolean not null default false,
  primary key (trip_id, ref)
);
create table sandbox_supplier_ops (
  operation_id uuid primary key,
  order_id uuid not null,
  kind text not null,
  digest text not null,
  accepted boolean not null,
  code text unique,
  offer json,
  until timestamptz
);
create table sandbox_supplier_messages (
  id bigserial primary key,
  order_id uuid not null,
  event_id text not null unique,
  payload text not null,
  signature text not null
);

-- No grants. The data layer checks membership and involvement first.
alter table booking_orders enable row level security;
alter table booking_permissions enable row level security;
alter table booking_travelers enable row level security;
alter table booking_requests enable row level security;
alter table booking_messages enable row level security;
alter table sandbox_supplier_offers enable row level security;
alter table sandbox_supplier_ops enable row level security;
alter table sandbox_supplier_messages enable row level security;
