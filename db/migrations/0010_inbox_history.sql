-- Preserve the prior explanation, including the travel and cost comparison,
-- when a task advances or a traveler restores a previous plan.
alter table inbox_history add column detail text;
