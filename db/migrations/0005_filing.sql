-- Filing, appointments and official outcomes. Each row is saved before anything
-- is sent. The id of an operation is its unique request reference.
create table filings (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases on delete cascade,
  pass_id uuid not null references trip_passes on delete cascade,
  route_id text not null,
  mode text not null check (mode in ('direct','partner','personal')),
  recipient text not null,
  revision integer not null,
  terms jsonb not null,
  package jsonb not null,
  package_hash char(64) not null,
  token char(64) not null,
  approved_by uuid not null references accounts,
  approved_at timestamptz not null default now(),
  state text not null check (state in ('awaiting_personal','queued','unconfirmed','with_partner','filed',
    'info_requested','decided','not_sent','cancelled')),
  reason text,
  sent_at timestamptz,
  reference text,
  filed_at timestamptz,
  decision jsonb,
  rehearsal text not null default 'normal' check (rehearsal in ('normal','response_lost','never_arrived')),
  -- Nothing counts as filed, requested or decided without a recorded receipt.
  check (state not in ('filed','info_requested','decided') or (filed_at is not null and reference is not null)),
  check (state <> 'decided' or decision is not null)
);
-- One attempt at a time. Only a confirmed non-submission or a cancelled,
-- never-sent approval frees the case for another.
create unique index one_filing_attempt on filings(case_id) where state not in ('not_sent','cancelled');

-- Steps only the traveler can complete, bound to one approved version.
create table filing_steps (
  filing_id uuid not null references filings on delete cascade,
  step text not null,
  label text not null,
  completed_by uuid references accounts,
  completed_at timestamptz,
  primary key (filing_id, step),
  check ((completed_by is null) = (completed_at is null))
);
create table filing_followups (
  id uuid primary key default gen_random_uuid(),
  filing_id uuid not null references filings on delete cascade,
  origin text not null check (origin in ('authority','traveler')),
  provider_ref text,
  topic text not null check (topic in ('identity','invitation')),
  detail text not null,
  due_at timestamptz,
  state text not null default 'open' check (state in ('open','unconfirmed','confirmed')),
  evidence_id uuid references evidence on delete set null,
  operation uuid unique,
  response jsonb,
  approved_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (filing_id, provider_ref)
);
create unique index one_open_followup on filing_followups(filing_id, topic) where state <> 'confirmed';
create table filing_appointments (
  id uuid primary key default gen_random_uuid(),
  filing_id uuid not null references filings on delete cascade,
  slot jsonb not null,
  digest char(64) not null,
  state text not null default 'unconfirmed' check (state in ('unconfirmed','confirmed','lost','not_sent',
    'withdrawn','replaced')),
  replaces uuid references filing_appointments,
  approved_by uuid not null references accounts,
  approved_at timestamptz not null default now(),
  reference text,
  confirmed_at timestamptz,
  check (state <> 'confirmed' or reference is not null)
);
create unique index one_booking_attempt on filing_appointments(filing_id) where state = 'unconfirmed';
create unique index one_confirmed_slot on filing_appointments(filing_id) where state = 'confirmed';

-- Every verified provider message, including ones that changed nothing.
create table filing_messages (
  id bigserial primary key,
  filing_id uuid not null references filings on delete cascade,
  provider text not null,
  event_id text not null,
  kind text not null,
  effect text not null check (effect in ('applied','noted','duplicate','not_proof','conflict')),
  payload jsonb not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- What was approved, filed and decided cannot be edited later.
create function filing_frozen() returns trigger language plpgsql as $$
begin
  if (new.case_id, new.pass_id, new.route_id, new.mode, new.recipient, new.revision, new.terms, new.package,
      new.package_hash, new.token, new.approved_by, new.approved_at)
    is distinct from (old.case_id, old.pass_id, old.route_id, old.mode, old.recipient, old.revision, old.terms,
      old.package, old.package_hash, old.token, old.approved_by, old.approved_at)
    or (old.filed_at is not null and (new.filed_at, new.reference) is distinct from (old.filed_at, old.reference))
    or (old.filed_at is not null and new.state not in ('filed','info_requested','decided'))
    or (old.decision is not null and new.decision is distinct from old.decision)
  then raise exception 'The filing record is frozen';
  end if;
  return new;
end $$;
create trigger frozen before update on filings for each row execute function filing_frozen();
create function filing_append_only() returns trigger language plpgsql as $$
begin raise exception 'Provider messages are append only'; end $$;
create trigger append_only before update on filing_messages for each row execute function filing_append_only();

-- Test provider's own books, separate from the records above.
create table sandbox_filing_ops (
  operation_id uuid primary key,
  filing_id uuid not null references filings on delete cascade,
  digest text,
  accepted boolean not null,
  next_booking text check (next_booking in ('taken','response_lost')),
  slots_off boolean not null default false,
  desk_reference text
);
create table sandbox_filing_messages (
  id bigserial primary key,
  filing_id uuid not null references filings on delete cascade,
  event_id text not null unique,
  payload text not null,
  signature text not null
);
create table sandbox_slots_taken (
  filing_id uuid not null references filings on delete cascade,
  slot_id text not null,
  primary key (filing_id, slot_id)
);

-- Checked server projections only. No grants or policies for poros_app.
alter table filings enable row level security;
alter table filing_steps enable row level security;
alter table filing_followups enable row level security;
alter table filing_appointments enable row level security;
alter table filing_messages enable row level security;
alter table sandbox_filing_ops enable row level security;
alter table sandbox_filing_messages enable row level security;
alter table sandbox_slots_taken enable row level security;
