-- One shared day plan per trip, plus each traveler's own stay, needs, notes
-- and spending. The plan is json, not jsonb, because undo compares stops exactly.
create table itineraries (
  trip_id uuid primary key references trips on delete cascade,
  rev integer not null check (rev >= 1),
  plan json not null,
  updated_at timestamptz not null default now()
);
-- Private to one traveler. Never joined into a group view or download.
create table trip_preferences (
  trip_id uuid not null,
  account_id uuid not null,
  data json not null,
  updated_at timestamptz not null default now(),
  primary key (trip_id, account_id),
  foreign key (trip_id, account_id) references memberships on delete cascade
);
create table trip_journals (
  trip_id uuid not null,
  account_id uuid not null,
  day integer not null check (day between 0 and 30),
  note text not null default '' check (length(note) <= 1800),
  spent_minor bigint check (spent_minor >= 0),
  currency char(3) not null default 'USD',
  updated_at timestamptz not null default now(),
  primary key (trip_id, account_id, day),
  foreign key (trip_id, account_id) references memberships on delete cascade
);
-- No grants: the application role can't read these. The data layer checks
-- membership first, then reads with the owner's connection.
alter table itineraries enable row level security;
alter table trip_preferences enable row level security;
alter table trip_journals enable row level security;
