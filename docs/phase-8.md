# Phase 8 · Private trip updates

Use fictional data on loopback. [Desktop](previews/inbox/inbox-1440.png) and [phone](previews/inbox/inbox-390.png) show the same synthetic trip from Vancouver to Auckland via Doha.

## Reproduce the checks

Use Node 24 with the project dependencies and Chrome installed. Run `npm.cmd run db:setup` once for local development credentials. The focused tests need no running services.

```powershell
node --test tests/assistance.test.mjs tests/bookings.test.mjs tests/filing.test.mjs
```

For the browser checks, use a disposable database and a fresh storage directory. Some of the existing suites clear the configured database and object directory. Set these variables in each PowerShell window, using the same local ports in all of them.

```powershell
$env:POROS_TEMP_DB_PORT = "25439"
$env:DATABASE_URL = "postgres://postgres@127.0.0.1:25439/postgres?sslmode=disable"
$env:POROS_APP_URL = "http://127.0.0.1:3198"
$env:POROS_URL = $env:POROS_APP_URL
$env:POROS_TEST_MODE = "1"
$env:POROS_STORAGE_DIR = "tmp/phase8-test-objects-3198"
$env:POROS_CHECKOUT = "local"
$env:POROS_FILING = "local"
$env:POROS_BOOKINGS = "local"
```

1. Start `node scripts/db.mjs serve --temporary` in the first window. This database disappears when stopped. The [regular local setup](accounts.md) persists across database restarts.
2. In the second, run `node scripts/db.mjs migrate` and then `npm.cmd run worker`. Keep the worker running even when the site is closed.
3. In the third, run `npm.cmd run build`, set `$env:POROS_ALLOW_TEST_OUTBOX = "1"` **only for this loopback server**, then run `node --env-file=.env.development.local node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3198`. The outbox exposes local test sign-in links.
4. In the fourth, run `npm.cmd run test:inbox`. It creates two synthetic accounts, saves preferences, requests rain, closes the traveler's tab, waits for the worker and checks access, acknowledgment and undo. Captures appear in `tmp/phase8/`. Run the account, pass, review, filing, day and booking suites sequentially on this disposable instance.

## What to look for

| Scenario | Expected evidence |
| --- | --- |
| Replay the same morning rain and recover an expired job lease | One matched forecast, one task and one plan revision. The walk moves from 09:00 to 15:00. The museum ticket stays at 11:00. Both estimates show 15 minutes of travel and US$15 per person. |
| Choose **Undo changes** | The walk returns to 09:00. Unrelated edits survive. A later edit that would be displaced blocks undo. The same forecast cannot move the walk again. |
| Replace requested evidence just before a reminder | The existing task waits for private checks, then shows **Waiting for your approval**. No further upload reminder goes out. **Keep private** stops approval prompts. Only an exact approval in the owner's case can share a replacement. A reviewer opening it and resolving it are separate events. |
| Open another adult's alert | Sign-in is required. A different account cannot read or acknowledge the task. Delivery and acknowledgment grant no permissions. Only the owner receives the generic test email for that review. |
| Bounce an urgent email, lose a reviewer or miss a deadline | The coordinator sees a flag at `/staff`. No evidence or message body appears in that queue. |
| Change the local zone, withdraw WhatsApp or lose membership | The next send rechecks the zone, preferences, current task and membership. No phone alert goes to an opted-out or removed traveler. |

## Integration boundary

- **Integrated locally.** Migration 0009 adds worker events, preferences, tasks, history and receipts. Migration 0010 preserves earlier explanations. The worker uses saved memberships, approved application versions, existing review and filing records, shared day plans and verified supplier state. It checks outstanding reviews on startup and every five minutes. Jobs carry IDs and versions. Provider records stay in their original stores. No new visa capability or authority to commit is inferred.
- **Simulated.** The day plan's **Simulate rain** button generates a server-side bulletin for a saved upcoming day with a known zone. The worker can move one eligible outdoor stop into a free afternoon slot. Estimates use the shared plan and sample data. Email uses the local outbox and requires a matching verified address. WhatsApp uses only a synthetic receipt for the consenting account and a fixed test template. Bounces are injected by the test suite. Filing and travel suppliers are the existing test providers.
- **Open decisions.** Confirm the 24-hour urgency window, the 08:00–20:00 local WhatsApp window and its last-two-hours exception. Agree on operations coverage, retention for task history and consent records, weather coverage and freshness. Live operation needs a managed database, an always-on worker, private storage, authorized data sources, a verified email sender with authenticated delivery events, verified phone ownership and approved WhatsApp templates. Keep the test outbox and simulated providers off public deployments.
