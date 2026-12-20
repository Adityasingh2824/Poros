-- Legacy flight grants have no evidence of consent to transit stops.
-- Preserve stays, nonstop grants and all already-used permissions.
alter table booking_permissions add column via jsonb not null default '[]';
update booking_permissions p set revoked_at=now()
where service='flight' and revoked_at is null and used_by is null
  and exists (select 1 from trip_legs l where l.trip_id=p.trip_id and l.kind='stop');
