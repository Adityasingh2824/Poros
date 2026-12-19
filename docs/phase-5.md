# Filing, appointments and status tracking

Everything here is a simulation. The recipients, authority, fees, appointment times, receipts and decisions are fictional. No application, booking, payment or message leaves the local server, and there is no live filing adapter to switch on.

## Run the rehearsal

1. Follow [the isolated settings from Phase 3](phase-3.md#isolate-the-full-browser-suite) with an unused storage directory such as `tmp/phase5-objects-54339`. Use the same settings in every terminal. `POROS_FILING` is `local` by default in test mode. Any other value turns filing off.
2. Start `node scripts/db.mjs serve --temporary`, then run `node scripts/db.mjs seed` to apply all five migrations. Start `npm.cmd run worker`.
3. Run `npm.cmd run build`, then `npm.cmd run start -- -H 127.0.0.1 -p 3143`.
4. Run `npm.cmd run test:filing`. It creates new fictional groups and never resets the database. Set `$env:POROS_CAPTURE="1"` to refresh [the screenshots and timeline](previews/filing/).
5. `node --test tests/filing.test.mjs` runs the [12 focused tests](../tests/filing.test.mjs) in memory, without a site or worker.

To try it by hand, finish a draft with the [Phase 4 walkthrough](phase-4.md), confirm it and choose **Review filing options**. **Test provider controls** on the filing page sends signed test messages.

## Routes

A [filing route](../lib/filing.ts) comes from the traveler's own verified coverage and agreed channel. Nothing is chosen from a destination, a passport alone or a reviewer.

| Route | Who submits | What counts as filed |
| --- | --- | --- |
| Filing partner (fictional India passport exercise) | Harbor Desk, or Orchard Desk after a route change | A filing receipt with the authority's reference. The partner's acknowledgment only means **With specialist**. |
| Direct connection (fictional Brazil passport exercise) | Poros, over a test connection | An official acknowledgment for the exact version |
| Personal step (fictional Canada passport exercise) | The traveler | The slip reference, once the desk recognizes it |
| Unavailable (everything else) | Nobody | The page explains why and links to the pass options |

## What each status means

| Status | Meaning |
| --- | --- |
| Ready for review | The traveler can check the final version. Nothing is approved. |
| Awaiting personal action | Approved. A signature, identity check or visit is still the traveler's to do. |
| Approved · not sent yet | Saved. The server checks everything again before sending. |
| Submission unconfirmed | Sent once, with no confirmed answer. It is never sent again. |
| With specialist | The filing partner has it. It is not filed. |
| Filed | A verified receipt matches the case, version and provider. |
| More information requested | The authority opened a task. The filed copy is unchanged. |
| Official decision received | Outcome, source, reference and time are saved. |

## How it is protected

- **Approval.** The traveler approves one fingerprint of the case, revision, fields, document versions, route, recipient, fees and personal steps. Any edit ends an unsent approval. Before sending, the server rebuilds the same fingerprint and rechecks the pass, route, consent, steps and reviews.
- **Sending.** The request and its unique reference are committed before the provider is called. Retries only ask for status. If the provider never received a reference, it closes that reference first, so a delayed original cannot arrive later. Another try needs a new approval and reference.
- **Proof.** Messages are signed and matched to the filing, provider and version. A reviewer's message is recorded as **not a filing receipt**, whatever it claims. The database also rejects a filed status without a receipt. A receipt with a different reference goes to the coordinator as a conflict.
- **After filing.** Database triggers freeze the approved copy, receipt and decision. Each correction or answer is a separate follow-up with its own document version and approval.
- **Appointments.** Times show the local zone and offset. The traveler approves each booking or change, and keeps the earlier time until the new one is confirmed.
- **Lost routes.** An unresolved attempt blocks alternatives and refunds until the provider confirms. The Phase 3 simulation buttons cannot settle a recorded attempt. Companions are unaffected.
- **Privacy.** Only the traveler sees the filing page. Coordinators see destination, recipient, status and time. Specialists see nothing new.

## Simulated timeline

From the [captured run](previews/filing/timeline.json). Four cases were filed or closed.

| Case | Events in order |
| --- | --- |
| Partner route, refused | Approved revision 12 → signed → request saved → partner has it → reviewer acknowledgment, not a receipt → filing receipt → repeated receipt, no change → time approved → time taken → another time approved → confirmed → authority asks for evidence → new file added and scanned → response approved → response receipt → official refusal |
| Direct route, lost answer | Approved revision 6 → signed → request saved → no answer → coordinator checks status → filing receipt |
| Route closes while uncertain | Approved revision 4 → signed → request saved → no answer → route closes → provider confirms no submission → alternative or refund offered |
| Personal step | Approved revision 7 → unrecognized reference refused → slip confirmed by the desk |

## Missing evidence for each live route

**Every live route is disabled, and Poros holds none of the evidence below.** The list is kept in [the route register](../lib/filing.ts) and checked by a test. The first six rows are the journeys in the fictional exercise. The last two are examples from the [product brief](poros-agent-plan.md#how-filing-can-differ).

| Candidate route | Type | Missing |
| --- | --- | --- |
| Toronto → Doha → Nairobi, visitor visa | Partner | All shared items and all partner items |
| Toronto → Doha → Nairobi, eVisa | Direct | All shared items and all direct items |
| Toronto → Doha → Nairobi, personal step | Personal | All shared items |
| London → Paris, visitor visa | Partner | All shared items and all partner items |
| London → Paris, electronic application | Direct | All shared items and all direct items. It is not known whether such a connection exists. |
| London → Paris, personal step | Personal | All shared items |
| Singapore through New Delhi | Partner | All shared items and all partner items, including a listed agent willing to accept Poros cases |
| United States, DS-160 | Personal | All shared items, including what help is allowed before the applicant signs |

- **Shared items**
  - current official rules, form edition, reviewer and expiry
  - written confirmation of what Poros may do, including paid AI assistance
  - sample acknowledgment, receipt and decision, and how to verify them
  - fees, payee and refund terms
  - the steps only the traveler can take
  - data transfer, storage region, retention and deletion terms
  - an escalation contact and response time
- **Direct items**
  - the authority's agreement to accept applications from Poros
  - test and production access with an agreed request reference
  - a status lookup after a timeout
- **Partner items**
  - everything under direct items, agreed with the partner
  - license or agent listing, checked with the issuing body
  - booking permission and appointment rules

## Limits and open decisions

- The provider must be able to close an unused reference when asked for status. A real provider without that ability needs a person to settle each timeout.
- The frozen copy keeps application answers after the source file expires at 30 days. Its retention period needs a privacy decision. Account deletion removes it, even with a filing in progress, so decide whether to hold deletion until an open filing is settled.
- A signature is the traveler's own statement in this exercise. A real route needs the authority's signing method.
- Follow-ups accept one passport extract or invitation at a time. A second request for the same document waits for the first answer.
- Automatic status checks stop after five attempts. The coordinator can keep checking, and no alert is sent yet. Alerts belong to Phase 8.
- Appointments are offered only after filing and before departure. Cancelling one without choosing another is not supported.
- A conflicting receipt is shown to the coordinator, but there is no screen to resolve it.
