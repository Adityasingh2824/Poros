-- Only a verified sign-in (or the local seed) can set the notification address.
create table alert_preferences (
  account_id uuid primary key references accounts on delete cascade,
  verified_email text,
  email boolean not null default true,
  whatsapp boolean not null default false,
  zone text not null default 'UTC',
  updated_at timestamptz not null default now()
);
insert into alert_preferences(account_id)
  select id from accounts where deleted_at is null and staff_role is null;

-- One reference to an authoritative source revision. No provider payloads.
create table watch_events (
  id bigserial primary key,
  trip_id uuid not null references trips on delete cascade,
  source text not null check (source in ('visa','supplier','itinerary','weather')),
  subject uuid not null,
  version integer not null,
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  outcome text not null default 'pending' check (outcome in ('pending','applied','stale','unchanged','rejected')),
  -- Synthetic weather evidence is scoped to one place, date and morning window.
  forecast_key text,
  day integer,
  requested_by uuid references accounts on delete set null,
  change_id text
);
create index watch_latest on watch_events(trip_id,source,subject,id desc);
create index watch_subject on watch_events(source,subject,id desc);
create unique index forecast_once on watch_events(trip_id,forecast_key)
  where forecast_key is not null and outcome <> 'stale';

-- One private, versioned projection per traveler and issue. The detailed
-- application and each exact approval remain in their original tables.
create table inbox_tasks (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  trip_id uuid not null,
  issue text not null,
  event_id bigint not null references watch_events on delete cascade,
  case_id uuid references cases on delete cascade,
  version integer not null default 1,
  stage text not null,
  title text not null,
  detail text not null,
  responsible text not null,
  action text not null,
  path text not null,
  due_at timestamptz,
  acknowledged_at timestamptz,
  approved_at timestamptz,
  resolved_at timestamptz,
  updated_at timestamptz not null default now(),
  unique(account_id,trip_id,issue),
  foreign key(trip_id,account_id) references memberships on delete cascade
);
create index inbox_deadlines on inbox_tasks(due_at) where resolved_at is null;
create table inbox_history (
  id bigserial primary key,
  task_id uuid not null references inbox_tasks on delete cascade,
  version integer not null,
  title text not null,
  at timestamptz not null default now()
);
create index task_history on inbox_history(task_id,id);

-- These are test transport receipts, never an external send queue. WhatsApp
-- routes to the task owner's synthetic endpoint only, with no real numbers.
create table alert_deliveries (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references inbox_tasks on delete cascade,
  version integer not null,
  channel text not null check (channel in ('email','whatsapp')),
  purpose text not null check (purpose in ('record','reminder')),
  template text not null,
  urgent boolean not null,
  status text not null check (status in ('delivered','bounced','failed')),
  body text not null,
  created_at timestamptz not null default now(),
  unique(task_id,version,channel,purpose)
);
-- If a worker was offline until the reminder window, send one urgent notice.
create unique index one_urgent_alert on alert_deliveries(task_id,version,channel) where urgent;
alter table alert_preferences enable row level security;
alter table watch_events enable row level security;
alter table inbox_tasks enable row level security;
alter table inbox_history enable row level security;
alter table alert_deliveries enable row level security;
-- No grants to poros_app. Access only via checked server projections.
