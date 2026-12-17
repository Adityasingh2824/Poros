-- Row access policies. The application checks access in its data layer first;
-- these policies are a second line of defense. Requests run as poros_app with
-- the signed-in account in poros.account_id and the session level in poros.level.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'poros_app') then
    create role poros_app nologin;
  end if;
end $$;

create function poros_me() returns uuid language sql stable as $$
  select nullif(current_setting('poros.account_id', true), '')::uuid
$$;
-- Staff roles count only with a level-2 session.
create function poros_staff(role text) returns boolean language sql stable security definer
set search_path = public as $$
  select coalesce(current_setting('poros.level', true), '1') = '2'
    and exists (select 1 from accounts a where a.id = poros_me() and a.staff_role = role and a.deleted_at is null)
$$;
create function poros_member(t uuid) returns boolean language sql stable security definer
set search_path = public as $$
  select exists (
    select 1 from memberships m join trips p on p.id = m.trip_id
    where m.trip_id = t and m.account_id = poros_me() and m.removed_at is null and p.deleted_at is null)
$$;
create function poros_organizer(t uuid) returns boolean language sql stable security definer
set search_path = public as $$
  select exists (
    select 1 from memberships m where m.trip_id = t and m.account_id = poros_me()
    and m.organizer and m.removed_at is null)
$$;
create function poros_owns_case(c uuid) returns boolean language sql stable security definer
set search_path = public as $$
  select exists (select 1 from cases where id = c and account_id = poros_me())
$$;
create function poros_assigned(c uuid) returns boolean language sql stable security definer
set search_path = public as $$
  select poros_staff('specialist') and exists (
    select 1 from assignments where case_id = c and specialist_id = poros_me() and ended_at is null)
$$;
-- A specialist sees an evidence version only through an approval on their
-- current assignment.
create function poros_shared_with_me(e uuid) returns boolean language sql stable security definer
set search_path = public as $$
  select poros_staff('specialist') and exists (
    select 1 from approvals ap join assignments s on s.id = ap.assignment_id
    where ap.evidence_id = e and s.specialist_id = poros_me() and s.ended_at is null)
$$;
create function poros_shares_trip(other uuid) returns boolean language sql stable security definer
set search_path = public as $$
  select exists (
    select 1 from memberships a join memberships b on a.trip_id = b.trip_id
    where a.account_id = poros_me() and b.account_id = other
    and a.removed_at is null and b.removed_at is null)
$$;

-- Requests may add jobs but never read the queue.
create function poros_enqueue(k text, r jsonb, key text, delay_seconds integer) returns bigint
language sql volatile security definer set search_path = public as $$
  insert into jobs (kind, refs, dedupe_key, run_after)
  values (k, r, key, now() + make_interval(secs => delay_seconds))
  on conflict (dedupe_key) do nothing returning id
$$;
revoke all on function poros_enqueue(text, jsonb, text, integer) from public;
grant execute on function poros_enqueue(text, jsonb, text, integer) to poros_app;

grant usage on schema public to poros_app;
grant select, update on accounts to poros_app;
grant select, insert, update, delete on profiles, verified_identities, trips, trip_legs,
  memberships, invitations, traveler_details, cases, case_states, evidence, assignments,
  approvals to poros_app;
grant select, insert on events to poros_app;
grant insert on jobs, outbox to poros_app;
grant usage on all sequences in schema public to poros_app;

alter table accounts enable row level security;
alter table profiles enable row level security;
alter table verified_identities enable row level security;
alter table trips enable row level security;
alter table trip_legs enable row level security;
alter table memberships enable row level security;
alter table invitations enable row level security;
alter table traveler_details enable row level security;
alter table cases enable row level security;
alter table case_states enable row level security;
alter table evidence enable row level security;
alter table assignments enable row level security;
alter table approvals enable row level security;
alter table events enable row level security;
alter table jobs enable row level security;
alter table outbox enable row level security;

create policy self_or_tripmate on accounts for select
  using (id = poros_me() or poros_shares_trip(id) or poros_staff('coordinator')
    or (staff_role is not null and poros_staff('specialist')));
create policy self_update on accounts for update using (id = poros_me());

create policy own on profiles for all using (account_id = poros_me()) with check (account_id = poros_me());
create policy own on verified_identities for all using (account_id = poros_me()) with check (account_id = poros_me());

create policy members on trips for select using (poros_member(id) or created_by = poros_me());
create policy create_own on trips for insert with check (created_by = poros_me());
create policy organizer on trips for update using (poros_organizer(id));

create policy members on trip_legs for select using (poros_member(trip_id));
create policy organizer on trip_legs for all using (poros_organizer(trip_id))
  with check (poros_organizer(trip_id)
    or exists (select 1 from trips t where t.id = trip_id and t.created_by = poros_me()));

create policy members on memberships for select using (poros_member(trip_id));
create policy organizer on memberships for update using (poros_organizer(trip_id));
create policy founder on memberships for insert with check (
  poros_organizer(trip_id)
  or (account_id = poros_me() and exists (select 1 from trips t where t.id = trip_id and t.created_by = poros_me())));

create policy organizer on invitations for all using (poros_organizer(trip_id)) with check (poros_organizer(trip_id));

-- Only the traveler. Not the organizer, not other members, not staff.
create policy own on traveler_details for all using (account_id = poros_me()) with check (account_id = poros_me());

create policy traveler_or_staff on cases for select
  using (account_id = poros_me() or poros_staff('coordinator') or poros_assigned(id));
create policy traveler_insert on cases for insert with check (account_id = poros_me() and poros_member(trip_id));
create policy traveler_update on cases for update using (account_id = poros_me());

create policy traveler_only on case_states for all using (poros_owns_case(case_id)) with check (poros_owns_case(case_id));

create policy traveler_or_shared on evidence for select using (poros_owns_case(case_id) or poros_shared_with_me(id));
create policy traveler_insert on evidence for insert with check (poros_owns_case(case_id));

create policy visible on assignments for select
  using (poros_owns_case(case_id) or poros_staff('coordinator') or (specialist_id = poros_me() and poros_staff('specialist')));
create policy coordinator on assignments for insert with check (poros_staff('coordinator'));
create policy coordinator_end on assignments for update using (poros_staff('coordinator'));

create policy visible on approvals for select
  using (poros_owns_case(case_id) or poros_staff('coordinator')
    or exists (select 1 from assignments s where s.id = assignment_id and s.specialist_id = poros_me()));
create policy traveler_insert on approvals for insert with check (poros_owns_case(case_id) and approved_by = poros_me());

create policy visible on events for select
  using ((case_id is not null and (poros_owns_case(case_id) or poros_staff('coordinator')))
    or (case_id is null and trip_id is not null and poros_member(trip_id))
    or (case_id is null and trip_id is null and actor_id = poros_me()));
create policy write_own on events for insert with check (actor_id = poros_me());

create policy enqueue on jobs for insert with check (true);
create policy enqueue on outbox for insert with check (true);
