# Private documents and specialist review

This local exercise uses fictional applications, qualifications, forms and prices. It cannot file, book, send an external message or take a real payment. Never provide a real document. The country and city names identify test routes only.

## Run the rehearsal

1. Use Node 24 and the project dependencies. Follow [the local stack setup](phase-3.md#start-the-simulator). For a production build use [the isolated rehearsal settings](phase-3.md#isolate-the-full-browser-suite), including the same local database, secret, storage path and application URL in each terminal. Choose an unused directory such as `tmp/phase4-objects-54339`. Use `POROS_TEST_MODE=1`, `POROS_CHECKOUT=local` and `POROS_MODEL_PROVIDER=disabled`.
2. Start `node scripts/db.mjs serve --temporary` in one terminal. Run `node scripts/db.mjs seed` against port 54339 to apply all four migrations and seed the fictional accounts. Start `npm.cmd run worker` in another terminal. A stopped worker leaves scans pending. If the worker cannot read a quarantined file, check that `POROS_STORAGE_DIR` matches in the worker and the site. Unavailable objects stay quarantined during retries. After retries are exhausted the traveler can remove the file and upload the example again.
3. Build with `npm.cmd run build` and run `npm.cmd run start -- -H 127.0.0.1 -p 3143` with the same settings. Keep the test outbox on loopback only.
4. Run `npm.cmd run test:reviews` in a separate terminal. The script creates a new group, confirms the pass with the local simulator and signs into separate Chrome contexts with test links and staff authenticator codes. The test does not reset the database. Set `$env:POROS_CAPTURE="1"` to save screenshots and the synthetic history under [previews/reviews](previews/reviews/). The older `test:accounts` command resets the configured database and object directory. Use a disposable instance for that command.
5. The [six focused tests](../tests/reviews.test.mjs) also run with `node --test tests/reviews.test.mjs`. They use in-memory database and object storage instances without a web server.

## Try the same flow manually

Open each account in a different browser profile using the [local outbox](http://127.0.0.1:3143/dev/outbox). The [fictional staff fixtures](../lib/server/seed.ts) contain the test authenticator seeds. The [browser rehearsal](../tests/reviews-browser.mjs) does this automatically.

| Session | Action | Expected result |
| --- | --- | --- |
| Lea, organizer and payer | Open the group trip and try a copied private link | The organizer sees the group trip. Another adult’s application, download and package remain private. |
| Inês, traveler | From an eligible active pass choose **Open private application**. Select the passport and conflicting invitation below one at a time. Refresh after each scan. | A family-name discrepancy pauses the application. The private form shows exact source versions. No profile identity is verified. |
| Sam, coordinator | Open **Work queue**, choose Ada and assign the review | The queue shows scope, deadline, urgency and the issue. It has no document text or field answers. |
| Inês | Try **Keep private**, then **Approve and share** after checking the recipient, versions, purpose, timing and price | Ada can view only the approved evidence. Sharing gives no submission permission. |
| Ada, specialist | Request a corrected invitation twice. Have Inês upload and approve the second and third versions separately. | A private third version cannot change Ada’s view. An old approval cannot release it. A late finding cannot resolve the new draft. |
| Inês and Sam | Change the form to 2026-B. Assign Ada again, then replace her with Ben. | Each change ends prior access. Inês must approve fresh sharing for each assignment. Ben initially sees no files. |
| Ben, specialist | Check the approved passport and matching third invitation and resolve the issue | This closes the issue and consumes one included benefit. Corrections cost $0.00. Ben’s access ends. |
| Inês | Confirm the private draft and declaration. Open the optional Kigali exercise. | The first permitted form can be downloaded as a private JSON practice package. The second case starts empty. A separate review needs a new quote and sharing decision. |

The group fixture goes from Toronto through an airside stop in Doha to Nairobi on 12–24 May 2027. Inês explicitly uses an ordinary passport issued by India, Indian nationality, Canadian residence, a family or friends visit and no existing permission. Lea uses a Brazilian passport and Brazilian nationality. No country is preselected for real users. The optional visit to Kigali requires explicit confirmation of a direct, two-day visit with unchanged personal facts and no existing permission. It has a separate fictional preparation and review rule, with no package or filing capability. It leaves the group itinerary unchanged.

The captured case shows the first 30 events at confirmation. The [31-event history](previews/reviews/history.json) includes the subsequent authorized practice download. Rejected attempts never issued new grants or findings. The [access tests](../tests/reviews.test.mjs) cover those denials separately.

## Supplied examples and expected extraction

Use the sample picker or upload the exact UTF-8 text files below. LF and CRLF endings are accepted. No scan, document conversion, model or public download service is contacted.

| File | Local outcome |
| --- | --- |
| [Passport extract](fixtures/reviews/passport.txt) | Inês María and de Sousa Lima remain intact. The same birth date appears as 23/04/1992 in edition A and 1992-04-23 in edition B. |
| [Conflicting invitation](fixtures/reviews/conflict.txt) | The family name differs. The issue goes to the coordinator. |
| [First correction](fixtures/reviews/correction.txt) | The mismatch remains. The original issue and price remain open. |
| [Second correction](fixtures/reviews/match.txt) | The name matches. The changed host address and invited name are marked in the private form. |
| [Unclear extract](fixtures/reviews/unclear.txt) | Required fields remain missing. The traveler must supply a clear file. |
| [Blocked scan](fixtures/reviews/blocked.txt) | The simulated scanner rejects and erases this harmless control. |

### Boundaries and open decisions

- The intake follows the [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) for layered checks. The sandbox accepts only supplied 4 KB-or-smaller text fixtures with an allowed extension, MIME type and digest. Unknown bytes are rejected before persistence. A private random object key, quarantine state, queued digest check and explicit scan verdict precede decoding. The scanner is a simulation. Integrity is checked again on reads.
- Local extraction reads the required identity and invitation fields from the supplied text, with page and line provenance. The edited host address is limited to fictional choices. Traveler declarations remain manual. There is no approved processor or OCR partner configured, so a processor comparison, accuracy on real scans and malware detection remain unevaluated.
- Files become inaccessible at expiry or removal. The hourly sweep and retryable erasure jobs remove stored bytes. Removal covers prior versions and revokes the assignment. Profile reuse is never inferred from extracted claims. Event history stores references, revision, participant, price and time, without answers or file text. The [sample history](previews/reviews/history.json) comes from the browser rehearsal.
- English editions 2026-A and 2026-B, their owners and reviewer qualifications are simulations. Production requires jurisdiction-specific permission, actual form review, credential checks, privacy and retention approval, private infrastructure and a vetted scanning service. Maps and scopes close at their review dates. Unmatched journeys stay in planning.
- The 30-day retention period, 48-hour review deadline, one seeded coordinator and $30.00 USD additional-review quote are exercise settings. The pass benefit is reserved at sharing and consumed only at resolution. The second application waits while it is reserved. A separate quote creates no financial transaction. Production pricing, cancellation, coverage alternatives, escalation staffing and service deadlines remain open.
