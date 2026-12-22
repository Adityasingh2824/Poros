# Poros project log

Updated 22 December 2026

## Current status

**Phase 9 rehearsal complete. Hold customer launch.** Worldwide discovery and the fictional preview remain available. All 364 route and service decisions are held. The [release report](docs/phase-9.md) records evidence, gaps, recovery instructions and commands. This branch is for isolated preview review only. No production promotion or live commitments.

| Milestone | What works | Where to see it |
| --- | --- | --- |
| Global planner | Search for places worldwide, plan routes with stops, compare sample costs and export a group itinerary | [Live planner](https://poros-seven.vercel.app/) |
| 1 · Visa draft | Populate a sample form, inspect sources and resolve a name mismatch | [Fictional demo](https://poros-seven.vercel.app/visa-draft) |
| 2 · Private trips and cases | Sign in, resume a trip, invite travelers and control access to personal evidence | [Local account setup](docs/accounts.md) |
| 3 · Preview and trip pass | Preview a trip for free. Exercise eligibility checks, group discounts, payments and refunds with test data | [Public preview](https://poros-seven.vercel.app/) and [sandbox payments](docs/phase-3.md) |
| 4 · Documents and specialist review | Prepare versioned forms, approve each handoff, make corrections and track the included review | [Local walkthrough](docs/phase-4.md) and [review history](docs/previews/reviews/history.json) |
| 5 · Filing and tracking | Approve an exact version, complete personal steps, reconcile timeouts, book appointments, answer requests and record decisions with a test provider | [Local walkthrough](docs/phase-5.md) and [simulated timeline](docs/previews/filing/timeline.json) |
| 6 · Day plans and companion | Plan up to 31 days with local times and fixed bookings, edit and undo stops, and ask for help that changes the right trip | [Local walkthrough](docs/phase-6.md) and [one edit, start to finish](docs/previews/days/one-edit.json) |
| 7 · Flights, stays and group permissions | Compare fictional offers, limit one organizer purchase, approve the total and check provider records | [Local walkthrough and supplier dependencies](docs/phase-7.md) |
| 8 · Proactive assistance | Follow a change in a private inbox, restore a flexible plan, set local alert preferences and track missed reviews | [Walkthrough and dependencies](docs/phase-8.md), [desktop](docs/previews/inbox/inbox-1440.png) and [phone](docs/previews/inbox/inbox-390.png) |
| 9 · Launch rehearsal | Test the two-adult journey, selective holds, restored records, browser access and form safety | [Decision and reproduction](docs/phase-9.md), [route inventory](docs/phase-9/routes.csv) and [model evidence](docs/phase-9/evaluations.json) |

### Phase 9 verification · 22 December 2026

- Added hosted environment restrictions, restricted demo recordings, reference-only failure logging, migration 0011, operator holds, aggregate status and repeatable evidence checks. The [simulated journey](docs/phase-9/journey.json) produced one filing operation, one schedule change, one weather task per adult and one refund on the separate unfiled case. A restored copy preserved four files, access boundaries, the receipt and refund under Phase 8 read checks.
- Passed 111 tests, typecheck, build, the built preview isolation check, 11 existing Chrome browser suites, Edge global, route, sound and fallback checks, plus the [three viewport checks](docs/phase-9/ui.json). An old test assumed demo recordings were public. Corrected it and reran the suite. Physical devices and screen-reader speech remain untested.
- **Failed release gates.** Seven synthetic cases produced eight rejected raw model entries across four scripts. The scripted reader missed three fields. Keep both workflows on hold. There are no verified live routes, commercial narration rights, approved provider connections or real delivery results.
- Follow the [PowerShell walkthrough](docs/phase-9.md#reproduce-on-windows) for a disposable stack. Use `npm.cmd run test:release` for focused tests and `node scripts/operations.mjs status` for aggregate counts. `npm.cmd run eval:release` returned 1. Named on-call coverage, privacy and retention approvals, independent recovery targets, provider and merchant agreements, current official route reviews and real device checks remain open.

### Deployment

The Vercel project `aditya-singhs-projects-b64c1d72/poros` builds [main](https://github.com/Adityasingh2824/Poros/tree/main). The web build alone does not run the persistent worker. The private workflow below requires the local test stack.

### Earlier release verification · Phases 3 and 4

[Pull request #2](https://github.com/Adityasingh2824/Poros/pull/2) merged [the Phase 3 and 4 changes](https://github.com/Adityasingh2824/Poros/commit/2d8c10428477b380bf01ccad233a9b02bb444a7f) into [main at c88cd12](https://github.com/Adityasingh2824/Poros/commit/c88cd1299532a50b35a583fdc4387bb19ad6312f). Vercel marked the [production deployment](https://poros-74obeqnnh-aditya-singhs-projects-b64c1d72.vercel.app) ready. The deployed source matched the tested branch.

- **Local verification** — 49 automated tests, typechecking, the production build and desktop and mobile browser checks passed. The phase entries below include screenshots and any limitations.
- **Live verification** — The London to Paris preview showed $117.30 for two travelers. The account endpoint reported accounts and sandbox mode disabled. Anonymous requests to the test outbox and private download endpoints returned 404.

### What to do next

1. **Review Phases 5 through 8 locally.** Start with [filing](docs/phase-5.md), [day plans](docs/phase-6.md), [bookings](docs/phase-7.md) and [private alerts](docs/phase-8.md). Before releasing Phase 6, decide on [narration rights](docs/phase-6.md#limits-and-open-decisions). Until they are cleared, the public play button is replaced by the written story.
2. **Collect evidence for one live route.** Every live route is disabled. See [what each one is missing](docs/phase-5.md#missing-evidence-for-each-live-route).
3. **Resolve production dependencies in parallel.** Set up managed PostgreSQL, private storage, a background worker and verified email delivery. Obtain privacy and retention approval, a vetted scanner, reviewed route permissions and partner credentials. Verify hosted payments and refunds with merchant test access. See [launch decisions and owners](docs/poros-engineering-roadmap.md#launch-decisions).
4. **Review the open decisions** before [launch rehearsal](docs/poros-engineering-roadmap.md#phase-9).

Use the [product brief](docs/poros-agent-plan.md) for intended behavior and the [engineering roadmap](docs/poros-engineering-roadmap.md) for acceptance criteria. The entries below record the state at each milestone.

## Phase 8 — proactive assistance and notifications

**Integrated locally.** The persistent worker uses saved trips, memberships, document reviews, filing follow-ups, itinerary revisions and supplier records. Migrations 0009 and 0010 add event references, private tasks, history, preferences and test receipts. Rechecks run before reminders and plan edits. The traveler sees responsibility, local time, next action and a separate history for delivery, acknowledgment, approval and resolution. Coordinators see urgent failures, missing reviewers and overdue tasks.

**Simulated channels.** Rain is a synthetic bulletin. Email goes to the local test outbox only. Urgent WhatsApp uses separate consent and a fixed test template recorded against the task owner's synthetic endpoint. No real messages, purchases, filings or cancellations were made. See the [local instructions](docs/phase-8.md).

### Results

- `npm.cmd test` passed 107 checks. `npm.cmd run typecheck` and `npm.cmd run build` passed. The [assistance suite](tests/assistance.test.mjs) replayed one weather event across a worker lease recovery. One 09:00 walk moved to 15:00, the 11:00 museum ticket stayed fixed and one inbox task recorded the change. Undo preserved later edits and prevented a repeat on the same evidence.
- A replacement just before a reminder advanced the same issue to **Waiting for your approval**. No upload reminder followed. The only recipient of that review's test mail was its owner. Another adult could neither open nor approve it. The suite also covered a bounce, withdrawal, quiet hours, a zone change, lost membership, reviewer absence and a missed deadline. Booking and filing tests check recipient isolation and replacement approvals.
- All local Chrome scripts passed — `test:inbox`, `test:accounts`, `test:passes`, `test:reviews`, `test:filing`, `test:days`, `test:bookings`, `test:global`, `test:browser`, `test:visa` and `test:visual`. The inbox check closed the traveler's tab while the worker processed the signal. The 1440 px and 390 px captures passed accessibility and width checks and were reviewed visually. The visa workflow ran without a model.
- Windows denied both default PGlite ports. Verification used a disposable database on loopback port 25439 and isolated storage. The temporary server now accepts `POROS_TEMP_DB_PORT`, also tested with fresh migrations at 25440. The reminder logic was corrected to respect **Keep private**.

**Remaining work.** Confirm operating hours, urgency thresholds, retention, weather sources and reviewer response targets. Live alerts require managed infrastructure, authorized providers, verified email and phone ownership, authenticated delivery callbacks and approved WhatsApp templates. The [integration boundary](docs/phase-8.md#integration-boundary) lists these dependencies. No new live visa capabilities are enabled.

## Phase 7 — bookings and limited group permissions

**Local fixtures only.** Open a signed-in trip and choose **Open bookings**. The [walkthrough](docs/phase-7.md) lists setup, scenarios and the access still needed. Run `node scripts/db.mjs migrate` against the local development database first. Migration 0008 retires earlier unused flight grants on trips with transit stops.

### Completed

- Trip-specific return flights and stays show all mandatory charges, expiry, restrictions, support contacts and the viewer’s own cancellation risk. Unknown journeys have no inferred visa timing.
- The server checks the offer, every affected adult’s current approval or one-use grant, and the payer’s separate approval. A changed offer requires fresh consent. The simulated supplier also checks terms and each individual limit.
- Redirects require personal checkout and independently matched supplier records. A hold, an uncertain request, a payment, a ticket and a confirmed stay have separate states. Status checks never resend a purchase.
- An issued ticket survives a sold-out hotel. The budget accounts for net pass and travel charges, keeps unconverted currencies separate and offers alternatives. A confirmed change updates private routing and affected draft reviews once. Filed packages stay intact. Prior stays remain payable until their supplier confirms a refund.

### Verification and remaining work

- `npm.cmd test` passed 99 tests. `npm.cmd run typecheck` and `npm.cmd run build` passed. The [focused suite](tests/bookings.test.mjs) covers $580 under $600, $620 at checkout, shifted dates, revocation during checkout, taxes at the property, concurrent purchase attempts, duplicate confirmations, lost replies, privacy and immutable filed records.
- Local Chrome checks passed for accounts, passes, reviews, filing, days, global routes, visa drafts, the public planner and the visual harness. The [booking browser check](tests/bookings-browser.mjs) uses two signed-in adults, simulated checkout, accessibility scans and desktop and phone views at 1440 and 390 px. Verification used disposable PGlite and storage. No external commitments were made.
- Initial failures exposed an outdated migration assertion, an overly broad supplier request, disabled test outbox, browser selector issues and a clipped mobile heading. The migration check now includes 0008, the request carries a terms fingerprint, the isolated loopback run enabled the test outbox, and the browser check covers text overflow.
- **Awaiting access.** Duffel and Booking.com remain candidates. Live search, reprice, checkout links, holds, orders, payments, issuance, confirmation evidence, reconciliation, delegated limits, changes, cancellations and refunds need provider access and approved data and support terms. There is no automatic exchange rate, supplier cancellation action or reporting channel for a filed address change.

## Phase 6 — day plans and the travel companion

**Local, with no live travel data.** The free planner and signed-in trips now share one planning engine. Routes are estimates. Auckland's venues, hours and exchange rate are fictional and appear only in test mode. [Reproduce the flow and see its limits](docs/phase-6.md)

### Completed

- Plans cover up to 31 days and follow the traveler's stops, local flight times, pace, interests, budget and needs. Cities without records get open time instead of another city's activities.
- Travelers can add, swap, pin, move, remove and undo stops. Cost, route, plan and download update together, once, even when a reply is lost. Fixed bookings need approval to move.
- The companion answers from the current trip and offers edits. It asks which currency "$20" means, uses the traveler's own stay, and works without device location.
- A signed-in **Day plan** page opens on today's next stop during the trip, with recent changes and the full trip.
- Stays, needs, notes and spending are private to each traveler and stay out of the shared plan and download.
- Stories name a source. Uncleared recordings play only in test mode. A failed recording restores the ocean volume.

### Evidence

| Local production build | Desktop | Phone |
| --- | --- | --- |
| Today | [1440 px](docs/previews/days/today-1440.png) | [390 px](docs/previews/days/today-390.png) |
| Vegetarian lunch under $20 | [1440 px](docs/previews/days/vegetarian-lunch-1440.png) | [390 px](docs/previews/days/vegetarian-lunch-390.png) |
| Back to the host, location denied | [1440 px](docs/previews/days/back-to-host-1440.png) | [390 px](docs/previews/days/back-to-host-390.png) |
| Lost reply | [1440 px](docs/previews/days/connection-lost-1440.png) | [390 px](docs/previews/days/connection-lost-390.png) |
| Date line and private stay | [1440 px](docs/previews/days/flights-and-stay-1440.png) | [390 px](docs/previews/days/flights-and-stay-390.png) |
| Full trip | [1440 px](docs/previews/days/full-trip-1440.png) | [390 px](docs/previews/days/full-trip-390.png) |
| Nairobi, no local records | [1440 px](docs/previews/days/nairobi-plan-1440.png) | [390 px](docs/previews/days/nairobi-plan-390.png) |

- `npm.cmd test` passed all 72 tests, including [11 for this phase](tests/itinerary.test.mjs). `npm.cmd run typecheck` and `npm.cmd run build` passed.
- The new [browser rehearsal](tests/days-browser.mjs) passed, with accessibility and overflow checks at 1440 and 390 pixels. Some captures were inspected by eye.
- The existing browser, global, passes, route and audio fallback checks passed on the final build. The visa, accounts, reviews, filing, sound and visual checks, the route check with motion and `eval:visa` passed just before two last small fixes, to time zones without a departure and the story wording. The optional model was off.
- Inspecting the captures led to fixes for an unreadable page title, overlapping map markers, visible screen-reader text and a wrong map message on travel days. `test:global` also caught that **Open travel journal** no longer opened the journal, which is fixed.
- Expectations in `test:browser`, `test:global` and `tests/route.mjs` were updated where the old three-day layout was replaced.

### Changed files

- Engine — `lib/{itinerary,companion,places,clock,local,travel,draft}.ts`, `public/place-zones.json`, `scripts/build_places.py`.
- Saved trips — `db/migrations/0006_itinerary.sql`, `lib/server/{itinerary,trips,jobs}.ts`, `app/api/trips/[id]/plan/route.ts`.
- Screens — `components/{PlanStore,DayBook,Companion,Adventure,Preview,TravelerPreview,TripContext}.tsx`, `components/planTab.ts`, `components/account/{TripDays,ImportDraft}.tsx`, `app/trips/[id]/{page,days/page,pass/page}.tsx`, `app/{page,layout}.tsx`, `app/days.css`.
- Tests and handoff — `tests/{itinerary.test,days-browser,trip.test,global.test,accounts.test,browser,global-browser,route}.mjs`, `package.json`, `README.md`, `docs/{phase-6,place-data}.md`, `docs/previews/days/` and this log.

### Remaining work and decisions

No live source was available for places, routes, maps, weather or exchange rates, so none was tested. Story review, phrase review, narration rights and who may edit a shared plan are still open. See the [full list](docs/phase-6.md#limits-and-open-decisions).

## Phase 5 — filing, appointments and status tracking

**Simulation only.** A confirmed draft can go through a fictional filing partner, direct connection or personal step. No application, booking, payment or message leaves the local server. There is no live filing adapter. [Reproduce the flow and see its limits](docs/phase-5.md)

### Completed

- One provider interface covers submission, status, personal confirmations, appointments and evidence. Journeys without a verified route get a clear unavailable page.
- The final screen shows the full application, documents, recipient, fees, personal steps and changes since review. The traveler approves that exact version. Any edit ends an unsent approval, and the server rechecks everything before sending.
- Each request is saved with a unique reference before it is sent, and is never sent twice. Only a signed receipt for the same version can mark it filed. A reviewer's acknowledgment is recorded as not a receipt.
- Appointments show the time zone and need approval for each booking or change. Taken, withdrawn, missing and unconfirmed times are handled.
- The filed copy, receipt and decision are frozen in the database. Corrections and authority requests are separate follow-ups.
- An unresolved attempt blocks Phase 3 alternatives and refunds until the provider confirms. Companions continue independently. Coordinators see filings that need follow-up, without answers or documents.

### Evidence

| Local production build | Desktop | Phone |
| --- | --- | --- |
| Final check | [1440 px](docs/previews/filing/final-check-1440.png) | [390 px](docs/previews/filing/final-check-390.png) |
| Submission unconfirmed | [1440 px](docs/previews/filing/unconfirmed-1440.png) | [390 px](docs/previews/filing/unconfirmed-390.png) |
| Reviewer acknowledgment | [1440 px](docs/previews/filing/with-specialist-1440.png) | [390 px](docs/previews/filing/with-specialist-390.png) |
| Lost appointment | [1440 px](docs/previews/filing/slot-lost-1440.png) | [390 px](docs/previews/filing/slot-lost-390.png) |
| Authority request | [1440 px](docs/previews/filing/more-information-1440.png) | [390 px](docs/previews/filing/more-information-390.png) |
| Official refusal | [1440 px](docs/previews/filing/decision-1440.png) | [390 px](docs/previews/filing/decision-390.png) |
| Route unavailable | [1440 px](docs/previews/filing/unavailable-1440.png) | [390 px](docs/previews/filing/unavailable-390.png) |

- `npm.cmd test` passed all 61 tests, including [12 for this phase](tests/filing.test.mjs). `npm.cmd run typecheck` and `npm.cmd run build` passed.
- The new [browser rehearsal](tests/filing-browser.mjs) passed, with accessibility and overflow checks on ten screens at 1440 and 390 pixels. A sample of the desktop and phone captures was inspected by eye.
- Existing `test:browser`, `test:global`, `test:visa`, `test:accounts`, `test:passes`, `test:reviews` and `eval:visa` passed, as did the route (with and without motion), sound and audio fallback checks. The visual render ran for the home, plan and prepare views on desktop and phone. The optional model was off.
- No test failed. Inspecting the captures led to fixes for hanging bullets, stretched buttons, an unstyled coordinator button and a wrong heading on the unavailable page. The build, typecheck and filing rehearsal were then repeated. The browser, global, visa, passes and reviews suites ran before those cosmetic fixes.

### Changed files

- Filing — `lib/filing.ts`, `lib/server/{filing,filing-desk,filing-provider}.ts`, `db/migrations/0005_filing.sql`.
- Screens — `app/filing-actions.ts`, `app/filing.css`, `app/cases/[id]/filing/page.tsx`, `components/account/{Filing,Documents,ReviewDesk}.tsx`, `app/staff/page.tsx`, `app/trips/[id]/pass/page.tsx`.
- Existing services — `lib/server/{config,document-jobs,jobs,passes,review-context,reviews,specialists}.ts`, `.env.example`, `package.json`.
- Tests and handoff — `tests/{filing.test,filing-browser,accounts.test}.mjs`, `docs/phase-5.md`, `docs/previews/filing/` and this log.

### Remaining work and decisions

No partner, authority or credential was available, so no real handoff was tested. Open decisions include how long to keep the frozen copy, whether account deletion waits for an open filing, how to settle timeouts with a provider that cannot close a reference, and how a coordinator resolves a conflicting receipt. The [full list](docs/phase-5.md#limits-and-open-decisions) is in the walkthrough.

## Phase 4 — documents and specialist review

**Sandbox features.** The application uses the existing private trip, coverage and paid pass. All people, files, form editions, specialist credentials, scans and additional prices in this exercise are fictional. No real documents, live charges, filings, bookings, external messages or partner transfers. [Reproduce the flow and review the boundaries](docs/phase-4.md)

### Completed

- Eligible travelers can open a private case from their trip pass. The server rechecks current membership, frozen offer, payment, journey facts, route permissions, form edition and personal review allowance. Unknown or unsupported routes retain planning. The earlier demonstration stays separate.
- The private upload path accepts only the supplied text fixtures. It checks bytes, extension, MIME type and size, quarantines the object, scans it in the worker and verifies integrity on reads. The removal action revokes access immediately. Expiry, erasure retries and account deletion cover stored versions. Extracted claims do not verify identity.
- Reviewed sandbox field maps support two English editions and conditional host fields. The traveler sees source versions, changed answers, unresolved issues and the populated draft. A traveler-only declaration and package permissions gate the private practice download. Filing stays disabled.
- The coordinator sees assigned issues, deadlines, urgency and qualified reviewers. Specialists see the assigned issue and approved evidence only. Replacements, reassignment, expired access, stale decisions and form changes are checked on the server. Mandatory cases stay blocked when a reviewer declines, is unavailable or misses the deadline.
- The first handoff reserves the traveler's own review. Resolution consumes it once. Corrections stay on the original issue at no extra cost. A separate Kigali practice case starts without documents, waits for a reserved benefit and needs explicit quote approval after the benefit is used. A changed pass cannot revive old sharing grants.

### Evidence

| Local production build | Desktop | Phone |
| --- | --- | --- |
| Traveler consent and edited draft | [1440 px](docs/previews/reviews/consent-1440.png) | [390 px](docs/previews/reviews/consent-390.png) |
| Coordinator queue | [1440 px](docs/previews/reviews/coordinator-1440.png) | [390 px](docs/previews/reviews/coordinator-390.png) |
| Specialist issue and authorized files | [1440 px](docs/previews/reviews/specialist-1440.png) | [390 px](docs/previews/reviews/specialist-390.png) |
| Resolution and private history | [1440 px](docs/previews/reviews/history-1440.png) | [390 px](docs/previews/reviews/history-390.png) |

- `npm.cmd test` passed all 49 tests, including [six focused access and workflow checks](tests/reviews.test.mjs). `npm.cmd run typecheck` and `npm.cmd run build` passed with the installed Next.js 16.5.1.
- [Browser rehearsal](tests/reviews-browser.mjs) and [synthetic review history](docs/previews/reviews/history.json) cover separate traveler, organizer, coordinator and two specialist sessions. Two corrections, replayed consent, edition change, reassignment, a stale finding, private package access and a second destination were exercised. The original issue had five explicit handoffs, one completion and $0.00 in additional charges. Automated accessibility and overflow checks ran at 1440 and 390 pixels. Desktop and mobile captures were inspected.
- Existing `npm.cmd run test:browser`, `test:global`, `test:visa`, `test:accounts`, `test:passes` and `test:visual` passed on loopback. The route, sound and fallback checks also passed with `node tests/route.mjs`, `node tests/sound.mjs` and `node tests/audio-fallback.mjs`. The optional model was off.
- During verification, initial type errors were corrected, the test outbox was sorted by numeric ID, the browser check was narrowed to application errors, and a coordinator heading that overflowed on phones was fixed. A fresh rehearsal used mismatched temporary storage paths and the scanner rejected the missing file. The run passed after aligning the site and worker directories. The worker now keeps inaccessible objects quarantined for retry and queues erasure separately for rejected content.

### Changed files

- Application and staff views — `app/cases/[id]/page.tsx`, `app/staff/page.tsx`, `app/staff/cases/[id]/page.tsx`, `app/trips/[id]/pass/page.tsx`, `app/review-actions.ts`, `app/reviews.css`, `components/account/{Documents,ReviewDesk}.tsx`, `app/dev/outbox/page.tsx`.
- Data and access — `db/migrations/0004_reviews.sql`, `lib/visa/maps.ts`, `lib/server/{review-context,reviews,specialists,documents,document-jobs,cases,jobs,offers,passes}.ts`, `app/api/evidence/[id]/route.ts`, `app/api/cases/[id]/package/route.ts`.
- Tests and handoff — `package.json`, `tests/{accounts.test,review-fixture,reviews.test,reviews-browser}.mjs`, `docs/phase-4.md`, `docs/fixtures/reviews/`, `docs/previews/reviews/` and this log.

### Remaining work and decisions

Production needs a privacy and retention review, isolated storage and a real scanning service, verified partner scope and availability, reviewed forms and supported languages for each jurisdiction. No approved external processor was available, so only local extraction on fictional text was evaluated. The 4 KB limit, 30-day retention period, 48-hour deadline, single test coordinator, optional Kigali exercise and $30.00 USD separate-review quote are rehearsal choices. Additional-review billing, production prices, staff coverage and escalation policy remain open. The public deployment must keep the test outbox, sandbox accounts and local document store disabled.

## Phase 3 — personalized preview, coverage and sandbox payments

**Sandbox payments only.** No real payments, visa advice, submissions, document transfers, bookings or messages. [Reproduction steps, fictional inputs and provider configuration](docs/phase-3.md)

### Completed

- The public planner shows suggestions, a sample day, separate travel estimates, private preliminary checks and an optional pass. A preview needs no account, upload or card. Unpriced costs remain unknown. Geographic search still works worldwide.
- A versioned register checks the exact journey and each traveler’s document, nationality, residence, purpose, dates, duration, transit and existing permission. Each capability has separate evidence. Fictional outcomes cover a visitor visa, eVisa, authorization, a visa-free visit with an arrival task, and a personal appearance. Incomplete, conflicting, outdated and unsupported journeys do not grant filing.
- Saved trips use Phase 2 membership, private details, event history, row policies and jobs. Companions approve showing their service list for group checkout. The organizer pays for the joined group. The server rechecks the people, price and service offer, then stores the payer, terms and allocation in USD cents. A verified payment issues one included review per traveler and trip. Corrections to the original issue are included. No filing, booking or sharing approval follows from payment.
- Local signed receipts and the optional Stripe test adapter use provider evidence, distinct operation references and duplicate detection. Timeouts can be reconciled by the worker or the payer. The original filing route can be paused independently. A previous unknown attempt blocks both alternatives and refunds. A confirmed submission or refusal is distinct from a lost route. Only the affected traveler can accept a replacement or end their pass. Refunds go to the original payer. Separate charges and reservations stay outside pass refunds.

### Evidence

| Local build | Desktop | Phone |
| --- | --- | --- |
| Free preview | [Public](docs/previews/pass/public-preview.png) · [Saved trip](docs/previews/pass/preview-1440.png) | [Preview](docs/previews/pass/preview-390.png) |
| Checkout simulator | [Checkout](docs/previews/pass/checkout-1440.png) | [Checkout](docs/previews/pass/checkout-390.png) |
| Payment pending | [Pending](docs/previews/pass/pending-1440.png) | [Pending](docs/previews/pass/pending-390.png) |
| Active pass | [Active](docs/previews/pass/active-1440.png) | [Active](docs/previews/pass/active-390.png) |
| Unavailable route | [Choices](docs/previews/pass/unavailable-1440.png) | [Choices](docs/previews/pass/unavailable-390.png) |
| Confirmed pass refund | [Resolution](docs/previews/pass/refunded-1440.png) | [Resolution](docs/previews/pass/refunded-390.png) |

- `npm.cmd test` passed 43 tests, including nine in [the Phase 3 suite](tests/passes.test.mjs). Verified $69.00, $117.30, $175.95, $234.60 and $293.25 for one to five travelers. In the two-person exercise the original $20.70 saving stayed intact. One $58.65 refund left $58.65 paid, the companion’s review available and $3,141.35 of a $3,200 budget after passes. Repeated notices produced one confirmed refund.
- `npm.cmd run typecheck` and `npm.cmd run build` passed with the installed Next.js 16.5.1. Browser checks ran on the local production build with a separate temporary PGlite instance, private storage, worker and test outbox.
- `npm.cmd run test:browser`, `test:global`, `test:visa`, `test:accounts`, `test:passes` and `test:visual` passed. Also passed `node tests/route.mjs`, `node tests/audio-fallback.mjs` and `node tests/sound.mjs`. The new flow checked two sessions, restricted checkout access, the unresolved attempt and companion benefits. Axe and overflow checks passed at 1440 and 390 pixels for all six pass screens. Reviewed desktop and mobile captures. The optional model was off.
- Initial issues were corrected and rerun. The migration test expected two migrations, Stripe’s installed SDK uses `allowed_payment_method_types`, the missing-order type needed to include the free preview, and Axe needed explicit browser contexts. An accounts rerun timed out on the legacy import. Seeding the old storage keys together away from the planner’s automatic save fixed the test setup. Screenshot inspection also caught an outdated filing label after route loss.

### Changed files

- Public planner and accounts — `app/layout.tsx`, `app/pass.css`, `app/api/session/route.ts`, `app/trips/[id]/page.tsx`, `app/trips/[id]/pass/page.tsx`, `components/Preview.tsx`, `components/TravelerPreview.tsx`, `components/TripContext.tsx`, `components/Planner.tsx`, `components/account/Shell.tsx`, `lib/travel.ts`, `lib/draft.ts`, `lib/coverage.ts`.
- Server and provider — `app/actions.ts`, `app/api/checkout/webhook/route.ts`, `app/sandbox/checkout/[id]/page.tsx`, `db/migrations/0003_pass.sql`, `lib/server/{trips,config,jobs,offers,passes,payments,provider}.ts`, `scripts/{db,worker}.mjs`, `.env.example`, `package.json` and `package-lock.json`.
- Tests and handoff — `tests/{accounts.test,accounts-browser,passes.test,pass-browser}.mjs`, `docs/phase-3.md`, `docs/previews/pass/` and this log.

### Remaining access and decisions

- No Stripe merchant test key or endpoint secret was available. The Stripe SDK, synthetic signatures and mocked transport were exercised. An actual hosted Stripe test session, webhook delivery and refund still need merchant access. Live credentials are rejected.
- Real guidance, preparation, review, filing and tracking remain disabled pending named owners, dated authoritative evidence and partner permission. Official and third-party prices and refund terms are unverified. Supplier integrations, fulfillment of specialist reviews and official decisions belong to later phases.
- The rehearsal has one group order per trip. Late joiners do not acquire passes from that order. Decide how to price later additions, handle payer removal, retain financial records and resolve provider timeouts beyond the retry window before launch. The illustrative daily plan shows up to 31 days.

## Phase 2: accounts and private applications

**Scope.** Sign-in, trips you can resume on another device, and private applications. These replace the demo first-name profile and the sensitive state that lived only in the browser. Discovery and the free preview stay public. Everything runs on synthetic people and documents in test mode. Filing, payments, bookings and real messages stay off. [Setup and design](docs/accounts.md)

### What changed

- **Sign-in.** Server-side: one-time email links, 15-minute expiry, database sessions checked on every request. Staff also need an authenticator code ([lib/server/auth.ts](lib/server/auth.ts)). There are separate roles for traveler, organizer, coordinator and specialist.
- **Database.** PostgreSQL migrations with row policies ([db/migrations](db/migrations)). The data layer checks access again: [trips](lib/server/trips.ts), [cases](lib/server/cases.ts), [profile](lib/server/profile.ts).
  - Trips hold ordered legs. Passport, residence and purpose are separate, per-traveler facts.
  - Files live in private storage and are served only through `/api/evidence/[id]`.
  - Group views show names and roles only.
- **Signed-in application.** `/cases/[id]` reuses the Phase 1 form panels ([components/visa/parts.tsx](components/visa/parts.tsx)), now saving to the server with a version check.
- **Staff pages.** The coordinator queue shows status and issue types only. A specialist sees only the versions approved for their assignment, and reassignment ends that access.
- **Browser draft.** It now keeps only route and preferences. Saving it to an account is voluntary, and older auto-filled places must be confirmed first. The home "Sign in" dialog links to real sign-in.
- **Account page.** Opt-in reuse of preferences and verified passport details, correction, withdrawal, sign out everywhere, and deletion.
- **Worker.** Durable job queue and [worker](scripts/worker.mjs): leases, dedupe keys, a recheck before each job, and logs that carry references only.
- **Local setup.** [scripts/db.mjs](scripts/db.mjs) and [.env.example](.env.example).
- **New pages.** `/sign-in`, `/trips`, `/trips/[id]`, `/invite/[token]`, `/cases/[id]`, `/staff`, `/account`, and `/dev/outbox` (test mode only).

### Verification for this change

- `npm.cmd test`: 34 passed. That includes [tests/accounts.test.mjs](tests/accounts.test.mjs), 10 integration tests on in-process PostgreSQL covering:
  - link expiry and reuse, and shared-device sign-out;
  - staff codes and replay;
  - import limits;
  - expired, forwarded and reused invitations;
  - row policies against another adult and the organizer;
  - copied and guessed file links;
  - a worker stopping mid-job and resuming without repeats, and forged job references;
  - reassignment removing the former reviewer's access to every file;
  - opt-out and withdrawal;
  - a repeat Kenya trip with a renewed passport (no old number; first application unchanged);
  - deletion, including files;
  - logs without content.
- `npm.cmd run typecheck` and `npm.cmd run build`: passed.
- [tests/accounts-browser.mjs](tests/accounts-browser.mjs): passed against both the dev server and the production build. It uses independent browser sessions on desktop and phone and covers:
  - another adult, the organizer, the coordinator and a former specialist all get 404;
  - a cookie reused after sign-out is refused;
  - continuing the next task on a second device;
  - expired and forwarded invitations;
  - import with confirmation;
  - opt-in and opt-out;
  - deletion processed by the worker;
  - Axe found no violations on the tested pages, and nothing overflowed on phone.
- Existing browser checks also passed: `tests/browser.mjs` (updated for real sign-in), `tests/global-browser.mjs` and `tests/visa-browser.mjs`. Screenshots are in [docs/previews/accounts](docs/previews/accounts).

### Deployment on 17 December 2026

- **GitHub.** Pushed to branch `phase-2-accounts` ([commit e9f1404](https://github.com/Adityasingh2824/Poros/commit/e9f1404)). `main` is unchanged until the branch is reviewed and merged.
- **Vercel.** Deployed to production at [poros-seven.vercel.app](https://poros-seven.vercel.app/) from the local tree, after a preview deployment was checked first. Accounts are off on Vercel because there is no database, storage or worker.
- **Live route checks:**
  - `/`, `/sign-in`, `/visa-draft` and `/api/session` return 200; `/api/session` reports accounts unavailable.
  - `/trips` redirects to sign-in.
  - `/dev/outbox` and guessed `/api/evidence/...` links return 404.
- **Live browser checks:**
  - `tests/browser.mjs`: passed.
  - `tests/global-browser.mjs` and `tests/visa-browser.mjs`: some runs timed out. Some static files (images, the place index) intermittently took about 19.4 s to arrive from the Vercel edge, although the first byte came within 0.1 s. Different files stalled on each run.
  - `tests/visa-browser.mjs` passed in full on one rerun; the global check passed at 1440 and 768 wide in another.
  - The same suites pass against the local production build. The cause of the edge stalls is unverified.

### Open decisions and dependencies

- **Production services.** Not chosen or verified: a managed PostgreSQL, private object storage, worker hosting and an email provider. Without `DATABASE_URL` and `POROS_SECRET_KEY`, deployments keep accounts off and say so.
- **Retention periods.** Placeholders, not verified: saved identity until passport expiry or 2 years; files until account deletion; events anonymized on deletion; backups not covered. See [docs/accounts.md](docs/accounts.md).
- **Staff authenticator.** Enrollment and recovery are not built.
- **Verified visa services.** None yet for any route. Approval is never guaranteed.

## Phase 1: reviewable visa draft ready for local review

**Scope.** Poros fills a fictional sample visitor form from synthetic files for two fictional travelers on one trip. Each answer cites its source, and the traveler can inspect it. The test lives at `/visa-draft` and is linked from the trip preview. It is marked as a test environment throughout. Filing, payments, bookings and messages stay off. [Walkthrough and evidence](docs/visa-draft/README.md)

### What changed

- [Form definition](lib/visa/form.ts) records allowed sources, required fields, validation rules and two traveler-only declarations. [Fixtures](lib/visa/fixtures.ts) hold the fixed Toronto → Doha → Nairobi test trip and synthetic files for seven fixed scenarios. Expected answers are written before any adapter runs.
- A [server Route Handler](app/api/visa-draft/route.ts) runs the [adapter](lib/visa/adapter.ts). By default it uses a deterministic test reader. If configured, it calls the OpenAI Responses API with a strict schema. Each reply passes [schema validation](lib/visa/schema.ts) and the [reconciler](lib/visa/reconcile.ts), which checks every value against its cited line and rejects stale versions, wrong document types, traveler-only answers and unsupported conflicts.
- The [case state machine](lib/visa/case.ts) derives status from application state only. It covers the coordinator task, the named reviewer, consent for each exact version, two replacement invitations, address-change confirmation, late findings and final review. Filing is a constant `false`.
- The [test page](components/visa/VisaLab.tsx) shows the populated form. Each answer is editable and has a source preview. The page also shows unresolved questions, a guided conversation that saves answers to the form, sharing requests, draft comparisons and a private timeline. The [trip preview](components/TravelerPreview.tsx) links to it.
- [Evaluation](lib/visa/evaluate.ts) and a [seeded generator](lib/visa/synthetic.ts) feed [the report script](scripts/visa-eval.mjs). The script writes the [expected-versus-actual report](docs/visa-draft/report.md) and the [filled samples and walkthroughs](docs/visa-draft/sample-and-walkthrough.md).

### Verification for this change

| Check | Result |
| --- | --- |
| `npm.cmd test` | 24 passed, including 14 new visa tests: sources, rejection rules, misleading instructions, schema, adapter failure, both sessions, per-version consent, isolation and unseen cases. |
| `npm.cmd run typecheck`, `npm.cmd run build` | Passed. `/visa-draft` and `/api/visa-draft` are dynamic routes. |
| [Visa browser check](tests/visa-browser.mjs) | Passed at 1440 × 900 and 390 × 844 against the dev server and the production build. Both sessions ran end to end with reload, resume and panel overflow checks. Axe reported no WCAG A or AA violations in the draft, consent and final states. API refusals were tested. |
| Existing browser suites | `test:browser` and `test:global` passed. The global suite also checks the new preview link. |
| Deterministic fixtures, no model | 84 of 84 fields matched across seven cases. Zero missed conflicts, unnecessary flags, unsourced values or guessed declarations. |
| Unseen synthetic cases, no model | 21 cases with zero incorrect values. The literal reader left 9 values blank on reworded labels and raised 9 unnecessary “missing” flags. |
| Model quality | **Unevaluated.** No approved model or key was available. The adapter was tested only with simulated provider replies. |

### Open decisions and dependencies

- Choose and approve a model, then supply credentials and per-token prices. Rerun `npm.cmd run eval:visa` on fresh unseen seeds before relying on model output. Decide the acceptance thresholds for each form edition.
- A visa specialist should review the sample form's field list, the wording of the traveler-only questions and whether the passport validity cross-check should vary by form.
- Phase 2 must move cases, grants and reconciliation to private server storage with accounts. The demo saves synthetic cases in browser storage so they resume after reload. Browser storage is not a security boundary.
- Real document intake still needs OCR or document processing, upload quarantine and scanning. Text stand-ins cannot exercise image quality. The “unclear scan” case simulates it with unreadable characters.


## Global planner ready for local review

**Scope.** The worldwide route selection pass is implemented in this workspace. The published demo below still shows the previous release. This pass adds no production credentials, form submissions or charges.

[Compare before and after on desktop, tablet and phone](docs/previews/global/README.md) / [Place sources and refresh instructions](docs/place-data.md) / [Build prompts](docs/poros-build-prompts.md)

### What changed

- The first visit has no selected origin, destination, passport or residence. Japan is a postcard suggestion. Swiping and browsing leave the selected route alone. A click on a postcard or search result is a deliberate choice. The navigation and phone menu both include **Check visa requirements**.
- The [route sheet](components/RouteSheet.tsx) and [place search](components/PlacePicker.tsx) support 250 countries and territories, 31,853 populated places and 9,052 airports. The local search index loads on demand. Visitors can add an unverified place within an explicit country, reverse the route and its stops, choose dates, adjust the USD budget, or compare sample trips.
- The [traveler preview](components/TravelerPreview.tsx) separates each person's passport issuer, document type, residence, nationality where needed, visit purpose and optional fictional host address. Entry steps include stops. The group file omits those answers, tasks, reminders, notes and spending.
- The [draft model](lib/draft.ts) stores route preferences and journals in this browser. Former defaults require confirmation. The older draft is removed after the replacement saves. Private traveler fields and checklist progress clear on reload. Anyone using the same open tab could see the demo answers. Use fictional data only.
- The [sample data](lib/travel.ts) supplies ten city examples. Unknown fares produce partial estimates. Without a matching city or country example, the site shows ocean artwork, the selected route, an editable journal and the pass cost. It offers no borrowed tour or official link. All entry checks are unverified. The fee remains $69 per traveler with 15% off the entire group fee from two travelers.
- [Trip state](components/TripContext.tsx), [the harbor](components/Hero.tsx), [navigation](components/Navigation.tsx), [preparation](components/Planner.tsx), [the journey](components/Voyage.tsx), [the journal and companion](components/Adventure.tsx), [planner styles](app/planner.css) and [responsive rules](app/responsive.css) reflect the new flow. The [catalog generator](scripts/build_places.py) can refresh the two data files independently of the app build.

### Verification for this change

Use the [local startup and check commands](README.md#checks). For a quick review open **Plan my trip**, enter São Paulo to Nairobi via Doha, choose two travelers, continue, then select **Preview my trip**. Test India as an origin and destination with New Delhi and Toronto and **Swap route**.

| Check | Result |
| --- | --- |
| TypeScript, production build and unit tests | Passed with 10 tests, including draft migration, privacy, same-country endpoints, accents, aliases, airport codes and missing estimates. |
| [Global browser flows](tests/global-browser.mjs) | Passed at 1440 × 900, 768 × 1024 and 390 × 844 with synthetic travelers, keyboard navigation, touch, route swaps, edits, reload, privacy checks, export, custom names and a failed index request. |
| [Existing browser tests](tests/browser.mjs) and accessibility | The original carousel, budget, document tasks, calendar, itinerary, guide, pricing, mobile menu and ocean controls passed. Automated axe checks reported no violations in the tested home, search, route, traveler and preview states. |
| [Boat path](tests/route.mjs) | Fixed an overlap with the pricing heading on a 390 px phone. Checked both the illustrated itinerary and journal layouts at six sizes in standard and reduced motion. All 1,752 sampled positions passed clearance, horizontal overflow and docking checks. |
| Sound | All ten narrations decoded. Measured continuous output through the 83-second surf loop, seven layers, the evening transition and native playback fallback. |

### Next dependencies

The next build prompt covers a reviewable sample visitor form. Live eligibility still needs route-specific official evidence, review and freshness checks. Secure profiles, filing authority, partner agreements, specialist availability, booking providers, notifications, billing and refunds remain future work in the [engineering roadmap](docs/poros-engineering-roadmap.md). Specialist discussions are still open. No route is enabled for verified filing.

## Previous published demo from 15 December 2026

The [Poros demo](https://poros-seven.vercel.app/) is live on Vercel. The [GitHub repository](https://github.com/Adityasingh2824/Poros) contains the source, media, tests and previews on `main`. The site uses sample travel data and stores trip drafts in the visitor's browser.

The [first production build](https://vercel.com/aditya-singhs-projects-b64c1d72/poros/7GV4mXsn5qRXJFRYLRkUNdSewjuJ) deployed [commit 5353926](https://github.com/Adityasingh2824/Poros/commit/5353926210dddc30f5af49b32f424af34e3bff89) on 15 December 2026. The public homepage, boat illustration, ocean track and Japan narration all returned HTTP 200 without authentication.

[Watch the journey with sound](docs/previews/poros-journey.mp4) / [Desktop](docs/previews/desktop.webp) / [Tablet](docs/previews/tablet.webp) / [Phone](docs/previews/mobile.webp)

### Earlier motion and audio changes

The live deployment passed the desktop and mobile browser checks, including the planner, itinerary, pricing, touch gestures, ocean playback, guide volume changes and native audio fallback. Automated accessibility checks reported no violations on the tested page.

- The boat leaves from the center of the harbor and sails between the [planning form and the island](docs/previews/planner.webp). The [map and day plan](docs/previews/itinerary.webp) now sit on opposite sides of the water. On phones the boat slows between panels, passing beside long forms to keep the controls clear.
- The island, documents, map, phone and trip pass move into place at different rates as you scroll. Scroll back to reverse them. The harbor changes from daylight to dusk as the boat docks. Reduced motion keeps the panels still.
- Consolidated three simultaneous startup fades into one. In a local Chrome test the ocean measured about −39 dBFS one second after activation, compared with −65 dBFS before the change. The control now indicates loading, allows cancellation and shows the selected volume as a percentage.
- If Web Audio cannot start, the browser plays the local surf track directly. This fallback supports volume, mute and guide ducking. The full seven-layer environmental mix needs Web Audio.

### Earlier implementation

- Used the 36-page AI Travel Companion plan to inform the flow. The earlier version defaulted to New Delhi and opened with Japan. Singapore is included for the pilot described in the plan.
- Redrew the supplied three-color sailboat as SVG. Created and optimized the harbor, day and night environments, ten destination panoramas and travel postcards, miniature boat and map. [Artwork notes](ARTWORK.md) include the generation prompts.
- Connected postcard selection, drag, swipe, keyboard controls, place search and country-specific scenery to one trip state. Native scrolling drives the boat, with reduced-motion support and distinct phone and tablet layouts.
- Built budget recommendations, visa preparation tasks, official entry links, an exportable calendar reminder, a route map, sample flight and stay comparisons, schedule changes and private trip notes. Downloading the group itinerary excludes those notes and personal spending.
- Added a local demo profile, destination-specific drafts, example conversations, an optional rainy-day change and ten narrated tour samples.
- Implemented the $69 trip pass with 15% off the entire service fee from two travelers onward. The calculator shows the original fee, savings, final amount and exclusions.
- Added seven locally generated environmental stems, per-scene mixing, volume memory, narration ducking and background-tab suspension. Sound starts off.
- Kept all quotes, checklists, plans and assistant answers illustrative. No official approval, transaction or reservation is represented as complete.

### Earlier release checks

| Check                                                                                        | Result                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, production build, four unit tests                                                | Passed                                                                                                                                                                 |
| Chrome desktop, tablet and phone screenshots                                                 | Reviewed all seven scenes                                                                                                                                              |
| Touch swipe, vertical pan, drag, keyboard rotation, mobile navigation                        | Passed                                                                                                                                                                 |
| Budget, checklist, calendar file, editable schedule, conversation, saved journal, fee totals | Passed                                                                                                                                                                 |
| Automated axe WCAG 2 A and AA checks on the main page                                        | No violations reported in the tested state                                                                                                                             |
| Boat clearance, docking, page width | Passed 73 scroll positions with standard and reduced motion at 1440 × 900, 1280 × 720, 1024 × 768, 768 × 1024, 390 × 844 and 360 × 700. All 876 samples passed. |
| Native audio fallback | Passed in a phone viewport with Web Audio disabled. Checked playback time, volume, mute, reuse, remembered level and opt-in on reload. |
| Local preview | Verified the 18-second MP4 includes a stereo recording of the Poros audio output. |
| Local sound and spoken tours                                                                 | Decoded all ten narrations. Verified 86 seconds of continuous output, overlapping surf buffers, seven layers, evening mix, guide ducking, mute and visibility handling |

## Original launch checklist from the December 15 demo

The [current priorities](#what-to-do-next) reflect the work completed since this checklist was written.

- Replace the local profile with authentication, protected trip storage, permission-based group sharing and deletion controls. The demo saves data in this browser only.
- Replace price examples and the three-day itinerary preview with live availability, actual routes, reviewed place content, supplier terms and an operational booking workflow.
- Have authorized travel professionals review passport-specific eligibility, official sources and appointment workflows. There is no visa filing or upload in this demo.
- Add a live assistant, consent and support workflows, payment verification, receipts and refunds before offering paid trips.
- Review narration rights or commission final voices, fact-check destination images and stories, and conduct physical-device, cross-browser, assistive-technology and listening tests. Automated Chrome checks used emulated viewports and audio measurements.
- Confirm the customer-facing domain and release process before launch. See [the README](README.md) for local startup and test instructions.
