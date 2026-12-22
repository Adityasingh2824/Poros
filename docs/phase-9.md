# Phase 9 release rehearsal

22 December 2026 · Synthetic data · Branch `phase-9-release-rehearsal` · [Release criteria](poros-engineering-roadmap.md#release-tests)

**Decision — hold customer launch.** Keep worldwide discovery and the labeled fictional preview available. There are **zero verified live visa routes**. No paid service, document intake, model-assisted case processing, specialist handoff, filing, purchase or notification is authorized for customers. No approval is guaranteed. The review target is a Vercel preview only. The private rehearsal runs on loopback.

## Decisions and missing approvals

[Route and service evidence, CSV](phase-9/routes.csv) covers 28 scopes × 13 services. All 364 decisions are **HOLD**. Filter by scope and service. The 26 exercise journeys cover London–Paris, Toronto–Doha–Nairobi and the Nairobi–Kigali side trip, with separate departure, residence, passport, nationality, document, transit, permission, purpose and date columns. Two additional filing candidates lack complete journey facts. Candidate IDs link to the [internal inventory](../lib/filing.ts) for investigation only. Dates are examples. No default origin or substitute destination is inferred.

No current official route review was supplied. Missing sources, editions, reviewer, review date, accepted activities, filing authority, languages, appointment arrangements, individual fee recipients and refund terms are recorded explicitly. Owners are proposed roles. Named operators and next review dates must be assigned before enablement. A route outside the inventory is also disabled. [Generation](../scripts/release-routes.mjs) stops if the empty live coverage registry changes. The CSV grants no permissions. Every change of facts, edition, provider, terms or expiry requires fresh evidence and review for that specific action.

| Capability | Evidence and result | Decision and owner |
| --- | --- | --- |
| Discovery, route entry, estimated budget | [Global checks](../tests/global.test.mjs) and [browser checks](../tests/global-browser.mjs) passed. Unknown places stay unverified. | Continue discovery worldwide. Product owns estimates and place corrections. |
| Accounts, private inbox, files and access | [Accounts](../tests/accounts.test.mjs), [reviews](../tests/reviews.test.mjs) and [assistance](../tests/assistance.test.mjs) passed locally, including expiry, adult isolation, deletion and revocation. | Local only. Privacy and engineering must approve identity controls, residency, scanning, retention, erasure from restored data and processor terms. |
| Form reading and correction | Both evaluations failed the release gate below. | Hold. Forms and AI leads need qualified review, a new unseen evaluation and approved processing terms. |
| Guidance, review, filing, appointments, tracking | [Review](../tests/reviews.test.mjs) and [filing](../tests/filing.test.mjs) simulations passed. | Hold every route. Visa and partner operations need official evidence, credentials, personal steps, signed service levels, reassignment, receipts and costs through resolution. |
| Payment, pass and refund | [Pass tests](../tests/passes.test.mjs) passed, including one to five travelers, duplicates, delayed events and partial refunds. Simulated local and stubbed Stripe transport only. | Hold. Finance must verify merchant access, settlement, dispute and refund terms by market. |
| Flights, stays, itinerary and disruptions | [Bookings](../tests/bookings.test.mjs), [day plans](../tests/itinerary.test.mjs) and [worker](../tests/assistance.test.mjs) passed with simulated suppliers and rain. | Local only. Travel operations needs supplier agreements, cancellation support, availability and verified weather feeds. |
| Email and WhatsApp | Simulated outbox, bounce, urgent failure, opt-out, reminder race, time-zone change and reviewer deadline passed. No live transport. | Hold. Support needs a verified sender, consent records, approved templates, delivery monitoring and staffed escalation. |
| Media and device experience | Local browser checks passed within the matrix below. Rights and physical testing incomplete. | Hold commercial use. Editorial and accessibility leads must clear assets and sign off real devices and assistive technology. |
| Recovery and monitoring | Local pause, restore, rollback reads and reconciliation passed. | Engineering and support need independent backups, recovery objectives, a practitioner on call, escalation deadlines and a supervised staging drill. |

## Integrated journey — passed in simulation

[Recorded handoffs and counters](phase-9/journey.json) · [Assertions](../tests/release.test.mjs) · [Setup](../tests/review-fixture.mjs)

1. Two fictional adults resident in GB planned a family visit from London to Paris, 12–24 May 2027, no transit, with separate BR and IN passport facts. The free preview preceded one simulated USD 117.30 payment and two USD 58.65 passes.
2. Each adult opened a private case. The worker stopped claiming jobs and resumed against the saved queue. One case had a sourced conflict, two replacements and a specialist change. Old sharing tokens and the previous specialist lost access. The new specialist saw no files before fresh consent. The included review counted once.
3. Only the traveler approved the exact filing. Pausing the first route blocked signature with zero provider requests and preserved the other pass. With the second route held, the first proceeded through a personal step and partner acceptance. Repeated receipts and reconciliation left one simulated filing operation.
4. An expired organizer permission blocked booking. Direct approval followed. A supplier hold blocked dispatch. After a lost reply, lookup confirmed the original stay. A replacement and a repeated confirmation left two supplier operations and the original filing receipt intact.
5. Replaying rain twice produced one schedule revision and one private weather task per adult. The separate worker restart test retained the 11 a.m. museum ticket, a later edit and the rejected-change preference.
6. Simulated refusal left the filed pass active and did not generate a refund. The other adult lost an unfiled route and received one USD 58.65 simulated refund. Delivery jobs were held in this drill. No customer message, charge or filing occurred.

## Model evaluation — failed

[Versioned counts by script](phase-9/evaluations.json) · [Runner and failure criteria](../tests/release-model.mjs)

Seven new synthetic cases used seed 9122217 with English field labels and names in seven writing systems. The cases include a conflicting surname, unclear evidence, missing dates, renewal, embedded instructions and variant labels. This is a small sample, with no language certification. The recorded manifest identifies the model digest, options, prompt and schema hash, rules hash and sample edition TEST-2026.12.

| Run | Result | Cost and response time |
| --- | --- | --- |
| Actual local Ollama qwen3:4b | **Failed.** 84/84 correct after source checks. Eight raw entries rejected across Han (2), Arabic (1), Cyrillic (3) and Devanagari (2), including critical fields. Greek, Latin and Hangul passed these samples only. | Median 90,908 ms. Local compute cost per draft unknown. No billed API call. |
| Scripted reader | **Failed.** 81/84 correct, three missing fields and three unnecessary flags. | Zero provider spend. Fixture latency was not measured. |
| Injected failure tests | **Passed.** Guessed declaration, unsupported critical value, missed conflict, action request, privacy marker and absent result all stopped the gate. | Scripted checks only. |

Neither run recorded a guessed declaration or missed conflict in the scored results. Privacy markers and injected actions exercise the evaluator, with no claim of comprehensive leak detection. External models, actual scans, production-scale performance and human language review remain untested. Preserve failed evidence, correct the affected workflow and run fresh cases before reconsidering it.

## Browser and media evidence

[Measurements](phase-9/ui.json) · [Desktop](phase-9/route-1440.png) · [Tablet](phase-9/route-768.png) · [Phone](phase-9/route-390.png) · [Test implementation](../tests/release-browser.mjs)

| Browser and viewport | DOM loaded | Visa dialog opened | Result |
| --- | ---: | ---: | --- |
| Chrome 159, 1440 × 900 | 207 ms | 332 ms | Passed desktop browser |
| Edge 159, 768 × 1024 | 138 ms | 64 ms | Passed tablet viewport |
| Chrome 159, 390 × 844 | 912 ms | 266 ms | Passed touch emulation, 4× CPU slowdown, 150 ms latency, 200/90 kB per second down/up |

Single local samples. Each run denied geolocation, used reduced motion, checked Enter and Escape, focus inside the dialog, a long Arabic place name in the accessibility tree, zero horizontal overflow and zero page errors. Keyboard filing checks used Space and Enter. Chrome suites covered planning, account isolation, documents, reviews, payments, filing, days, suppliers and the inbox. Edge repeated global navigation, boat clearance, sound and fallback. Both browsers use Chromium.

[Boat sweeps](../tests/route.mjs) covered featured and journal views at 1440, 1280, 1024, 768, 390 and 360 px. No measured collision or overflow. [Main browser](../tests/browser.mjs), [sound](../tests/sound.mjs) and [fallback](../tests/audio-fallback.mjs) exercised touch pan, loading, consent, volume, muting, ducking, playback, ten local guides, seven ambient layers and unavailable Web Audio. The calendar flow uses a controlled clock.

**Rights finding corrected on this branch.** The UI already limited the desktop voice to test mode, but direct static links exposed the MP3s. Moved all ten into test fixtures behind a [local handler](../app/audio/%5Bfile%5D/route.ts). Preview checks require ten 404s and a playable ambient asset. The [synthesized soundscape](../scripts/soundscape.py), [artwork notes](../ARTWORK.md) and [story references](../lib/local.ts) document provenance. Final visual licenses, editorial review and redistribution rights for the voice remain unverified. Keep narration off outside tests. The production deployment has not received this fix.

**Untested** — physical phones and tablets, a representative mid-range handset, actual screen-reader speech and navigation, Safari, Firefox and a fully mirrored RTL interface. Axe and the browser accessibility tree provide partial evidence. No customer latency baseline or commercial media approval.

## Isolation, response and recovery

- [Configuration](../lib/server/config.ts) disables the private stack in Vercel environments, even with inherited test credentials. Rehearsal requires loopback, a separate database port and scoped temporary storage. The application disables external model access and Stripe during rehearsal. The preview environment listing contained no configured variables at inspection. [Built-app smoke check](../tests/preview-isolation.mjs) probes the public page, session, fixture adapter, outbox, webhook and audio with decoy settings. Hosted staging with a running database and worker, customer infrastructure and production backups were outside this test.
- [Operator controls](../scripts/operations.mjs) require the isolated rehearsal configuration and operator database access. [Migration 0011](../db/migrations/0011_release.sql) records hold transitions and denies the app role permission to change them. An admission hold stops new work at the checked boundary. In-flight actions can finish. The alerts hold covers worker notification jobs. Authentication links and invitations remain in the local test outbox. The queue hold stops claims, while schedulers may still enqueue work.
- [Status](../lib/server/release.ts) returns aggregate counts. The captured setup through activation took 489 ms. Two corrections, one pending refund before reconciliation, zero afterward. Restored counts matched the snapshot with 24 held or scheduled jobs, oldest due age 7 seconds at capture, three holds, no running jobs, errors, missed deadlines, urgent failures, open assignments or unresolved external actions. The queue was intentionally paused. A clean count alone cannot authorize reopening. No production cost, abandonment or response-time target has been established.
- [Operational logs](../lib/server/log.ts) allow restricted references, timings and counts. Queue jobs use references. Worker failures and model errors omit raw provider text. No real secrets, documents or customer payloads belong in test evidence. Separate service accounts, key rotation, immutable backup controls, deletion replay and access audits still need an approved environment.

### Recovery procedure for the disposable stack

1. Stop new requests to the affected service. Record the time, build, affected scope and internal operation references. Run `node scripts/operations.mjs status`. For the example incidents run only the applicable commands below. Omitting a provider or route widens the hold.

   ```powershell
   node scripts/operations.mjs pause filing harbor-partner GB-IN-visit
   node scripts/operations.mjs pause booking harborlight
   node scripts/operations.mjs pause checkout local
   node scripts/operations.mjs pause alerts
   node scripts/operations.mjs pause queue
   ```
2. Escalate unknown receipts to filing operations and the partner, uncertain reservations to travel operations, and unmatched charges or refunds to finance. Support owns failed urgent notices and missed deadlines. For unauthorized access or disclosure, stop affected access and alert privacy and engineering immediately. Preserve the history. Assign an individual and next check before any resumption. Use private support for affected travelers in an authorized incident. No external contact is part of this exercise.
3. For rollback, stop all ingress and schedulers. Wait for `running_jobs` to reach zero or account for each interrupted lease, then stop the worker. Keep the original store intact. Reproduce the restore below using the test harness. It snapshots PGlite with `dumpDataDir()`, copies the four clean objects, loads a separate database with `loadDataDir`, checks hashes, holds, counts and permissions, and rolls back a transactional change to the holds. Never start a previous worker against this copy. Phase 8 predates the controls.
4. Verify archived Phase 8 reads on the isolated copy, including the refund, original filing reference and denial to the other adult. Before any real restore, reapply deletions, withdrawals and expired access since the snapshot, verify object integrity and obtain privacy sign-off. Recovery with customer data and infrastructure rollback remain untested.
5. Compare each pending operation against its provider ledger using its existing reference. Use the current handlers for filing and booking lookup, payment status and refund reconciliation. Keep unknowns held. Never create a replacement request merely because a response timed out. The restore test repeats filing and booking reconciliation and verifies one filing and two booking operations. Refund recovery is exercised separately. Recheck approvals, reviewer deadlines and recipients.
6. After the owner verifies the fix and reruns the failed check, use the exact same scope with `resume`, for example `node scripts/operations.mjs resume filing harbor-partner GB-IN-visit`. Check status for overlapping holds. Resume the queue last with `node scripts/operations.mjs resume queue`, then run `npm.cmd run worker` and inspect status again. Leave unrelated holds in place. The rollback exercise discards the restored copy without connecting it to any provider.

## Reproduce on Windows

Use Node 24, the lockfile, Chrome and Edge in a fresh checkout with no external credentials. Keep all services on loopback. The following checks use in-memory data. The saved evidence is a dated snapshot. New recordings go to ignored `tmp/phase9`.

```powershell
npm.cmd ci
New-Item -ItemType Directory -Force tmp | Out-Null
$env:POROS_REHEARSAL='1'
npm.cmd run release:routes
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
node tests/preview-isolation.mjs
git archive --format=zip --output=tmp/phase8-rollback-13075b8.zip 13075b8 lib package.json public/place-zones.json
Expand-Archive -LiteralPath tmp/phase8-rollback-13075b8.zip -DestinationPath tmp/phase8-rollback-13075b8
$env:POROS_CAPTURE_RELEASE='1'
$env:POROS_ROLLBACK_TEST='1'
npm.cmd run test:release
npm.cmd run eval:release
```

The archived code check needs commit `13075b8`. The evaluation needs an already installed local Ollama qwen3:4b on 127.0.0.1 port 11434. It fails closed if absent. On this run **111 tests passed**, typecheck, build, built preview isolation and four focused checks passed. **Evaluation exited 1** for the two failed gates. After moving the audio files the old public-path test initially failed. The corrected test now checks both file presence and public absence.

For browser checks use an unused port pair and a fresh disposable database and storage path. **The private suites clear their test database and files.** Never target an existing stack. Generate the key once in the checkout, then set the remaining variables in each of four PowerShell terminals. Never print the key.

```powershell
node -e "require('node:fs').writeFileSync('tmp/p9-isolated.key',require('node:crypto').randomBytes(32).toString('base64'),{flag:'wx'})"
```

```powershell
$env:DATABASE_URL='postgres://postgres@127.0.0.1:25449/postgres?sslmode=disable'
$env:POROS_URL='http://127.0.0.1:3199'
$env:POROS_APP_URL=$env:POROS_URL
$env:POROS_STORAGE_DIR='tmp/phase9-test-objects-3199'
$env:POROS_CHECKOUT='local'
$env:POROS_FILING='local'
$env:POROS_BOOKINGS='local'
$env:POROS_TEST_MODE='1'
$env:POROS_ALLOW_TEST_OUTBOX='1'
$env:POROS_REHEARSAL='1'
$env:POROS_TEMP_DB_PORT='25449'
$env:POROS_SECRET_KEY = [IO.File]::ReadAllText((Resolve-Path tmp/p9-isolated.key))
```

1. Run `node scripts/db.mjs serve --temporary` and wait for the loopback listener.
2. Run `node scripts/db.mjs migrate` followed by `npm.cmd run worker`.
3. Run `node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3199` after the build completes.
4. Run the following checks sequentially. Stop the server, worker and temporary database when finished. Discard the disposable key and test files.

```powershell
$env:CHANNEL='chrome'
foreach ($suite in 'browser','global','visa','accounts','passes','reviews','filing','days','bookings','inbox','visual','release-ui') {
  npm.cmd run "test:$suite"
  if ($LASTEXITCODE) { throw $suite }
}
$env:CHANNEL='msedge'
foreach ($suite in 'global-browser','route','sound','audio-fallback') {
  node "tests/$suite.mjs"
  if ($LASTEXITCODE) { throw $suite }
}
```

The preview has no private service or worker. Check the preview root, then GET `/api/session` for disabled accounts and `/api/visa-draft` for a null model. Expect 404 on `/dev/outbox` and `/audio/france.mp3`. An authentication challenge alone cannot verify the underlying app. Do not promote the preview.
