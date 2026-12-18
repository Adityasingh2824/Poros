-- Private sandbox applications use the existing case, object, consent and audit records.
create unique index one_sandbox_application on cases(trip_id, account_id, destination_code)
  where fixture='documents';
alter table evidence add column scan text check (scan in ('quarantine','clean','rejected','removed')),
  add column expires_at timestamptz;
create index evidence_retention on evidence(expires_at) where scan in ('clean','quarantine');
alter table assignments add column due_at timestamptz, add column shared_revision integer,
  add column issue_id uuid, add column issue_label text;
alter table included_reviews add column reserved_issue uuid, add column consumed_at timestamptz,
  add constraint consumed_issue check (consumed_at is null or reserved_issue is not null);

-- No raw Phase 4 access via generic Phase 2 queries. Only the checked server
-- projections can release a file after scan, consent and current scope checks.
create policy sandbox_files on evidence as restrictive for all using (scan is null) with check (scan is null);
create policy sandbox_cases on cases as restrictive for select
  using (fixture <> 'documents' or (account_id=poros_me() and poros_member(trip_id)));

-- Fictional, review-only qualifications. No public or poros_app grants.
create table review_scopes (
  email text primary key, jurisdictions text[] not null, categories text[] not null,
  available boolean not null default true, verified_on date not null, review_by date not null,
  verified_by text not null, check (review_by > verified_on)
);
alter table review_scopes enable row level security;
insert into review_scopes values
  ('ada.specialist@example.test','{KE,FR,RW,PT}','{visitor,evisa,personal}',true,'2026-12-18','2027-12-18','Sandbox operations'),
  ('ben.specialist@example.test','{KE,FR,RW}','{visitor,personal}',true,'2026-12-18','2027-12-18','Sandbox operations');
