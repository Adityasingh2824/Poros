# Accounts and private applications (Phase 2)

Signed-in trips and private visa applications, built on the Phase 1 case engine. Discovery, the planner and the free preview stay public and work without a database.

## Run it locally (synthetic data only)

```sh
npm install
npm run db:setup     # writes .env.development.local with fresh local secrets (values never printed)
npm run db:serve     # local PostgreSQL (PGlite) on 127.0.0.1:54329, data in .data/pglite
npm run db:seed      # in a second terminal: migrations + fictional people and trips
npm run worker       # third terminal: background jobs
npm run dev          # fourth terminal: http://127.0.0.1:3000
```

Sign in at `/sign-in`. In test mode, no email is sent. Sign-in and invitation links appear in the local outbox at `/dev/outbox`, which returns 404 in production unless `POROS_ALLOW_TEST_OUTBOX=1`.

| Fictional person | Email | Role |
| --- | --- | --- |
| Lea Ortiz | lea@example.test | Organizer of the Toronto → Doha → Nairobi trip |
| Inês Carvalho | ines@example.test | Traveler; clean sample application |
| Kabir Mehra | kabir@example.test | Traveler; surname conflict; a second Kenya trip with a renewed passport |
| Sam Rivera | sam.coordinator@example.test | Poros coordinator (authenticator code required) |
| Ada Fieldstone, Ben Okoro | ada.specialist@example.test, ben.specialist@example.test | External specialists (authenticator code required) |

The staff authenticator keys are test values in [lib/server/seed.ts](../lib/server/seed.ts). Load them into any TOTP app, or compute a code with `totp()` from [lib/server/crypto.ts](../lib/server/crypto.ts). Variable names are listed in [.env.example](../.env.example). `npm run db:reset` deletes all local data (stop `db:serve` first).

## How it works

- **Sign-in.** A one-time email link lasts 15 minutes; only its hash is stored. Opening the link shows a button, so link scanners can't use it up. A session is a random token in an httpOnly cookie. Its hash is checked against the database on every request. Traveler sessions last 30 days and staff sessions 12 hours. Staff must also enter an authenticator code (RFC 6238, no replay). Their keys are sealed with AES-256-GCM. "Sign out" ends this device's session. "Sign out everywhere" and account deletion end all of them.
- **Roles.** A membership makes someone a traveler and/or organizer on one trip. `staff_role` is either coordinator or specialist. Access is checked twice: in the data layer ([lib/server](../lib/server)), and in PostgreSQL row policies ([0002_policies.sql](../db/migrations/0002_policies.sql)) applied with a restricted role, `poros_app`, set per transaction.
  - Traveler details, case state and files are visible only to their traveler.
  - The organizer and other adults see display names and roles only.
  - A coordinator sees status and issue types, never files or answers.
  - A specialist sees only the file versions the traveler approved for their current assignment. Reassignment ends that access immediately.
- **Data.**
  - Tables: accounts, profiles, trips, ordered trip legs, memberships, per-trip traveler details (passport issuer, document type, nationality, residence and purpose kept separate), cases, case state, evidence versions, assignments, approvals, events, jobs, outbox, deletion requests.
  - A traveler can have several applications, including repeat trips to the same country.
  - Files are stored privately under random keys, with a sha256 check, and are downloaded only through `/api/evidence/[id]`. Any denial returns the same 404 as a missing file.
- **Import.**
  - The planner keeps its browser draft. Saving it to an account is voluntary and copies only places, dates, budget, pace and interests.
  - Defaults filled in by the earlier version (New Delhi, Japan) must be ticked before they are imported.
  - Never imported: names, passport, residence, purpose, host address, checklist progress, consent or approvals.
  - The old demo "first name" profile was removed.
- **Worker.**
  - [lib/server/jobs.ts](../lib/server/jobs.ts) claims jobs with `FOR UPDATE SKIP LOCKED` and a 60-second lease. Dedupe keys stop repeats, and a job is retried with backoff until it is marked dead.
  - Each job carries record IDs only, and the worker rechecks ownership before running it.
  - A stopped worker's job is picked up again when its lease ends, and the stopped worker can no longer complete it.
  - Logs ([lib/server/log.ts](../lib/server/log.ts)) accept only reference fields: no document text, emails, tokens or prompts.
- **Saved identity.**
  - Off by default. When the traveler opts in, finishing the final review of an application saves name, passport issuer, the last 4 digits and expiry.
  - A different passport replaces the earlier one for future trips. Past applications are never changed.
  - Turning the option off, or marking a saved passport as wrong, deletes it at once.
- **Deletion.**
  - Signs the traveler out everywhere. The worker then removes stored files, applications, memberships, profile and saved identity, and anonymizes the account and event history.
  - Shared trips stay with the other travelers.

## Decisions not yet verified

- **Production database.** Not chosen. Code targets standard PostgreSQL via `DATABASE_URL` (tested on PGlite 0.3.16, which emulates PostgreSQL 17). The bundled PGlite socket server mixes concurrent clients' messages. `scripts/db.mjs` gives the single session to one client at a time, which is fine locally but not for production.
- **Private object storage.** Only local disk is implemented ([lib/server/storage.ts](../lib/server/storage.ts)). Vercel functions have no durable disk, so production needs a private bucket with encryption at rest, plus its own access logs and backup policy.
- **Worker hosting.** Vercel has no long-running process. The worker needs a separate host or a scheduled runner.
- **Email delivery.** No provider is connected. Outside test mode, links are not delivered.
- **Retention.** All of these are placeholders awaiting a privacy and legal decision:
  - Saved identity kept until passport expiry or 2 years, whichever is sooner.
  - Expired sign-in links removed after 1 day.
  - Ended sessions removed after 30 days.
  - Events kept but anonymized on deletion.
  - Application files kept until account deletion.
  - Backups not covered.
- **Staff enrollment.** No authenticator enrollment or recovery flow exists yet. Staff keys are seeded.
