# Poros engineering roadmap

**Start with the [global planner prompt](./poros-build-prompts.md#global-ui-and-route-selection).** Separate worldwide route selection from the ten featured postcards. Remove assumed origins and passports. Keep every existing city selectable and make the destination, transit stops and each person's travel details independent. This UI change precedes the nine engineering phases.

**The first engineering milestone is a filled visa application that the traveler can inspect.** Use two fictional travelers to prove that the agent can prepare a form, identify a conflict, obtain permission to share a correction and resume the right case. Keep every external transaction disabled.

The [product brief](./poros-agent-plan.md) records the agreed scope and commercial terms. This roadmap proposes a delivery sequence, engineering choices and acceptance tests. The [existing site](../PROJECT_STATUS.md) is still a front-end demonstration. Partner discussions are underway. No provider or filing authority is assumed.

[All ten prompts](./poros-build-prompts.md) / [Delivery sequence](#delivery-sequence) / [Technology choices](#technology-choices) / [Phase details](#phase-details) / [Release tests](#release-tests) / [Launch decisions](#launch-decisions)

## Delivery sequence

![Nine phases. Prove form filling, establish private trips, then deliver previews and passes. Visa processing, travel planning and alerts can then progress together before release testing.](./previews/poros-delivery-map.png)

[Editable delivery map](./poros-delivery-map.svg)

The numbers identify milestones. After the shared work, the visa team can build phases 4 and 5 while the travel team builds phases 6 and 7. Phase 8 connects both to the traveler's inbox. Agree on event formats in phase 2 so each team can test with fictional events before the other features are ready.

| Phase and outcome | Depends on | Suggested lead | Engineering effort |
| --- | --- | --- | --- |
| [1. A reviewable visa draft](#phase-1) | Global planner and fictional documents | AI engineer with a visa specialist | 2–3 weeks |
| [2. Private trips and cases](#phase-2) | The draft and permission flow from 1 | Platform engineer | 5–8 weeks |
| [3. Personalized preview and trip pass](#phase-3) | Accounts, trip ownership and event history from 2 | Product engineer with payments support | 4–7 weeks |
| [4. Documents and specialist review](#phase-4) | 1–3, including pass benefits | Visa engineer with Poros operations | 6–9 weeks |
| [5. Filing through the official decision](#phase-5) | 4 and an approved route for any live handoff | Integration engineer with visa operations | 6–10 weeks |
| [6. Daily itinerary and local guidance](#phase-6) | Trip data and preview from 2–3 | Travel product engineer | 4–7 weeks |
| [7. Bookings and group controls](#phase-7) | Permissions, payment records and itinerary from 2, 3 and 6 | Integrations engineer | 5–9 weeks |
| [8. Proactive assistance and notifications](#phase-8) | 2–3 to start, events from 4–7 to finish | Platform engineer with support operations | 3–6 weeks |
| [9. Launch rehearsal and rollout](#phase-9) | 4–8 and readiness evidence for each enabled service | Release lead with operations and QA | 4–7 weeks |

**Planning estimate.** The rows total 39–66 engineer-weeks. One engineer-week means one engineer working for one week. This is an initial sizing estimate for the shared product, one tested filing integration, one flight provider, one stay provider and the three notification channels. It assumes an experienced TypeScript team with access to design, testing and specialist review. The leads are roles that can overlap.

Size the global UI change separately once the place catalog and coverage are known. Allow separately for provider access, policy review, translations, operational staffing and additional country forms. A worldwide launch date depends on those checks. Re-estimate after the first draft test and the first partner rehearsal using measured effort per form and integration.

**Begin partner validation alongside phase 1.** Poros operations should collect the [launch evidence](#launch-decisions) while engineering builds against test data. Preserve the global product scope. The first test case exercises the design and sets no geographic limit.

## Technology choices

Keep one TypeScript codebase with separate modules for trips, cases, commerce and notifications. Run the website and a background worker as two processes. This lets a case wait for a traveler, a specialist or an authority without keeping a browser session open.

| Area | Proposed choice | Why it fits Poros |
| --- | --- | --- |
| Web application | Retain Next.js 16 App Router, React 19, TypeScript and Vercel. Use [Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers) and a [server data access layer](https://nextjs.org/docs/app/guides/data-security). | Preserve the [illustrated homepage](../app/page.tsx) and its Web Audio experience. Check identity and access close to the data. Send each screen only what its viewer needs. |
| Identity and storage | Evaluate [Supabase Auth](https://supabase.com/docs/guides/auth/server-side/nextjs), PostgreSQL with [row access policies](https://supabase.com/docs/guides/database/postgres/row-level-security), SQL migrations and [private file storage](https://supabase.com/docs/guides/storage/buckets/fundamentals). | Keep cases and payments transactional. Enforce ownership in both the application and database. Keep uploads separate from the public artwork. Approve hosting regions and retention terms first. |
| Background jobs | Use [Supabase Queues](https://supabase.com/docs/guides/queues) with a Node.js worker, initially targeting a [Render background worker](https://render.com/docs/background-workers) in an approved region. | Persist extraction, deadline, status and refund jobs. Queue record identifiers only. The worker adds a deployment to operate, so start with one process and measure queue age before scaling. |
| AI and forms | Evaluate the OpenAI Responses API with [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and [function calling](https://developers.openai.com/api/docs/guides/function-calling). Validate the returned fields in TypeScript with Zod. | The agent can propose values and request tools. Poros validates sources, permissions and business rules. A correctly shaped answer can still be wrong. Compare models on the same fictional cases before choosing a version. |
| Payments | Test [Stripe hosted Checkout](https://docs.stripe.com/checkout/quickstart), [signed event handling](https://docs.stripe.com/webhooks) and [refunds](https://docs.stripe.com/refunds), subject to merchant eligibility. | Keep card entry with the provider and track the amount paid for each pass. A browser redirect alone cannot activate a pass. |
| Travel suppliers | Evaluate [Duffel](https://duffel.com/docs/guides/holding-orders-and-paying-later) for flights and Booking.com for [checkout links](https://developers.booking.com/demand/docs/development-guide/application-flows/search-look-redirect) or [direct orders](https://developers.booking.com/demand/docs/orders-api/order-preview-create). | Each integration must identify the seller, support owner and evidence of confirmation. Keep a common offer format so availability can vary by market. |
| Alerts | Store the inbox in PostgreSQL. Evaluate [Resend delivery events](https://resend.com/docs/webhooks/event-types) and WhatsApp Business under its [messaging policy](https://business.whatsapp.com/policy). | One private task can have several delivery attempts. The traveler signs in to act. |
| Quality | Extend the existing Node tests, Playwright browser checks and axe accessibility checks. Add database access tests, model evaluations and provider simulations in continuous integration. | Compare changes against known outcomes, preserve the landing page and catch regressions before any external action. |

**Tradeoff.** A shared database simplifies changes that must succeed together, such as saving a document version and invalidating an approval. It also concentrates sensitive records. Use narrowly scoped database roles, private storage and separate environments. Keep administrative credentials out of browsers. If a provider cannot meet a market's processing requirements, disable that capability there until a reviewed alternative is available.

### What the agent can change

| Action | Required inputs | Result or reason to pause |
| --- | --- | --- |
| Check the trip | Passport country, residence, route including transit, dates, purpose and current reviewed rules | Return the applicable document path, cited source and available service. Ask for missing context. Refer stale or conflicting rules to operations. |
| Fill a draft | Form edition, permitted field list, evidence versions and traveler answers | Return each value with its source and location. Flag unsupported fields, unresolved conflicts and personal declarations. Never invent an answer. |
| Share a correction | Active assignment, traveler approval, exact document version, named recipient and purpose | Grant only the approved access. A changed file or reviewer requires new permission. |
| File, book or refund | Current case or offer, correct actor, required reviews and approvals, a unique operation reference and an enabled provider | Record a pending operation before dispatch. Confirm only from provider evidence. Resolve a timeout before any retry. |
| Adapt the trip | A verified change, current schedule, fixed reservations and remaining budget | Update flexible items, show the difference and offer undo. Ask before any commitment. |

### Records the service needs

- **Trip and people.** Keep the itinerary, members, spending and delegated booking limits on the trip. Store each adult's profile, opt-in choices and application history separately. Membership alone grants no access to visa evidence.
- **Requirements and evidence.** Record source URL, reviewer, effective dates, next check, form edition and route permissions. Link every answer to its source document version and page, traveler response or confirmed reservation. Track the person who confirmed each correction.
- **Case and approvals.** Save application versions, document requests, specialist assignments, findings, consent, approval, submission evidence and official updates. Preserve what was filed. An edit creates a new draft and clears affected approvals.
- **Commercial records.** Freeze the service offered, price in integer minor units, currency, payer and allocation per traveler. Track included reviews, costs, bookings and refunds separately. Keep private reasons out of the group total.
- **Work history.** Save the action, actor, time, case or trip version and source reference. Save pending jobs alongside the change that created them. Deduplicate by business operation as well as provider event ID. Use reference numbers in logs and exclude raw documents, payment details and prompts.

## Phase details

### Phase 1

**Prove form filling on a fictional two-person trip.** The [current checklist](../components/Planner.tsx#L692) records completed tasks. This milestone should produce an actual populated sample form and a list of questions the agent could not resolve.

1. Start from the planner's existing dates, budget, group size and preferences. Add a test-only journey with two fictional adults, a clearly marked sample visitor form, a fictional invitation and synthetic identity details. Allow only supplied test files. Use simulated pass activation and reviewer identities.
2. Prepare the expected answers and exceptions before running the model. Include missing dates, a misleading instruction inside a document, an unclear scan, names with accents, a renewed passport and a conflicting surname.
3. Fill permitted fields in a preview of the sample form. For each entry show the source and allow correction. Ask only for missing or disputed information. Use a separate test session for the second traveler.
4. Show the surname mismatch to a simulated coordinator. Approve sharing with a named reviewer, request a corrected invitation, obtain fresh consent and compare the revised draft. Stop at traveler review. Disable external filing, payments, bookings and messages.

**Example of the field review**

| Field | Fictional evidence | Draft behavior |
| --- | --- | --- |
| Arrival | Trip dates show 12 May | Pre-fill from the trip and identify the source. |
| Family name | Identity record says “Mehra” and invitation says “Mehraa” | Show both spellings. Keep the issue open until corrected. |
| Previous refusal declaration | No answer supplied | Leave unanswered and ask the traveler directly. |
| Host address | A replacement invitation changes the street number | Show the address change as well as the corrected surname. Ask for confirmation. |

**Pass when** the clean case reaches a reviewable draft, the conflicting case pauses, both stay private and each filled answer points to evidence. Replacing the invitation twice requires two separate sharing approvals. Run a model against unseen synthetic examples as well as recorded responses. If only recorded responses are available, report the workflow as tested and the model as unevaluated.

**Evidence to keep.** A sample populated form, expected and actual answers by field, missed issues, false alerts, review time, model cost, elapsed time and a recording of the two sessions. Document which fields still need manual entry.

### Phase 2

**Make trips private and resumable.** Replace the [local demo account](../components/Planner.tsx#L466) and [browser storage](../components/TripContext.tsx#L90) as the source of account and case records. Keep sound preferences and non-sensitive display settings on the device.

- Add verified sign-in, expiring invitations, separate trips and one case per traveler per application. Keep the free preview available before payment. Offer to import selected non-sensitive draft details after sign-in. Discard demo checklist progress, identity claims and approvals during import.
- Add separate traveler, coordinator and specialist access. Require stronger sign-in for staff and specialists. Make the server check ownership, role, assignment, version and consent for every private read or change.
- Add profile opt-in, correction, withdrawal, expiry and deletion jobs. Use private storage and a protected download path that rechecks current access. Test with fictional files until the data handling review is complete.
- Define events for a changed draft, a pending approval, a confirmed booking and a deadline. Run the first worker with duplicate detection, limited retries and a visible queue of unresolved jobs for operators.

**Pass when** two accounts on one trip can resume independently on another device. A copied document link, expired invitation, revoked reviewer and a group download expose no private evidence. A second trip inherits only permitted profile data. A worker restart loses no pending task and creates no duplicate.

### Phase 3

**Turn the free preview into the paid trip.** Reuse the [pricing calculation](../lib/travel.ts#L203) and the [summary screen](../components/Planner.tsx#L417). Calculate the authoritative quote on the server. Use test payments until the release checks pass.

- Model the traveler's passport, residence, transit, dates and purpose independently of the destination postcards. Record permissions to explain requirements, prepare a draft, arrange review, file and obtain status separately. A tourist visa, family visit, electronic authorization, visa-free visit and unresolved case must lead to different tasks.
- Show destination options, a sample day, costs and preliminary requirements. Separate available assistance from unknown details. Recheck the offer before checkout. Never sell a filing service for an unverified route.
- Save the accepted offer and each traveler's price. Verify the payment provider's notification and reconcile delayed or duplicate events before opening paid tools. Keep pass activation, document sharing and filing approval independent.
- If an agreed service falls through before filing, offer an alternative with fresh consent or a full refund of the affected pass. Record government and partner charges separately.

**Pass when** a preview requires no payment or passport upload, a changed offer asks for fresh approval and repeated confirmation creates one purchase. Two passes cost $117.30. Refunding one returns $58.65 once, preserves the companion's benefits and keeps existing reservations in place.

### Phase 4

**Prepare applications and resolve exceptions.** Expand the sample form into a library of reviewed form editions. Give travelers a working draft, Poros staff a case queue and verified specialists a restricted review screen.

- Validate file types, sizes and contents. Quarantine uploads for scanning before extracting text or processing images. Request a clearer copy when needed. Keep raw files out of analytics, support tickets and general search. Use the [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) to review the design.
- Compare local text extraction with approved document processing on the fictional examples. Pass only the fields or pages needed for the task. Store evidence locations and unresolved questions. Keep claims read from a file distinct from verified identity.
- Map evidence into the relevant form version. Validate dates, names, required fields and dependencies. Show an editable preview and, where permitted, a populated document or structured filing package. Leave personal signatures and declarations to the traveler.
- Run checks on every draft. Let routine cases proceed to traveler review. Route unresolved issues, mandatory professional review and requests for help to a Poros coordinator. Show the chosen specialist, scope, deadline, price and evidence before sharing.
- Keep one review per traveler per trip open through all corrections to the original issue. Request permission for each replacement. A new assignment ends the former reviewer's access. Quote a separate review before charging.

**Pass when** the [specialist correction scenario](./poros-agent-plan.md#sharing-a-replacement-document) works across independent accounts. Replay a late answer from a replaced reviewer and change the form edition during a review. Neither can clear the latest draft. A second application cannot use another traveler's review.

### Phase 5

**Coordinate authorized filing, appointments and tracking.** Start with partner test systems or supervised simulations. Enable a live path only after Poros has verified the exact work that path permits.

| Available route | Agent behavior | Evidence required |
| --- | --- | --- |
| Approved direct integration | Present a final preview, confirm the recipient, fees and version, then send the approved package through the permitted connection. | Filing acknowledgment tied to the exact case and version. |
| Authorized filing specialist | Release only the approved package to the named partner and follow up on their deadline. | Separate partner receipt and filing reference. Assignment alone means “With specialist.” |
| Personal action required | Prepare permitted material, explain the next step and direct the traveler to the official service. Let them resume with evidence. | Verified confirmation or a clear status that confirmation is still needed. |
| Service unavailable or rules uncertain | Pause the affected step, notify the coordinator and explain available alternatives. Apply the agreed refund policy where applicable. | A recorded resolution with the traveler's choice. |

Offer appointments when supported and confirm the selected slot before booking. Capture the time zone, preparation list and appointment reference. Track requests for evidence, responses and the official decision separately. Acknowledge a filed case only from appropriate evidence. Use an official outcome to explain next steps without predicting approval.

**Pass when** a provider timeout leaves one unresolved request, a repeated receipt creates one filing record, a lost appointment offers new options and a request for more information reopens the correct task. A changed draft requires fresh approval. A reviewer without filing authority cannot submit. An unavailable route exercises both the alternative and refund paths.

### Phase 6

**Build a useful day plan and local companion.** Replace the [three-day sample](../lib/travel.ts#L354) and [scripted responses](../components/Adventure.tsx#L373) with actions on the saved trip. Keep the itinerary, map, journal, expenses and audio controls familiar.

- Build each day from dates, budget, pace, interests, accessibility preferences, accommodation and fixed bookings. Use reviewed place records, routing, local time, opening hours and travel buffers. Mark estimates and show any gaps. Let a family visitor start from their host's location.
- Generate alternatives for activities, transport and meals. Let travelers pin stops, replace a flexible activity and see cost, route and time changes before accepting. Keep personal notes and spending details outside group downloads.
- Make a question lead to a useful action. A request for a vegetarian lunch under $20 should return a feasible stop with a source, show its impact on the day and let the traveler add it. Offer translation and sourced local stories. Ask before using device location.
- Use reviewed tour scripts and cleared narration rights. Lower ocean volume during playback and restore the user's prior setting on finish, pause or error. Preserve the silent first visit, reduced motion and keyboard navigation.

**Pass when** a seven-day trip has usable days beyond the demo limit, a replacement respects a fixed booking and the map and budget agree. Unknown hours or stale prices are labeled. The guest can decline location access and still request directions from a chosen starting point.

### Phase 7

**Connect flights, accommodation and group bookings.** Use one offer format with supplier, price, currency, travelers, restrictions, expiry, cancellation deadline and support contact. Keep each reservation's status independent.

- Combine direct booking and provider checkout on one trip. Reprice before purchase, verify the payer and check the organizer's current authority for each affected traveler. A permission to book cannot authorize a cancellation or visa action.
- If an outside checkout cannot honor delegated limits, return control to the traveler. Check provider notifications or supplied confirmations before recording a booking. Keep holds, ticket issuance and hotel confirmation distinct.
- Reconcile partial success. If the flight is confirmed but the hotel sells out, preserve the flight, recalculate the remaining budget and offer replacement stays. Ask before booking again.
- On a confirmed hotel change, update the itinerary and flag the new address privately on relevant draft forms. Invalidate affected approvals. For a filed application, preserve the submitted copy and check how a change may be reported.

**Pass when** a $580 offer fits a $600 authorization and a $620 reprice stops checkout. Revocation in another tab blocks purchase. Replaying a hotel confirmation twice changes the budget once. A pending provider order cannot trigger a duplicate booking.

### Phase 8

**Help travelers even when the website is closed.** Begin with saved tasks and scheduled reminders. Connect booking, weather, visa and itinerary events as the other teams deliver them.

- Receive verified updates or check authorized sources on schedule. Record source, time and affected trip. Recheck current facts before acting. Ignore repeated events and mark older information stale.
- Let the agent move only flexible activities, recalculate routes and budget, explain the change and offer undo. Preserve fixed items and later manual edits. If the conflict requires payment, a cancellation or a new commitment, present choices.
- Keep one private inbox task per issue. Send email records and opt-in WhatsApp alerts with minimal information. Recheck consent, deadline, local time and current task status before sending. Link to a signed-in action. Route time-sensitive delivery failures to Poros staff.
- Track missed reviews and unavailable specialists in the operations queue. Inform the traveler when a delay matters. An alert is never evidence of consent or task completion.

**Pass when** replaying a rain alert preserves the 11 a.m. museum ticket and produces one reversible schedule change. A replacement upload stops upload reminders and asks the traveler to approve sharing. Simulate a bounced email, an opted-out phone, a time-zone change and a delayed partner response.

### Phase 9

**Rehearse the service before enabling live actions.** Use separate development, staging and production accounts, storage, queues, secrets and provider settings. Keep preview deployments on fictional data and test providers.

1. Rehearse the full two-person journey with a coordinator and specialist. Include a document correction, an expired approval, a supplier timeout, a hotel change and a lost filing route. Keep evidence of the outcome after every handoff.
2. Resolve the [launch decisions](#launch-decisions) for each capability being offered. Use controls by route and provider so Poros can pause one failing service without losing access to existing trips.
3. Check accessibility and performance on physical phones, tablet and desktop, in more than one browser. Recheck boat clearance, native scrolling, sound, document previews and keyboard approvals. Verify image and narration rights before commercial use.
4. Practice stopping a queue, restoring a backup and returning to an earlier release. Reconcile pending external actions before restarting. Keep existing case histories and private support available during recovery.
5. With the necessary agreements and separate operating authorization, enable verified services under supervision. Compare Poros records with provider receipts. Expand availability only where the same checks pass. Keep global discovery and honest service availability visible.

**Pass when** the team can demonstrate the [release tests](#release-tests), identify an owner for every unresolved external action, suspend a failing connection and restore service without duplicate submissions or charges. Record which markets and services are active, restricted or pending.

## Release tests

Use the [existing test commands](../README.md#checks) for the public experience. Extend the [unit tests](../tests/trip.test.mjs) and [browser journey](../tests/browser.mjs#L105). Replace fixed March 2028 dates in future tests with a controlled clock so date checks remain repeatable.

| Test suite | What to measure | Proposed condition for release |
| --- | --- | --- |
| Form evaluation | Correct fields, missing data, source accuracy, missed conflicts and unnecessary escalations by form edition and language | Every populated field in the test set has valid evidence. Any wrong critical identity field, guessed declaration or missed blocking conflict stops release for the affected form. |
| Approval and privacy | Separate sessions, stale versions, replacement reviewers, group exports, notifications, logs, deletion and consent withdrawal | No unauthorized disclosure or consequential action in the test set. Keep critical tests mandatory for every model or permission change. |
| Model behavior | Run unseen examples, refusals, damaged scans, unavailable tools and misleading instructions embedded in files. Record model, prompt, form and rule versions. | Failures produce a safe pause or human task. A model response cannot grant permission, override policy or invent confirmation. |
| Reliability | Repeat, delay and reorder notifications. Interrupt the worker after provider acceptance and before saving the receipt. | One external effect and one internal result, or a pending case for reconciliation. No blind second attempt. |
| Money | Compare the quote, provider record and shared budget for one to five travelers, partial refunds and mixed bookings. | Pass totals remain $69.00, $117.30, $175.95, $234.60 and $293.25. No duplicate charge or discount. |
| Experience | Check page speed, preview latency, keyboard and screen reader flow, reduced motion, mobile gestures and sound controls. | No blocked primary task. Compare the public site with the existing visual and audio baselines and investigate regressions. |

**Operating measures.** Track cost per completed draft, time to a usable preview, traveler corrections, abandoned forms, oldest pending job, unresolved submissions, missed deadlines, unconfirmed refunds and cases awaiting a specialist. Set alert thresholds from rehearsals and contracted response times. Use aggregate measurements without passport details or full conversations.

**When something fails.** On a privacy leak, duplicated charge, unauthorized action or incorrect filing, pause the affected path, preserve the event history and alert the operations owner. Resolve provider status, inform affected travelers through private channels and rerun the failed test before reopening. A successful test suite cannot guarantee visa accuracy or approval.

## Launch decisions

These checks begin alongside phase 1. They determine which services can go live. Use the [open questions in the brief](./poros-agent-plan.md#open-questions) as the record of outstanding business evidence.

| Owner | Evidence needed | If evidence is missing |
| --- | --- | --- |
| Visa operations and qualified local reviewers | Current official sources, form edition, permitted preparation and filing activities, personal steps, credentials, expiry and review schedule for each route | Mark coverage uncertain, show verified resources and hold any unsupported activity. |
| Privacy and engineering leads | Approved identity checks, storage regions, processing terms, consent withdrawal, deletion and backup handling for each document type | Restrict testing to synthetic material. No customer documents enter an unapproved system. |
| AI lead and operations | Representative test cases, reviewed exceptions, model settings and professional review rules. Check [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) and [usage policies](https://openai.com/policies/usage-policies/) if using the proposed API. | Keep the affected task manual or unavailable. Verify retention for every endpoint. Do not assume a storage flag removes all processing logs. |
| Partner lead | Agreed review costs through resolution, deadlines, reassignment arrangements, accepted handoff, appointment handling and proof of filing | Keep partner actions in simulation. Provide only verified alternatives and apply the refund policy to existing commitments. |
| Finance and suppliers | Merchant eligibility, provider access, confirmation events, seller responsibilities, changes and refund terms by market | Disable unverified purchases and show estimates separately from offers. |
| Support and release leads | On-call owner, tested recovery, approved message templates, sender verification, content rights and device results | Hold the affected channel or feature and preserve access to the private inbox. |

**Review before live use.** Keep consequential decisions under human review. Obtain appropriate licensed involvement for advice that requires it. Evaluate file content as data and restrict model access to approved tools following [OWASP guidance on prompt injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/). Check each route against the current official process even when a previous case succeeded.
