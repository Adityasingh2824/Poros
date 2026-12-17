# Poros global visa and travel agent

Travelers should be able to give Poros their trip details once, follow each visa application through to the official decision and use the same trip plan while traveling. The [current demo](../PROJECT_STATUS.md) has a sample visa checklist, an editable itinerary and scripted conversations.

[Build prompts](./poros-build-prompts.md) / [Global planner](#global-planner) / [Engineering roadmap](./poros-engineering-roadmap.md) / [Proposed agent design](#proposed-design-for-the-travel-agent) / [Pricing and refunds](#trip-pass-and-human-support) / [Open questions](#open-questions)

**Travelers get a free personalized preview before paying.** Show destinations that fit their budget, an estimated trip cost, preliminary visa requirements and a sample itinerary. The trip pass unlocks the full travel agent for $69 per traveler per trip, with 15% off the Poros fee for two or more travelers.

**Poros will support planning from anywhere to anywhere.** People can choose any departure and destination, including travel to India, from India and between two other countries. Treat each traveler's passport, nationality where relevant, residence, route, transit, dates and purpose independently. The actual services available depend on verified requirements and filing options for that traveler.

**The first release covers tourism and family visits.** Poros will handle traditional visitor visa applications, electronic visas (eVisas) and electronic travel authorizations (ETAs). Where a visit requires no visa, check for any separate authorization or arrival tasks. For a family visit, the traveler should be able to give a host's address instead of choosing a hotel.

**The first release will offer an end-to-end visa service.** Poros will coordinate preparation, authorized filing, any required appointments and follow-up. The immigration authority decides the outcome. Poros must never promise approval.

**AI will check every application.** Routine cases can proceed to the traveler's final review without waiting for a specialist. Escalate flagged cases, unusual circumstances, mandatory reviews and requests from travelers.

**The Poros team owns the case through resolution.** Internal staff coordinate the work, answer traveler questions and follow up on deadlines. Verified external specialists handle country-specific reviews and, where separately authorized, file applications. Travelers keep one point of contact at Poros.

## In scope

- **Make global travel visible from the first screen.** Provide worldwide route search alongside the illustrated destinations. Start with no assumed departure, passport or residence. Let travelers check entry requirements without choosing a featured postcard.
- **Preview the trip for free.** Show what Poros can do for each traveler before checkout. Carry the trip details into the paid plan so travelers can pick up where they left off.
- **Remember the traveler with consent.** Save travel preferences, travel history and verified identity details for future trips when the traveler opts in. Delete original documents after the applicable retention period.
- **Check each traveler's requirements.** Consider their passport, residence, destination, transit stops, dates and reason for travel. Explain what each traveler needs and distinguish confirmed guidance from a question that still needs review.
- **Prepare the application.** Collect supporting documents and fill the permitted fields for the relevant application. Ask the traveler about missing or conflicting answers and show the completed form for review.
- **Review each application and escalate exceptions.** Run AI checks and explain any issues. Give the Poros team a way to assign a verified external specialist, see what is pending and follow up with the traveler. Verify permission to file separately from the specialist's ability to review a case.
- **Ask before sharing each replacement.** The traveler must approve the exact replacement document for the named specialist. Permission for an earlier version never carries over.
- **Include one external specialist review per traveler per trip.** The $69 pass covers the first review and every correction until the original issue is resolved. Quote a separate review in advance and obtain approval before charging.
- **Coordinate authorized filing.** Show the traveler the completed application, who will receive it and any steps they must complete personally. Obtain their approval before submission through a permitted integration or an authorized partner.
- **Offer another filing route or a full pass refund.** If Poros can no longer deliver the filing service agreed at checkout, let the affected traveler choose a verified alternative or a refund of the full amount paid for their pass.
- **Manage appointments.** When an appointment is required, offer available times, get approval before booking and provide confirmed details and preparation instructions.
- **Track the case.** Follow up on requests for more information and show the official outcome and next steps. Keep the traveler informed when progress stalls.
- **Plan trips.** Build a daily plan around the traveler's dates, budget, interests and pace.
- **Book flights and accommodation.** Poros books through an integrated provider after the traveler or an authorized organizer approves the offer and the payer approves the charge. Otherwise, direct the customer to a trusted provider to complete checkout.
- **Let adults delegate bookings.** Each adult can allow a named trip organizer to book flights or hotels within agreed limits. The traveler can withdraw permission before booking. Visa decisions stay with each traveler.
- **Guide travelers proactively.** Adapt flexible activities, routes and recommendations as circumstances change. Show the traveler what changed and let them undo it. Require approval for payments, bookings, cancellations and visa submissions.
- **Keep travelers informed.** Offer optional WhatsApp alerts for urgent updates, send important records by email and keep full details and actions in a private in-app inbox.

## Outside the first release

Applications for business visits, study, employment, digital nomad stays, permanent residence and family reunification are outside the launch scope. Visiting relatives for a holiday is in scope. If the purpose is unclear, ask before choosing a form.

## Global planner

**Keep the route separate from the traveler's identity.** The [demo defaults](../lib/travel.ts#L241) start with New Delhi and an Indian passport. The [current lookup](../lib/travel.ts#L185) returns Japan when no destination matches. Replace these assumptions throughout selection, saved drafts, price estimates, maps, media, exports and official links. India stays available on the same terms as every other country.

**Proposed first visit.** Keep the illustrated postcards as inspiration. Let a traveler choose a featured destination deliberately or search any city, airport, country or territory. Use “Plan a trip from anywhere to anywhere” in the opening copy. Offer “Check visa requirements” from desktop and mobile navigation. Show the route first, then ask each traveler which passport they will use and where they live.

![Two successive views of the proposed global planner. A fictional traveler leaves São Paulo for Nairobi via Doha, travels with a Portuguese passport and lives in Canada.](./previews/poros-global-planner.png)

The [editable concept](./poros-global-planner.svg) illustrates one fictional trip. It leaves visa status undetermined. Two people on the same flight can have different entry steps. The free preview should keep discovery available when no verified advice, fare or filing route exists.

**Acceptance checks**

- Start with an empty form and open an older draft containing the previous defaults. Never silently infer citizenship, residence or departure. Preserve confirmed choices and unrelated notes.
- Plan Toronto to New Delhi and reverse it. The route changes and the traveler's identity remains the same. Verify that the checks reflect the new direction.
- Search beyond the ten illustrated places. Preserve the chosen location, use neutral scenery and avoid another country's guidance or audio. Show unavailable prices as unknown. Recheck the flow on a phone with long place names.

## Proposed design for the travel agent

The [current site](../app/page.tsx#L18) connects the planner, checklist and itinerary through a [trip saved in the browser](../components/TripContext.tsx#L90). Keep the illustrated journey for discovery. Give returning travelers a place to resume their trip, see what Poros has done and complete any action that needs their approval.

For example, a traveler replaces a hotel while preparing a visa application. Poros checks the confirmation, updates the shared itinerary and budget, and flags the address in the traveler's private draft. It shows where the new answer came from. The traveler can review the change without describing the trip again.

| Part of the service | Responsibility | Evidence the traveler can inspect |
| --- | --- | --- |
| Trip planner | Keep dates, costs, confirmed bookings and flexible activities together. Recalculate plans when those facts change. | A revised day plan with the reason for each change and an option to undo flexible changes. |
| Visa agent | Check the applicable form and rules, read supporting documents, fill permitted fields and flag missing or conflicting answers. | A draft with sources, questions that need answers and a comparison with the previous version. |
| Private case record | Keep documents, versions, reviews and approvals separate for each traveler. Preserve progress between sessions. | A timeline showing what was shared, with whom, the next action and who owns it. |
| Booking, filing and payment services | Check permission and the latest offer or application before sending a request. Reconcile uncertain outcomes before retrying. | An acknowledgment, receipt or a clear pending status from the relevant provider. |
| Background monitoring | Watch authorized sources for deadlines, requests, disruption and status changes. Update the affected task and notify the right person. | One current task per issue with a deadline and a link to act. |

**Proposed boundary for the AI.** Let the model interpret documents, suggest actions and explain changes. Have the server check permissions, required reviews and prices independently before any commitment. Treat text in uploaded files as evidence only. A line in a document cannot authorize an action. An AI message alone cannot mark a booking, filing or refund complete.

## What the agent can do on its own

Poros can revise a flexible plan without waiting for a message. The traveler stays in control of commitments.

| Situation | Poros acts automatically | Poros waits for approval |
| --- | --- | --- |
| Rain affects a morning walk | Move the walk, suggest an indoor stop and recalculate travel time | Reserve a timed entry or pay for a ticket |
| The hotel sells out | Find alternatives within the remaining budget and compare routes | Book a replacement or cancel an existing reservation |
| A change affects a visa application | Flag the fields to review and prepare a proposed correction | Submit an application or send a correction to the authority |

### Example of a morning update

The [current demo](../components/Adventure.tsx#L373) offers a scripted indoor swap after the traveler asks. In the proposed experience, the traveler could see this update before leaving the hotel.

> Rain is forecast this morning. I moved your garden walk to 3 p.m. and found a covered market near the museum. Leave by 10:20 a.m. for your 11 a.m. museum booking. Your ticket is unchanged.
>
> **See the revised day** or **Undo changes**

**Proposed safeguards.** Keep reservations and activities the traveler marked as fixed in place. Undo should restore the affected flexible items while preserving later edits. If a revised route cannot meet a booking time, explain the conflict and offer options. If the traveler rejects a change, avoid making it again on the same evidence.

**Proposed acceptance check.** A simulated weather alert should update the day once, preserve the 11 a.m. ticket and offer an undo action. Replaying the alert should create no duplicate update, purchase, cancellation or filing.

## Hybrid booking

The [current comparison screen](../components/Adventure.tsx#L106) uses sample prices. The [itinerary export](../lib/travel.ts#L354) identifies the plan as a sample. The first release will support both booking paths within one trip. A traveler could book a flight through Poros and finish a hotel reservation on the hotel's website.

| Booking path | Traveler experience | Proposed confirmation check |
| --- | --- | --- |
| Book through Poros | See the provider, dates, travelers, final amount, currency and cancellation terms. Approve the specific purchase. | Check the provider's order, payment and ticket or hotel confirmation. Ask again if the offer changes. |
| Book with a provider | Review the offer in Poros, then complete checkout with the provider. | Keep the reservation pending until Poros can verify a provider update or confirmation supplied by the traveler. Opening a link proves nothing about the purchase. |

The [Booking.com redirect flow](https://developers.booking.com/demand/docs/development-guide/application-flows/search-look-redirect) and [direct order flow](https://developers.booking.com/demand/docs/orders-api/order-preview-create) illustrate the difference. [Duffel's flight hold guide](https://duffel.com/docs/guides/holding-orders-and-paying-later) shows why a temporary hold and an issued ticket need separate labels. Poros has no confirmed access to these services yet.

### Proposed handling of changes

Show the status of each reservation separately, including who handles changes and refunds. Distinguish a proposed itinerary from evidence of a booking. If a hotel has a cancellation deadline before the expected visa decision, flag that risk before checkout.

| What happens after approval | What Poros could do |
| --- | --- |
| The flight is ticketed and the hotel confirms it sold out | Keep the ticket. Recalculate the remaining budget, compare alternatives and ask the traveler to approve a replacement. |
| The hotel booking request times out | Show “Checking with hotel.” Verify the original order before retrying or booking a replacement to prevent duplicate charges. |
| The new hotel is confirmed | Update the trip budget and recalculate routes. Flag the address in any affected visa draft. Keep a filed application unchanged and check the permitted way to report a change. |

## Proposed experience for a group trip

Two adults plan a week in London for tourism. Assume ordinary passports, no existing UK immigration permission and no applicable exemptions. The traveler with an [Indian passport](https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-visitor-visa-national-list) generally needs a [visitor visa and an appointment](https://www.gov.uk/standard-visitor/apply-standard-visitor-visa). The traveler with a [US passport](https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-eta-national-list) generally needs an electronic travel authorization (ETA). Check the current rules for each traveler before acting.

The friends share their dates, budget and itinerary. Each sees their own documents, declarations, fees and application progress. The organizer sees only the progress each traveler agrees to share. Each adult approves sharing their own replacement documents, even if the organizer pays for both passes.

| What Poros verifies for one traveler | Proposed action |
| --- | --- |
| No visa is required for this visit | Show other entry tasks that still apply and skip the visa application. |
| An authorized filing channel is available | Prepare the application, collect the required review and permissions, coordinate filing and track the outcome. |
| The traveler must complete a step personally | Explain the step, send them to the official service and resume tracking when they provide confirmation. |
| Requirements are known but Poros cannot file directly | Prepare permitted documents. Guide the traveler through the official route or involve a verified specialist to arrange authorized filing. Explain the available service before charging for it. |
| The rules are incomplete or conflicting | Pause the affected step, refer the question to a verified specialist and keep the other traveler's plan moving. |

### Limited booking permissions for adults

**Each adult controls what the organizer can book for them.** A traveler can approve an offer personally or give a named organizer permission to book a flight or hotel within limits they choose. They can withdraw that permission before booking. The person paying still approves the final charge.

**Visa permissions stay personal.** The organizer cannot use booking permission to see private visa documents, share replacements, sign declarations or authorize filing for another adult.

For example, a traveler authorizes the organizer to book one return flight on an agreed route and dates for up to $600 including taxes and fees.

| Offer or change | Expected response |
| --- | --- |
| The agreed flight costs $580 | Let the organizer approve the offer. Obtain the payer's approval for the final charge. |
| The final price rises to $620 or the dates change | Pause checkout. Show the traveler what changed and ask them to approve the new offer. |
| The traveler withdraws permission before booking | Block the organizer's pending purchase for that traveler, including checkout already open in another tab. |
| A confirmed flight needs to change | Keep the reservation in place while Poros presents options. The original booking permission alone cannot authorize a cancellation. |

**Proposed design.** The [demo estimates group costs](../components/Planner.tsx#L374) from a headcount. Give each adult a trip membership and record who can book for whom, on which trip, for what service, dates, cost limit, currency and time period. Check each affected traveler's limits against their full share of the final offer immediately before sending an order. Check payment approval separately. Keep a record of the offer and who approved it.

**Proposed check for external checkout.** If a provider cannot honor the limits or confirm the organizer's authority, let the traveler complete checkout directly. Keep the booking pending until Poros has evidence of confirmation. Never transfer visa documents to the organizer as part of checkout.

## AI review and specialist escalation

The [current checklist](../components/Planner.tsx#L692) measures progress by counting boxes the traveler checks. A completed checklist alone cannot establish that a reviewer checked the application, the traveler authorized submission or the authority received it.

| Review outcome | Who acts next | What the traveler sees |
| --- | --- | --- |
| Routine checks pass and no specialist is required | The traveler reviews the completed form and decides whether to authorize filing. | Ready for your review |
| A document conflicts with another source, or unusual circumstances need judgment | Poros assigns a qualified external specialist to examine the issue. | Specialist review needed |
| A rule requires professional review | Poros arranges the required review even if the AI found no issues. | Required review pending |
| The traveler requests help | The Poros team acknowledges the request and coordinates a specialist response. | Review requested |

### Proposed review process

Check permissions before giving personalized advice, completing forms for someone, filing or receiving correspondence. [Canada's guidance on representatives](https://www.canada.ca/en/immigration-refugees-citizenship/services/immigration-citizenship-representative/learn-about-representatives.html) and [Australia's Form 956](https://immi.homeaffairs.gov.au/form-listing/forms/956.pdf) distinguish routine help from activities that may require specific authority. Verify the rules for paid AI assistance and the reviewer's credentials in each market.

For example, an unreadable scan prompts a request for a clearer image. If two legible documents show conflicting surnames, Poros should flag the discrepancy for a specialist instead of guessing which name to use.

1. **AI flags the mismatch.** Pause filing for this application. Keep itinerary planning, deadline monitoring and other travelers' independent cases moving.
2. **Poros assigns a coordinator.** The coordinator checks the destination, issue and deadline, then identifies a specialist with the right qualifications and availability.
3. **The traveler controls sharing.** Show the issue, named recipient, documents, purpose and expected response time. Mark the review as included or show a separate quote for approval. Ask for permission to share documents even when the review is included. If the traveler declines, keep the documents private and explain what cannot proceed.
4. **The specialist reviews the evidence.** Allow access only to the approved case material. If the specialist requests a corrected invitation, keep the same review open. Repeat as needed at no extra charge until the specialist records how the original mismatch was resolved.
5. **Poros resumes the case.** Recheck affected fields and show the traveler what changed. Obtain approval for the exact application before an authorized party files it. The coordinator follows up for proof of filing and tracks the outcome.

If the specialist declines or misses the review deadline, the coordinator remains responsible. End the previous reviewer's access, tell the traveler about the delay and request consent for any new recipient. If no qualified specialist is available, keep mandatory reviews blocked and show any verified alternative.

### Proposed workspaces

| Who | What they need to see | What they can do |
| --- | --- | --- |
| Traveler | A private timeline with the current issue, person responsible, next action and deadline | Supply evidence, approve sharing, review changes and authorize submission separately |
| Poros coordinator | A queue of assigned cases, deadlines, review status and authorized partners | Assign or replace a reviewer, follow up and report delays without overriding required review |
| External specialist | Assigned cases and only the evidence approved for each review | Return findings, request corrections and provide filing proof when authorized to file |

### Proposed technical design

The [demo trip model](../lib/travel.ts#L222) shares one checklist across a traveler count. Give each traveler a separate case for each application on a trip. Create a new version when evidence or answers change. Link AI findings, specialist decisions, traveler approval and filing receipts to the applicable version. Before filing, the server checks that this version is current, all required reviews are complete, no blocking issues remain and the traveler has authorized this version.

To fill a form, match each permitted field to a source and keep a record of where the answer came from. For example, the agent can copy verified travel dates into a draft, show the source beside each answer and flag a surname that differs between the passport and invitation. Leave unresolved fields open. After a correction, show the traveler exactly which answers changed.

### Sharing a replacement document

**Each replacement needs the traveler's approval before a specialist can see it.** Poros can check the upload and prepare changes to the draft while the document stays private. Sharing a file grants no authority to file the application. The original review stays open at no additional charge.

**Proposed flow.** Give each replacement its own version. Record who approved it, the document version, case, specialist, purpose and time. Check those details again before granting access. If the file or reviewer changes while a preview is open, show a fresh preview and ask again.

| Event | What the agent does | What the traveler sees |
| --- | --- | --- |
| The specialist flags a surname mismatch | Link the request to the invitation and the affected form field. Pause filing for this traveler. | “Your invitation and passport show different surnames. Please upload a corrected invitation.” |
| The traveler uploads a replacement | Compare the names again and flag other changes, such as a new host address. Keep the file and revised answers private. | A preview of the document, the changes to the form and the specialist's name. Choose “Approve and share” or “Keep private.” |
| The traveler keeps it private | Pause the handoff. Explain the deadline and let the traveler replace the file or return to the preview. | “Saved privately. Your specialist is waiting for your permission.” |
| The traveler approves this version | Give the named specialist access to this version and record the handoff. | “Shared with your specialist.” Show the recipient, file and time in the private timeline. |
| The replacement still needs work | Keep the same issue open and explain what remains. | “Your review is still open. Corrections are included in your pass.” |
| The specialist resolves the mismatch | Record the finding against the latest version. Check for remaining issues and request the traveler's final approval when the application is ready. | “Surname mismatch resolved.” The application stays unfiled until the separate submission step. |

**Acceptance checks**

- Replace a passport or change travel dates during review. A late decision on the previous version cannot clear the new one. Recheck affected fields and require fresh approval.
- Complete every item on one traveler's checklist while their mandatory review is still pending. Keep their filing blocked while allowing a second traveler to proceed independently.
- Replay the same request for review twice. The specialist should see one open task.
- Approve a second version, then upload a third. Confirm that the specialist cannot see the third file or its extracted changes. Replaying the earlier approval cannot release it. Approving the third version twice produces one handoff.
- Reassign the case. Verify that the former reviewer loses access, the replacement waits for permission and a late response cannot clear the case.
- Check that the assigned specialist can access only authorized versions. Keep the documents and review details out of the [group itinerary export](../lib/travel.ts#L341) and the organizer's view.

## Partner discussions and first test

**Poros is in discussions with potential visa partners.** No partner's coverage, fees or filing authority have been confirmed for this plan.

**Proposed first test.** Use fictional documents for two travelers on the same trip and a sample visitor form. Have the agent fill the supported fields and flag one surname mismatch. Trace the case through traveler consent, a simulated specialist review and a corrected draft. Verify that the reviewer cannot see the other traveler's documents or submit either form. Label all simulated events and keep external delivery disabled.

**Proposed checks for each prospective partner**

| Topic | What to confirm before offering the service |
| --- | --- |
| Coverage | Which applications they can review, which they can file and how Poros can verify each permission |
| Case transfer | How they accept a case, protect and delete documents, request corrections and handle deadlines |
| Costs | How the partner prices follow-up work through resolution, separate filing fees, payment dates and refund terms if filing becomes unavailable. Poros covers any partner charges for corrections to the original issue. |
| Evidence | A sample receipt, a status update and an escalation contact for missing or conflicting updates |

Once a partner agrees to testing, repeat the case through their approved test process. Confirm that the partner can return a correction, acknowledge receipt and provide distinct proof of filing. If they only provide review, keep filing disabled for that partner.

## How filing can differ

These examples illustrate two responsibilities the product needs to handle. Poros has no confirmed filing partnership or direct government system access for either example.

- **Singapore through New Delhi.** The [Singapore High Commission](https://new-delhi.mfa.gov.sg/consular-services/visa-information/) describes a route where the applicant signs Form 14A and an authorized agent files online. The next feasibility check would be confirming a [listed agent](https://new-delhi.mfa.gov.sg/consular-services/visa-information/authorised-visa-agents/) can accept Poros cases and return filing evidence and updates.
- **United States DS-160.** The [State Department's instructions](https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/forms/ds-160-online-nonimmigrant-visa-application/ds-160-faqs.html) describe when someone may assist and when the applicant must personally sign. Poros should identify personal steps before promising a service.

**Proposed tracking rule.** Keep “With agent” separate from “Filed.” Require evidence appropriate to the filing channel, such as the acknowledgment and application reference in [Singapore's agent guide](https://www.ica.gov.sg/docs/ica/ica/files/save_usermanual_ta_ind_release.pdf#page=37). If proof is missing, follow up before retrying. Show the source and date for each official update.

## Smart traveler profile

**A returning traveler can opt in to reuse their preferences, travel history and verified identity details.** Original passport scans and supporting files belong to the case that needs them. Poros will delete those files after the applicable retention period. The profile will not serve as a permanent document vault.

### Proposed flow for a second trip

Imagine a traveler returns to Japan with a renewed passport. Poros remembers that they prefer trains and a relaxed pace. It starts a new application and asks which passport they will use.

| Information | Proposed behavior |
| --- | --- |
| Preferences and trip history | Offer previously saved preferences and let the traveler change them for this trip. Let them choose which history to keep. |
| Verified identity details | Show the selected passport with its number masked. Ask about changes to name, residence and passport. If the passport changed, verify the replacement before filling affected fields. |
| Original uploads | Request a fresh copy when evidence is required and the previous file is no longer available or valid. Explain the removal date or rule before upload. |
| Application answers and permissions | Start a fresh checklist. Ask for current declarations, recipient approval and submission approval. Never reuse a signature or payment authorization. |

**Proposed account design.** The [demo account](../components/Planner.tsx#L466) uses a first name, and the [browser saves plans by destination](../components/TripContext.tsx#L119). Introduce authenticated accounts, separate trips and a private application for each traveler. Keep identity details separate from the shared itinerary. Let travelers inspect, correct or stop reuse of saved details.

**Proposed acceptance check.** On the second Japan trip, the old passport number, checklist progress, reminders and approvals must stay out of the new application. The original filed application stays unchanged. After sign-out, another person using that browser cannot access the previous traveler's profile.

## WhatsApp, email and in-app notifications

The [demo exports a calendar reminder](../components/Planner.tsx#L604). The planned service needs to respond to changes even when the traveler has closed the website.

| Channel | Role at launch | Example for a document request |
| --- | --- | --- |
| In-app inbox | Keep the complete request, status and next action in the traveler's account. | Explain which scan is unreadable, show how to replace it and confirm receipt. |
| Email | Send important records and deadlines to the traveler. | Include the deadline, time zone and a link to the task. |
| WhatsApp | Alert travelers who opt in about time-sensitive changes. | “A task is due Friday at 5 p.m. Singapore time. Sign in to Poros to review it.” |

### Proposed delivery design

1. When a partner requests a replacement, create one private task for that traveler and case. Repeated partner updates should update the same task.
2. A background service checks the deadline and contact preferences. Use a verified address for email. Obtain WhatsApp consent separately and use approved templates for business-initiated alerts under the [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy).
3. Link to the same task from both messages. Require sign-in and check who owns the task. Keep passport numbers, scans, payment details and approvals inside Poros. A group organizer should never receive another adult's private document request by default.
4. Track delivery, acknowledgment and completion separately. For example, [email delivery events](https://resend.com/docs/webhooks/event-types) can signal a bounce or delay. If urgent outreach fails, use another permitted channel or flag the task for a specialist.
5. Recheck the task before every reminder. On upload, stop upload reminders and show “Waiting for your approval.” Send approval reminders only to the traveler. Keep the approval action inside the private account. If the traveler chooses “Keep private,” explain the blocked step without sending the file.
6. After approval, record when the specialist receives access. Show “Under review” once the specialist starts the review. Wait for the specialist's finding before marking the issue resolved.

**Proposed acceptance check.** Simulate an email bounce, a repeated request from a partner and an upload just before a reminder. The traveler should have one task asking for permission to share. No upload reminder should follow receipt. Opening a notification cannot approve sharing. A traveler who opted out of WhatsApp receives no WhatsApp message.

## Trip pass and human support

The [existing trip pass](../components/Planner.tsx#L778) covers planning, document preparation and help during the trip. The [price calculation](../lib/travel.ts#L203) charges $69 per traveler per trip and applies a 15% discount to the entire Poros service fee for groups of two or more. Flights, stays, government fees and third-party travel costs remain separate.

**Each traveler gets one external visa specialist review per trip.** Poros covers this review within the pass, including for travelers who receive the group discount. AI checks and help from a Poros coordinator do not use the included review.

**All corrections to the original issue are included until it is resolved.** There is no limit on the number of follow-up checks for that issue. If a separate review is needed, explain why and quote the cost for approval before charging.

Two travelers pay $117.30 after the $20.70 discount on $138.00. Each can use their first review without increasing that total. The following example excludes government and filing charges and uses a fictional $30 price for an additional review.

| Event | Total for both travelers | What the traveler sees |
| --- | --- | --- |
| Both travelers use their first review | $117.30 | Each sees “Included in your trip pass.” |
| One traveler receives a quote for a new review | $117.30 | That traveler can approve or decline the $30 quote. |
| The traveler approves and pays for the additional review | $147.30 | Their receipt lists the review separately. |

### From free preview to paid trip

The [demo summary](../components/Planner.tsx#L417) includes the pass in the trip estimate and takes no payment. In the planned service, travelers can see the following preview before deciding whether to buy the pass.

| Area | Free personalized preview | With the trip pass |
| --- | --- | --- |
| Trip planning | Destination suggestions, estimated costs and a sample day based on the traveler's preferences | Full daily itinerary, booking assistance and proactive guidance during the trip |
| Entry requirements | Preliminary guidance for the route, steps the traveler must complete and the help Poros can offer | Document checks, form filling, one specialist review with corrections and authorized filing support where available |
| Costs | Pass price, group discount and an estimate of separate expenses | Track confirmed costs and obtain approval for any separate purchases |

**Proposed checkout flow**

1. Use trip preferences, passport country, residence, purpose, route and dates for the preview. Let travelers explore without uploading a passport. Flag incomplete information before showing a conclusion.
2. Recheck available services and prices at checkout. Explain any changes or unresolved requirements. If filing is unavailable, show what help remains available and let the traveler decide whether to proceed. Travelers who need no visa can still buy the pass for planning, booking help and travel support.
3. Record the services offered to each traveler and the amount the payer approves. Activate the pass only after payment confirmation. Keep a pending payment visible and check its status before retrying.
4. Reuse the preview details to create the full itinerary. Open a private application for each traveler who needs one. The agent requests only missing answers and evidence. Buying a pass grants no permission to share documents, file or book.

**Proposed acceptance check.** Two travelers see $117.30 in their estimate and owe nothing for the preview. After payment, mark that amount paid within the same budget. Repeated payment confirmations, resuming an application and booking a hotel must leave one pass per traveler and one $117.30 charge.

### If an agreed filing service becomes unavailable

**The affected traveler can choose another verified filing route or a full refund of their pass.** This applies when Poros agreed to arrange filing at checkout and loses that option before submission. If no verified alternative exists, offer the refund immediately. A refusal by an immigration authority after submission falls outside this policy.

| Traveler's choice | What Poros does |
| --- | --- |
| Accept a different route | Explain the new recipient, steps, timing and any changes in cost. Get fresh permission before sharing documents with a new recipient. Obtain separate approval for any charge and for filing. |
| End the affected pass | Return the full price paid for that pass to the original payer, without deducting the cost of completed work. Preserve the other travelers' agreed prices and pass benefits. |

**Separate costs follow their own terms.** Government and third-party fees are separate from the pass refund. Show the payee, amount and refund terms before requesting approval. Track refunds of these fees individually.

**Proposed safeguards.** Pause the affected filing and stop unsent requests. If an earlier submission is unconfirmed, have the coordinator check its status before attempting another route. Keep existing flight and hotel bookings in place. Show the payer when a refund is requested and when the payment provider confirms it.

**Proposed acceptance check.** Two travelers paid $117.30. One chooses a refund. Send $58.65 to the original payer exactly once, even if the same notice arrives twice. Keep the companion's $58.65 pass and specialist review intact. Show the adjustment in the shared budget without exposing private case details.

### Proposed review tracking

The [demo trip](../lib/travel.ts#L222) stores a traveler count and [saves changes by destination](../components/TripContext.tsx#L119). Track the included review against each traveler and trip so changing countries cannot reset it.

When the traveler agrees to share the documents, reserve their review for that application. Record the original issue and link each correction to it. Mark the review used once the specialist records its resolution. If the scope of a follow-up is unclear, have the Poros coordinator check it before offering a separate paid review.

**Proposed checks**

- Ask for two successive corrections to the same invitation. Verify that both replacements go through fresh checks, the specialist resolves the issue against the latest version and the total for two travelers stays at $117.30. Neither correction should generate a quote.
- Reassign an unfinished review or receive the same result twice. Count one completed review. Leave the other traveler's review available.
- Have one traveler complete a review and request another for a second destination on the same trip. Show a separate quote for the second application. Their companion still has an included review.
- If the traveler declines a separate quote, collect no fee and share no new documents. Explain what remains blocked if the review is mandatory. The other traveler can continue independently.

## Implementation plan

The [build prompts](./poros-build-prompts.md) start with a global UI change, followed by one prompt per phase. The [detailed engineering roadmap](./poros-engineering-roadmap.md) proposes nine milestones with dependencies, technology choices, suggested leads, effort estimates and acceptance tests. Use fictional data for the first working example while confirming service permissions and provider terms in parallel.

| Milestones | What the team should be able to demonstrate |
| --- | --- |
| [1. Form filling](./poros-engineering-roadmap.md#phase-1) | A traveler can inspect an AI-filled sample application, trace its sources and resolve a discrepancy. |
| [2–3. Accounts and the pass](./poros-engineering-roadmap.md#phase-2) | Two travelers can resume separate cases after a free preview and test purchase, with independent permissions and benefits. |
| [4–5. Visa service](./poros-engineering-roadmap.md#phase-4) | A coordinator and verified specialist can resolve a case and track an approved filing through the official outcome. |
| [6–7. Travel planning and booking](./poros-engineering-roadmap.md#phase-6) | A confirmed booking changes the itinerary, budget and any affected draft without overwriting a filed application. |
| [8. Proactive help](./poros-engineering-roadmap.md#phase-8) | Poros can respond to a disruption, preserve commitments and alert the right traveler. |
| [9. Release rehearsal](./poros-engineering-roadmap.md#phase-9) | The team can verify each enabled service, reconcile a failed request and pause a provider safely. |

## Open questions

The remaining questions need evidence from providers, specialists and the Poros team. They affect which services Poros can offer for a particular trip. The team can test the proposed flows with fictional cases while these checks are underway.

| Before offering | What remains open | Proposed evidence |
| --- | --- | --- |
| Identity verification and document storage | Which checks and retention periods apply to each document and market? How will withdrawal of consent work? | A reviewed policy for each market and tests of verification, deletion and withdrawal. |
| Visa preparation and filing | Who verifies the current rules, form versions, permitted assistance and authority to file? | A named owner, dated official sources, a schedule for rechecks and a successful test of each supported handoff. |
| Specialist support | What response time can partners meet for urgent cases? | Agreed coverage hours, expected turnaround and a tested escalation process. |
| Flights and hotels | Which providers support direct booking or external checkout? Who confirms reservations and handles changes and refunds? | Provider access and successful tests of confirmations, changes and refunds for each path. |
| Separate fees | When are government and partner fees due, who collects them and what can be recovered? | Documented terms per route and a checkout preview that identifies the payee and separate costs. |
