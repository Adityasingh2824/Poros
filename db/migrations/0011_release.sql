-- Only the database operator can change these holds. Keep a transition log.
create table release_controls (
  service text not null check(service in ('queue','filing','booking','checkout','alerts')),
  provider text not null default '*',
  route text not null default '*',
  paused boolean not null,
  changed_at timestamptz not null default now(),
  primary key(service,provider,route)
);
create table release_transitions (
  id bigserial primary key,
  at timestamptz not null default now(),
  service text not null,
  provider text not null,
  route text not null,
  paused boolean not null
);
alter table release_controls enable row level security;
alter table release_transitions enable row level security;
-- No grants to poros_app. The lock serializes changes against dispatch decisions.
create function poros_hold(s text, p text, r text, hold boolean) returns void
language plpgsql as $$
begin
  if p !~ '^[A-Za-z0-9_*-]{1,64}$' or r !~ '^[A-Za-z0-9_*-]{1,64}$'
    or (s in ('queue','alerts') and p <> '*') or (s <> 'filing' and r <> '*') then
    raise exception 'Invalid release scope';
  end if;
  perform pg_advisory_xact_lock(90412);
  insert into release_controls values(s,p,r,hold,now())
    on conflict(service,provider,route) do update set paused=hold,changed_at=now();
  insert into release_transitions(service,provider,route,paused) values(s,p,r,hold);
end
$$;
revoke all on function poros_hold(text,text,text,boolean) from public;
