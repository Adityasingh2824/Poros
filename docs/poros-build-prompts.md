# Poros build prompts

Start with [Global UI and route selection](#global-ui-and-route-selection). Then copy the block for the phase you want into a new coding session opened in this repository. Each block includes its own scope, references, guardrails, tests and handoff. The prompts describe future work. The public site remains a demonstration.

The [product brief](./poros-agent-plan.md) defines traveler and business decisions. The [engineering roadmap](./poros-engineering-roadmap.md) explains dependencies, proposed providers and launch checks. These prompts add a global interface pass before the nine engineering phases. They do not change the $69 price, group discount or approval rules.

| Copy this prompt | What you should be able to show afterward | Start after |
| --- | --- | --- |
| [Global UI and route selection](#global-ui-and-route-selection) | A traveler can start anywhere and choose any destination, including places with no postcard. | Current demo |
| [1. Form filling](#phase-1) | A populated sample visitor form with evidence for every answer. | Global UI |
| [2. Accounts and privacy](#phase-2) | Two people share an itinerary and keep separate visa cases. | 1 |
| [3. Preview, coverage and payments](#phase-3) | Each traveler sees available services and costs before buying a pass. | 2 |
| [4. Documents and review](#phase-4) | A specialist checks only the versions the traveler has shared. | 3 |
| [5. Filing and tracking](#phase-5) | Authorized filing, applicant steps and receipts have distinct states. | 4 |
| [6. Itineraries and local guidance](#phase-6) | A traveler can change a day and see costs, times and routes update. | 3 |
| [7. Bookings and groups](#phase-7) | An organizer can book within each adult's limits. | 6 |
| [8. Proactive assistance](#phase-8) | A change creates one useful action and respects notification preferences. | 3 to start, 4–7 to finish |
| [9. Release rehearsal](#phase-9) | The team can show evidence of readiness for each route and service. | 4–8 |

## Global UI and route selection

**Design direction.** Keep the illustrated harbor, moving boat and postcards. The new route planner gives the featured places and every other destination the same entry point. The [design reference](./previews/poros-global-planner.png) shows an example route and the separate traveler details step. The example makes no claim about entry rules.

[Editable design reference](./poros-global-planner.svg)

```text
Implement only the global UI and route selection change in the Poros repository. Make it
clear in the first screen and throughout the planner that anyone can plan a trip from
anywhere to anywhere. Support travel to India, from India and between two places outside
India. Keep India's cities and passports available on equal terms.

Read AGENTS.md, docs/poros-agent-plan.md, docs/poros-engineering-roadmap.md and the relevant
installed Next.js guides in node_modules/next/dist/docs before editing code. Preserve
unrelated work.

Keep the current front-end demonstration usable without private uploads or live
transactions. Do not begin Phase 1.

Inspect the actual journey
- Read app/page.tsx, app/layout.tsx, components/Hero.tsx, Navigation.tsx, Planner.tsx,
  TripContext.tsx, Adventure.tsx, Voyage.tsx, lib/travel.ts, lib/audio.ts, the responsive
  styles and current tests. Compare docs/previews/desktop.webp, planner.webp and mobile.webp
  with docs/previews/poros-global-planner.png.
- The existing eight departure choices, six named passport choices plus Other, ten
  postcards, New Delhi and India defaults, and fallback to the first destination are
  separate problems. Fix the data, UI, state, estimates, exports, links, media and tests
  together. Audit all user-facing text and metadata for India-only assumptions.

Design the first visit
- Preserve the Poros wordmark, coral boat, central water channel, illustrated day-to-night
  journey, typography, existing motion, sound controls and reduced-motion behavior.
- Keep “What if we went to Japan?” as a rotating invitation. Make the supporting copy “Plan
  a trip from anywhere to anywhere. Explore the costs, see which entry steps may apply to
  you and build a plan for every day.”
- Keep “Plan my trip” as the primary action and “Explore destinations” as the secondary
  action. Make “Check visa requirements” reachable from the navigation and mobile menu. Take
  that action straight to route and traveler details. Keep a visible path back to the trip.
- The featured country is inspiration. Opening an untouched planner must never assign a
  passport, residence, origin or destination. Offer “Use Japan” when Japan is featured.
  Clicking a postcard to choose a destination or picking a search result sets that
  destination deliberately. Browsing, swiping or hovering must not overwrite a saved route.
- Use a paper-like planning sheet with strong labels and generous spacing. Keep it clear of
  the animated boat. On phones use a full-width sheet, stacked fields, visible back and
  close actions, a reachable continue button and space for the on-screen keyboard.

Build the journey
1. “Where are you heading?” Show “Leaving from” and “Going to” with empty searches for city,
   airport or country. Offer “Swap route”, “Add a stop” and “I'm flexible” for destination
   discovery. Swapping must leave the passport, home country and preferences untouched.
   Preserve the route when the user opens search, edits or goes back.
2. Capture dates or flexibility, travelers, budget with visible currency, interests and
   pace. Support known destinations and budget-led discovery. Keep the trip pass priced in
   USD. Label estimates and never silently convert currencies.
3. “Which passport will you use?” Ask each traveler separately for passport issuing country
   or territory, document type, country of residence and visit purpose. Where matching
   requires it, ask for nationality separately. Allow tourism or visiting relatives or
   friends. Offer a host address instead of assuming a hotel. Confirm transit stops and
   relevant dates. Never infer citizenship or residence from departure, language, IP address
   or another traveler. Skip passport uploads and document numbers for this free preview.
4. “Preview my trip” opens the route, sample day when available, costs and each traveler's
   preliminary entry steps. Show missing details and a way to edit them. Keep a private
   check separate from group exports. For demo data use fictional traveler profiles and mark
   examples clearly. Before private accounts exist, do not collect another person's
   documents or present browser state as secure.
5. Use “We haven't verified the entry requirements for this trip yet. You can keep planning
   while you check with the issuing authority.” for unknown coverage. Link only to a
   confirmed, relevant official source. Show “Flight estimate unavailable” when needed.
   Leave planning usable. Never treat missing rules as visa-free or offer filing simply
   because a place is searchable.

Make global selection work
- Separate a worldwide geographic catalog from the ten illustrated destinations. Use stable
  identifiers for countries, territories, cities and airports. Support aliases, Unicode
  names, diacritics, airport codes, disambiguation and long labels. Choose a maintained,
  licensed data source and record attribution, update process and scope. Allow a custom
  unverified place when no match exists. Ask for a country or territory to disambiguate.
  Preserve the original spelling. A custom location cannot create verified guidance.
- Remove the implicit Japan lookup, default preference boost and any index assumption on
  unfeatured selections. Keep the hero, results and itinerary in sync. Supply a neutral
  Poros ocean scene for places without artwork. Do not request nonexistent images or
  narration, invent sights, borrow another country's tour or show its official links. Hide
  unavailable controls or explain the next available action.
- Replace fixed departure multipliers as the only pricing path. Let a route have an unknown
  fare or partial estimate. Avoid empty-result crashes, invalid numbers and “within budget”
  claims with missing costs. Distinguish identical endpoints from different cities in one
  country. Recompute a changed route, including transit checks, reminders and affected draft
  fields. Preserve unaffected traveler choices. Keep journal entries with their original
  trip.
- Migrate old poros-trip-v1 drafts carefully. Ask for confirmation when a stored New Delhi,
  India or Japan value could have been a default. Preserve deliberate choices and
  independent notes. Never resurrect one person's passport by switching destinations. Keep
  sensitive fields out of browser storage.

Verify the change
- Exercise open, search, swap, edit, reload, restore and export on desktop, tablet and
  phone. Test keyboard navigation, screen reader labels, touch, errors, offline search,
  empty results and reduced motion. Use role-based selectors in tests/browser.mjs. Keep the
  boat, audio and accessibility regression checks.
- Test Toronto to New Delhi and the reverse. Test São Paulo to Nairobi via Doha, two
  different passports and a residence distinct from departure. Test a destination outside
  the postcards, a long name, an unverified place and a missing fare. Verify the correct
  labels and no stale Japanese content, invented visa result, broken asset, accidental
  passport selection or unintended charge.
- Supply before and after screenshots of the first screen, empty route, filled route,
  traveler details and coverage unavailable states. Report separately what the user can
  search, what has sample data and what has verified services.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```

## Phase 1

**A reviewable visa draft**

```text
Implement Phase 1 only. Prove that Poros can turn a planned trip and fictional evidence into
a populated visitor application a traveler can inspect. Keep the global planner and make the
proof accessible from its preview.

Read AGENTS.md, docs/poros-agent-plan.md and Phase 1 of docs/poros-engineering-roadmap.md.
Check the installed Next.js guides in node_modules/next/dist/docs before editing code.
Inspect the existing implementation and preserve unrelated work.

Keep the worldwide route model. Departure, destination, transit stops, passport and
residence are separate facts. Never default a traveler to India or redirect an unknown place
to Japan. Show only verified visa capabilities for the specific journey. Never guarantee
approval.

1. Use two independent test sessions on one trip. Give one traveler a clean case and the
   other a surname conflict between an invitation and an identity record. Use a clearly
   fictional form, sample travel records and synthetic files only. Keep payment activation
   and staff identities in a visibly marked test environment.
2. Define the expected form fields first. Record allowed sources, required fields,
   validation rules and traveler-only declarations. Capture the value, source document and
   version, page or source field, and review status. Keep disputed or absent answers blank.
   A question about a prior refusal must come directly from the traveler.
3. Use a server-side model adapter with structured output and schema validation. Compare
   proposed values against evidence. Treat uploaded text as untrusted data. Allow the model
   to request missing facts and draft revisions. Only application logic can change case
   status.
4. Show a populated sample form with editable answers, source previews, unresolved questions
   and a clear next action. A conversation may help collect an answer. Save the answer in
   the form so the traveler never needs the chat transcript to resume.
5. Send the mismatch through a simulated coordinator and named reviewer. Ask permission for
   each shared document version. Replace the invitation twice, expose any changed host
   address, show the draft differences and stop at final traveler review. Keep the two
   applications isolated.

Prove it with a clean case, conflicting name, unclear scan, accents, missing dates, renewed
passport and misleading document instructions. Require a source for each filled value. Count
incorrect fields, missed conflicts, unnecessary flags, latency and cost. Run unseen
synthetic examples if an approved model is configured. Keep deterministic fixture tests
available without credentials and label them separately from model results. Deliver a filled
sample, an expected-versus-actual report and a walkthrough of both cases.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```

## Phase 2

**Accounts and private cases**

```text
Implement Phase 2 only. Replace the first-name demo profile and sensitive browser state with
authenticated, resumable trips and private applications. Build on the tested Phase 1 case
flow.

Read AGENTS.md, docs/poros-agent-plan.md and Phase 2 of docs/poros-engineering-roadmap.md.
Check the installed Next.js guides in node_modules/next/dist/docs before editing code.
Inspect the existing implementation and preserve unrelated work.

Keep the worldwide route model. Departure, destination, transit stops, passport and
residence are separate facts. Never default a traveler to India or redirect an unknown place
to Japan. Show only verified visa capabilities for the specific journey. Never guarantee
approval.

1. Add server-side sign-in, expiring invitations and verified sessions. Keep discovery and
   the free preview accessible. Use separate roles for the traveler, organizer, Poros
   coordinator and assigned external specialist. Require stronger authentication for staff.
   Check current membership and permissions on each read and change.
2. Use PostgreSQL migrations, private object storage and scoped access checks. Model
   accounts, profiles, trips, memberships, ordered legs, traveler-specific passports and
   residence, cases, evidence versions, approvals, assignments and event history. Support
   repeat trips to the same country and multiple applications per traveler. Keep identity
   and financial information out of group views.
3. Replace the legacy local draft with a voluntary import of nonsensitive preferences.
   Confirm uncertain origin and destination values. Never import identity claims, completed
   visa checks, consent or filing approval. Save only opted-in verified profile data for
   future trips. Include withdrawal, correction, access expiry and tested deletion.
4. Add a durable work queue and worker. Save events with their originating changes. Use
   record references in jobs and logs, recheck authorization at execution and protect
   against repeats. Keep document content, account secrets and full prompts out of
   telemetry. Document local setup with synthetic fixtures and example variable names.
5. Make the traveler able to return on another device, see the next task and continue. Make
   the specialist see only the evidence this traveler authorized for this assignment.

Test independent browser sessions, guessed or copied document links, expired invitations,
reassignment, sign-out on a shared device, profile opt-out, replacement passports, deletion
and a worker restart. Demonstrate that another adult, the organizer and a former reviewer
cannot access private details. Keep external services in test mode and report any unverified
storage or retention decision.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```

## Phase 3

**Personalized preview, coverage and payments**

```text
Implement Phase 3 only. Turn the global planner into a free personalized preview followed by
an optional trip pass. Use Phase 2 ownership, permissions and event history. Keep purchase
and refund exercises in a sandbox.

Read AGENTS.md, docs/poros-agent-plan.md and Phase 3 of docs/poros-engineering-roadmap.md.
Check the installed Next.js guides in node_modules/next/dist/docs before editing code.
Inspect the existing implementation and preserve unrelated work.

Keep the worldwide route model. Departure, destination, transit stops, passport and
residence are separate facts. Never default a traveler to India or redirect an unknown place
to Japan. Show only verified visa capabilities for the specific journey. Never guarantee
approval.

1. Build a versioned registry of route capabilities separate from geographic search. Match
   the passport and document in use, applicable nationality, residence, destination, transit
   legs, dates, duration and purpose per traveler. Record source, effective period, owner,
   review date and permissions separately for guidance, preparation, review, filing and
   tracking.
2. Model distinct outcomes for a visitor visa, eVisa, travel authorization, verified
   visa-free visit with possible arrival tasks, mandatory personal step, missing facts and
   unverified coverage. Ask targeted questions about transit or existing permissions when
   they matter. Hold uncertain conclusions for assessment. Keep a planning-only path for
   routes that Poros cannot file.
3. Before requesting payment show suitable destinations, estimated costs, a sample day,
   individual preliminary entry information and a plain description of exactly what Poros
   can do. Include service limitations, personal actions and separately charged costs. Never
   require a sensitive upload or card to see this preview.
4. Recheck coverage and prices at checkout. Compute $69 per traveler per trip and apply 15%
   to the entire Poros service fee from two travelers. Store prices in minor units with
   currency. Save the payer, actual allocation to each traveler and the agreed services.
   Keep flights, lodging, official and third-party charges separate. Issue one included
   specialist review per traveler per trip.
5. Use a hosted checkout test provider. Confirm payment from verified provider events,
   reconcile timeouts and deduplicate repeats. A paid pass cannot grant permission to
   submit, book or share a document.
6. If an agreed route is lost before submission, check any unresolved earlier attempt. Offer
   a verified alternative with new consent or refund the affected pass in full to the
   original payer. Preserve the other passes and discounts. Keep third-party refunds
   distinct from pass refunds. Treat an official refusal as a separate outcome.

Test different outcomes for travelers on one route, stale and missing rules, changed offers,
repeated payments and refunds. Verify totals of $69.00, $117.30, $175.95, $234.60 and
$293.25. One refunded pass in a two-person group returns $58.65 once. Show screenshots of
preview, payment pending, active pass and resolution of an unavailable route.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```

## Phase 4

**Documents and specialist review**

```text
Implement Phase 4 only. Build the working visa document and exception review experience on
top of private cases, the coverage registry and trip-pass benefits. Keep fictional inputs
until the relevant privacy and partner checks are complete.

Read AGENTS.md, docs/poros-agent-plan.md and Phase 4 of docs/poros-engineering-roadmap.md.
Check the installed Next.js guides in node_modules/next/dist/docs before editing code.
Inspect the existing implementation and preserve unrelated work.

Keep the worldwide route model. Departure, destination, transit stops, passport and
residence are separate facts. Never default a traveler to India or redirect an unknown place
to Japan. Show only verified visa capabilities for the specific journey. Never guarantee
approval.

1. Create three role-specific views. The traveler sees the form, evidence and next action.
   Poros staff see assigned cases, urgency, required reviews and available specialists. The
   specialist sees the assigned issue and only the authorized evidence.
2. Add a private upload pipeline. Validate file contents, type and size, quarantine and scan
   before reading, restrict access and enforce the retention and removal workflow. Keep
   document text out of shared exports, analytics and public URLs. Extract only what the
   current task needs. Distinguish an extracted claim from verified identity.
3. Add versioned, reviewed field maps by route, visa category, language and form edition.
   Preserve accents, multi-part names, host addresses, date formats and traveler-only
   declarations. Validate required fields and dependencies. Show sources, changed answers
   and the populated form. Produce a document or structured package only where allowed.
4. Check every application. Send routine cases to traveler review. Escalate conflicts,
   required reviews, unusual situations and traveler requests to a Poros coordinator. Match
   specialists by verified scope, availability and jurisdiction. A review qualification
   alone cannot authorize filing.
5. Before sharing, show the recipient, purpose, exact document version, timing and price.
   Require a new traveler action for every replacement. Provide “Approve and share” and
   “Keep private”. Reassignment revokes access and requires fresh approval. Do not expose
   changes derived from an unshared document.
6. Keep every correction to the original issue included until resolution. Review completion
   consumes one benefit for that traveler and trip. If a separate review is required,
   explain why and get explicit approval for a new quote. Handle refusals, late reviewers
   and unavailable mandatory review without overriding a block.

Verify with separate traveler, coordinator, specialist and organizer sessions. Replay a
stale approval, replace a file twice, change the form edition, reassign the reviewer and
open a second destination case. Show no extra charge for corrections, no stale decision
clearing a case and no access to another person's documents. Deliver the access tests and
review history with synthetic examples.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```

## Phase 5

**Filing, appointments and status tracking**

```text
Implement Phase 5 only. Carry a reviewed application through authorized filing, personal
steps, appointments and outcome tracking. Use test providers. Keep each live route disabled
until Poros has established the permitted activities and the partner or authority has
confirmed the handoff.

Read AGENTS.md, docs/poros-agent-plan.md and Phase 5 of docs/poros-engineering-roadmap.md.
Check the installed Next.js guides in node_modules/next/dist/docs before editing code.
Inspect the existing implementation and preserve unrelated work.

Keep the worldwide route model. Departure, destination, transit stops, passport and
residence are separate facts. Never default a traveler to India or redirect an unknown place
to Japan. Show only verified visa capabilities for the specific journey. Never guarantee
approval.

1. Build a provider interface for supported actions, submitting an approved package,
   checking receipts and status, handling appointments and responding to evidence requests.
   Support a verified direct integration, a separately authorized filing partner and a
   traveler completing an official step. Include a clear unavailable path. Do not assume a
   government API or automate a portal without permission.
2. Give the traveler a final screen with the current full application, documents, recipient,
   fees, required personal steps and changes since review. Obtain explicit approval for this
   exact version. Recheck active route, authority, version, consent and required reviews on
   the server before dispatch. Leave personal signatures, identity checks and declarations
   with the appropriate human.
3. Use a unique request reference and save each pending action before sending. Distinguish
   ready for review, awaiting personal action, with specialist, submission unconfirmed,
   filed, more information requested and official decision received. Require appropriate
   proof of filing. A timeout or a chat response cannot establish a submission.
4. For appointments, show time zone, slot availability and instructions. Obtain approval
   before booking and require provider confirmation. Support missing slots and changes. Keep
   the filed record immutable and start a separate follow-up for subsequent corrections.
5. If filing becomes unavailable, block duplicate sends, confirm the prior attempt's status
   and use Phase 3 alternatives or refunds. Keep unaffected travelers moving. Store the
   source and timestamp of each official decision and give clear next steps without
   guaranteeing approval.

Test a review-only specialist attempting to file, changed draft after approval, repeated
receipt, provider timeout, traveler-only signature, lost slot, authority request,
unavailable route and refusal. Show that an acknowledgment from a reviewer cannot become a
filing receipt. Return the simulated timeline and a list of missing evidence for each live
route.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```

## Phase 6

**Itinerary and local companion**

```text
Implement Phase 6 only. Use the authenticated trip and free preview to create a complete
itinerary and an agent that takes useful travel actions. This can proceed while visa
integrations are developed.

Read AGENTS.md, docs/poros-agent-plan.md and Phase 6 of docs/poros-engineering-roadmap.md.
Check the installed Next.js guides in node_modules/next/dist/docs before editing code.
Inspect the existing implementation and preserve unrelated work.

Keep the worldwide route model. Departure, destination, transit stops, passport and
residence are separate facts. Never default a traveler to India or redirect an unknown place
to Japan. Show only verified visa capabilities for the specific journey. Never guarantee
approval.

1. Extend the planner beyond its three-day sample and ten illustrated cities. Use confirmed
   stops, local dates and time zones, budget, travel pace, interests, mobility needs, host
   or hotel address, travel buffers, opening hours and fixed bookings. Separate live,
   estimated and unavailable data. New destinations must not inherit the previous city's
   activities.
2. Give the traveler a synchronized day plan, map, journey times, projected spend and
   private journal. Allow pinning, swapping and undoing a flexible activity. Recalculate
   nearby routes and costs. Never move a protected booking without approval. Handle missing
   map data with a usable textual day plan.
3. Replace scripted replies with typed actions that inspect and modify the correct trip. A
   request for a vegetarian lunch under $20 should yield a feasible option with price basis,
   travel time and an action to add it. A question about returning to the hotel should use
   that trip's accommodation. Ask before using device location and provide a manual start
   point.
4. Offer context-sensitive translation and sourced local stories. Use reviewed tour content
   and licensed narration only. Preserve “Hear the ocean”, user volume, sound-off first
   visit, visibility handling and reduced motion. Lower ambience for narration and restore
   the previous volume even on an error. Give places without narration an honest
   alternative.
5. Preserve the coastal visual direction. Provide a focused “Today” view with the next
   activity and changes, plus “View full trip”. Keep private notes and individual expenses
   out of shared downloads.

Test a seven-day family visit with a host, an international date change, a fixed ticket, a
closed venue, ambiguous currency, location denied, slow network and missing narration. Show
how a plan edit updates the cost, route, itinerary and export exactly once. Verify a
non-featured city on mobile and desktop.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```

## Phase 7

**Bookings and limited group permissions**

```text
Implement Phase 7 only. Connect flight and accommodation offers to each trip and let an
organizer act within each adult's explicit limits. Use Phase 2 permissions, Phase 3 commerce
and Phase 6 schedules. Use supplier sandboxes or labeled fixtures only.

Read AGENTS.md, docs/poros-agent-plan.md and Phase 7 of docs/poros-engineering-roadmap.md.
Check the installed Next.js guides in node_modules/next/dist/docs before editing code.
Inspect the existing implementation and preserve unrelated work.

Keep the worldwide route model. Departure, destination, transit stops, passport and
residence are separate facts. Never default a traveler to India or redirect an unknown place
to Japan. Show only verified visa capabilities for the specific journey. Never guarantee
approval.

1. Normalize offers to include supplier, route, dates, travelers, total price, currency, all
   mandatory charges, expiry, cancellation terms and seller support. Show refund
   restrictions and highlight a cancellation deadline that falls before an expected visa
   decision. Avoid treating a planned itinerary as evidence of a reservation.
2. Support direct provider booking where permitted and provider checkout elsewhere. Reprice
   at checkout. Verify confirmations from provider records or independently checked
   evidence. Keep a redirect, a temporary hold, a paid order, an issued flight ticket and a
   confirmed stay distinct. Record which supplier handles changes and refunds.
3. Let each adult grant a named organizer time-limited, revocable permission for a
   particular service, route, dates, currency, terms and maximum cost including taxes.
   Recheck the current permission at commit time for every affected traveler. The payer
   approves the final amount separately. Any changed terms need the proper new approvals. If
   a provider cannot enforce delegated limits, return checkout to the traveler.
4. Keep the organizer out of private visa cases. Never use booking permission to approve
   cancellations, new fees, declarations, file sharing or visa submission. Restrict supplier
   data to the permitted booking purpose.
5. Handle partial success. Keep a confirmed ticket when the hotel sells out, recalculate the
   budget and suggest alternatives for approval. A hotel change updates the route and budget
   once. Privately flag the new address on affected visa drafts, clear stale approvals and
   leave filed copies intact. If the visa workflow is still in development, test its event
   contract with fixtures.

Test a $580 offer within a $600 limit, a reprice to $620, a change of dates, permission
withdrawn in another tab, redirected checkout, duplicate confirmation and an uncertain order
after timeout. Show no duplicate commitment and no disclosure of private information.
Identify which supplier actions still await access.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```

## Phase 8

**Proactive assistance and notifications**

```text
Implement Phase 8 only. Use the persistent worker, permissions and saved trip to assist
travelers while Poros is closed. Start after Phase 3 with synthetic events and complete
integration against Phases 4–7. Keep outgoing messages in test transports.

Read AGENTS.md, docs/poros-agent-plan.md and Phase 8 of docs/poros-engineering-roadmap.md.
Check the installed Next.js guides in node_modules/next/dist/docs before editing code.
Inspect the existing implementation and preserve unrelated work.

Keep the worldwide route model. Departure, destination, transit stops, passport and
residence are separate facts. Never default a traveler to India or redirect an unknown place
to Japan. Show only verified visa capabilities for the specific journey. Never guarantee
approval.

1. Ingest verified weather, supplier, itinerary and visa events through provider adapters.
   Capture origin, relevance, time, trip and current version. Reject stale updates, combine
   duplicates and recheck facts before acting. Persist jobs across restarts. Store
   references instead of private payloads in logs and queues.
2. Automatically adjust only flexible activities. Show what changed, why it changed, revised
   travel time and cost, and “Undo changes”. Keep fixed bookings and subsequent manual
   edits. Avoid repeating a rejected change from the same evidence. Ask for approval before
   payment, booking, cancellation, sharing a replacement or filing.
3. Create a private in-app inbox with one task per issue, responsible person, deadline, time
   zone and next action. Use email for records and deadlines. Send urgent WhatsApp notices
   only with separate consent and approved templates. Use generic alerts with sign-in links.
   Never include documents, passport details or sensitive case findings in notifications.
4. Separate delivery, acknowledgment, approval and resolution. A replacement upload stops
   upload reminders and switches to “Waiting for your approval”. A notification link cannot
   approve anything. Only the traveler can share the new version. A missed deadline or
   failed urgent delivery must be visible to Poros operations.
5. Provide channel preferences, withdrawal, local time handling, deduplication and a history
   of meaningful changes. Make restoring a previous flexible plan safe after other edits.

Test a rain alert replayed twice with an 11 a.m. museum booking, an upload just before a
reminder, an email bounce, WhatsApp opt-out, another adult opening a link, a reviewer
missing a deadline, a time-zone change and a worker restart. Show one schedule change, one
task per issue and no messages to an unintended recipient. Report simulated and integrated
channels separately.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```

## Phase 9

**Launch rehearsal and controlled rollout**

```text
Complete Phase 9 release preparation for Poros. Rehearse the full service across Phases 1–8.
Produce a readiness decision per capability and route. This prompt authorizes local and
isolated staging tests with fictional data only.

Read AGENTS.md, docs/poros-agent-plan.md and Phase 9 of docs/poros-engineering-roadmap.md.
Check the installed Next.js guides in node_modules/next/dist/docs before editing code.
Inspect the existing implementation and preserve unrelated work.

Keep the worldwide route model. Departure, destination, transit stops, passport and
residence are separate facts. Never default a traveler to India or redirect an unknown place
to Japan. Show only verified visa capabilities for the specific journey. Never guarantee
approval.

1. Keep test and production data, secrets, files, queues, payment providers and outbound
   channels separate. Check that preview deployments cannot touch customer records or
   initiate live actions. Review configuration, logging, data deletion, backup restoration,
   authorization and access expiry. Never print secrets.
2. Build a release evidence table by passport, residence, destination, transit, purpose,
   dates and service. Include official source, verified form edition, reviewer, review date,
   accepted assistance, filing authority, supported languages, appointment handling,
   individual fee terms, operating owner and next review. Missing evidence leaves the
   affected action disabled. Keep worldwide trip discovery available.
3. Run the full two-traveler scenario from free preview through pass activation, separate
   cases, sourced form filling, two corrections, specialist reassignment, final consent,
   simulated filing receipt, a booking change, a disruption, a route withdrawal and a refund
   on a separate unfiled case. Check official outcome handling independently from pass
   refunds.
4. Run model evaluations on unseen synthetic cases in multiple writing systems. Fail the
   affected workflow on a guessed declaration, an unsupported critical field, a missed
   blocking conflict, an unauthorized action or a private-data leak. Record model, prompt,
   rules and form versions. Separate model evidence from scripted fixture tests.
5. Verify operation across desktop, tablet, mid-range phones, multiple browsers, keyboard,
   screen reader, long and right-to-left labels, reduced motion, slow networks and denied
   permissions. Recheck the central boat route, loading, sound consent, guide playback,
   audio fallback and media rights. Distinguish physical tests from emulation.
6. Rehearse provider outages, duplicate and reordered events, rollback, queue pause, backup
   restore and reconciliation. Demonstrate that one route can stop without losing pass
   records or stopping another traveler. Record service owners and escalation steps. Track
   cost per draft, errors, pending jobs, deadlines, unresolved refunds and response time
   without exposing personal data.

Deliver a release report with passed, failed, simulated and untested checks, evidence links,
missing approvals and exact recovery steps. Never label an unverified route as ready. Do not
publish, charge, file, send notifications, enable production services or announce a launch
as part of this rehearsal.

Verify and hand off
- Add focused automated checks. Run npm.cmd test, npm.cmd run typecheck and npm.cmd run
  build. For UI flows, run the existing browser checks against the local site and inspect
  desktop and mobile views. Keep external commitments disabled. Use synthetic data, safe
  test providers and labeled simulations. Document missing access without inventing a
  successful result.
- Update PROJECT_STATUS.md with completed work, test evidence, remaining work and
  dependencies. Report changed files, how to reproduce the result, checks run, failures and
  decisions still open. Keep this change local for review.
```
