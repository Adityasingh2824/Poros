-- Poros core schema. Identity documents live in private object storage; rows
-- hold references, hashes and metadata only.

create table accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  display_name text not null default '' check (length(display_name) <= 60),
  staff_role text check (staff_role in ('coordinator', 'specialist')),
  -- Encrypted authenticator secret. Required for staff.
  totp_secret text,
  totp_last_step bigint,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (staff_role is null or totp_secret is not null)
);
create unique index accounts_email on accounts (lower(email)) where deleted_at is null;

-- One-time sign-in links. Only the hash of the token is stored.
create table login_links (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token_hash text not null unique,
  next_path text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

-- Server-side sessions. Level 1: email link. Level 2: email link and authenticator code.
create table sessions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts on delete cascade,
  token_hash text not null unique,
  level smallint not null default 1 check (level in (1, 2)),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index sessions_account on sessions (account_id);

-- Reuse is off until the traveler opts in. Preferences hold no identity data.
create table profiles (
  account_id uuid primary key references accounts on delete cascade,
  reuse_preferences boolean not null default false,
  reuse_identity boolean not null default false,
  preferences jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- Identity details confirmed in a resolved application. Saved only with opt-in.
-- The full passport number is never stored here.
create table verified_identities (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts on delete cascade,
  surname text not null,
  given_names text not null,
  passport_issuer char(2) not null,
  passport_last4 char(4) not null,
  passport_expiry date not null,
  source_case uuid,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null,
  superseded_at timestamptz,
  withdrawn_at timestamptz
);
create index verified_identities_account on verified_identities (account_id);

create table trips (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references accounts on delete set null,
  title text not null check (length(title) between 1 and 120),
  start_date date,
  end_date date,
  budget_minor integer not null check (budget_minor >= 0),
  currency char(3) not null default 'USD' check (currency = 'USD'),
  pace text not null check (pace in ('Easy', 'Balanced', 'Full')),
  themes text[] not null default '{}',
  imported boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (end_date is null or start_date is null or end_date >= start_date)
);

-- Ordered route: one origin, any stops, one destination. Each place keeps its
-- own country code. Nothing here describes a traveler.
create table trip_legs (
  trip_id uuid not null references trips on delete cascade,
  position integer not null check (position >= 0),
  kind text not null check (kind in ('origin', 'stop', 'destination')),
  place_id text not null,
  place_name text not null check (length(place_name) <= 120),
  country_code char(2) not null,
  place_kind text not null check (place_kind in ('country', 'city', 'airport', 'custom')),
  detail text,
  primary key (trip_id, position)
);

create table memberships (
  trip_id uuid not null references trips on delete cascade,
  account_id uuid not null references accounts on delete cascade,
  organizer boolean not null default false,
  traveler boolean not null default true,
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  -- Test mode only: which supplied synthetic case this traveler may open.
  sample_fixture text,
  primary key (trip_id, account_id)
);

create table invitations (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips on delete cascade,
  email text not null,
  organizer boolean not null default false,
  token_hash text not null unique,
  created_by uuid references accounts on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references accounts on delete set null,
  revoked_at timestamptz
);

-- Each traveler's own answers for this trip. Never part of a group view.
create table traveler_details (
  trip_id uuid not null,
  account_id uuid not null,
  passport_issuer char(2),
  document_type text,
  nationality text,
  residence char(2),
  purpose text check (purpose in ('Tourism', 'Visiting family or friends')),
  host_address text check (length(host_address) <= 180),
  updated_at timestamptz not null default now(),
  primary key (trip_id, account_id),
  foreign key (trip_id, account_id) references memberships on delete cascade
);

-- One case per traveler per application. A traveler may hold several.
create table cases (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips on delete cascade,
  account_id uuid not null references accounts on delete cascade,
  destination_code char(2) not null,
  form_edition text not null,
  fixture text not null,
  status text not null,
  next_action text not null,
  issue_summary text[] not null default '{}',
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cases_account on cases (account_id);

-- The full working state, readable only by the traveler.
create table case_states (
  case_id uuid primary key references cases on delete cascade,
  state jsonb not null
);

-- Each file version is a separate record. Content is in private object storage.
create table evidence (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases on delete cascade,
  doc_key text not null,
  version integer not null check (version >= 1),
  kind text not null check (kind in ('identity', 'invitation', 'planner')),
  title text not null,
  file_name text not null,
  object_key text not null unique,
  sha256 char(64) not null,
  size integer not null,
  created_at timestamptz not null default now(),
  unique (case_id, doc_key, version)
);

create table assignments (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases on delete cascade,
  specialist_id uuid not null references accounts on delete cascade,
  assigned_by uuid references accounts on delete set null,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text
);
create unique index assignments_one_active on assignments (case_id) where ended_at is null;

-- Consent for one exact evidence version and one assignment.
create table approvals (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases on delete cascade,
  evidence_id uuid not null references evidence on delete cascade,
  assignment_id uuid not null references assignments on delete cascade,
  purpose text not null,
  approved_by uuid references accounts on delete set null,
  approved_at timestamptz not null default now(),
  unique (evidence_id, assignment_id)
);

-- History of actions. References only: no document text or answers.
create table events (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_id uuid references accounts on delete set null,
  actor_role text not null,
  trip_id uuid references trips on delete cascade,
  case_id uuid references cases on delete cascade,
  action text not null,
  refs jsonb not null default '{}'
);
create index events_case on events (case_id);

-- Durable work queue. Jobs carry record references, never content.
create table jobs (
  id bigserial primary key,
  kind text not null,
  refs jsonb not null,
  dedupe_key text not null unique,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'dead')),
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  run_after timestamptz not null default now(),
  locked_by text,
  locked_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index jobs_ready on jobs (status, run_after);

-- Test-mode message delivery. Nothing here leaves the server.
create table outbox (
  id bigserial primary key,
  to_email text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table deletion_requests (
  account_id uuid primary key references accounts on delete cascade,
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);
