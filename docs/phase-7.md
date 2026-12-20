# Phase 7 · Flights, stays and booking permissions

This is a local simulation. Kite Air, Harborlight Stays and Wayfarer are fictional. The supplier page stays on the local site. No reservation, payment, cancellation, filing, email or provider request leaves the test environment. Prices, schedules and decision estimates are invented. Approval is never guaranteed.

## Try the two-person checkout

Use Node 24 and the [local account setup](accounts.md). For an existing development database, run `node scripts/db.mjs migrate` with that local database running. Migration 0008 retires unused flight grants on trips with transit stops because earlier grants did not record those stops. Confirmed reservations stay intact.

For a fresh local demo run `npm.cmd run db:setup`, keep `npm.cmd run db:serve` running, run `npm.cmd run db:seed`, then start `npm.cmd run worker` and `npm.cmd run dev -- --hostname 127.0.0.1` in separate terminals. Keep `POROS_TEST_MODE=1`, `POROS_BOOKINGS=local` and `POROS_CHECKOUT=local`. Setting bookings to `off` hides the link and blocks the service.

1. In separate browser profiles, [sign in locally](http://127.0.0.1:3000/sign-in) as `ines@example.test` and `lea@example.test` using the [test outbox](http://127.0.0.1:3000/dev/outbox). Open the seeded Toronto → Doha → Nairobi trip and select **Open bookings**.
2. As Inês, open **Booking permissions**. Choose Lea Ortiz, the return flight, the trip dates, USD 600 including taxes and fees, free cancellation through 1 May 2027 and a duration. Grant permission.
3. As Lea, select Inês alone and choose **Update offers**. Kite Flex costs $580, including $98 taxes and airport fees and $27 carrier charges. Choose it for approval with Lea as payer. Approve the payment separately.
4. Before sending, withdraw in Inês’s browser. Use Lea’s still-open checkout. The server rejects the purchase. Grant again and refresh Lea’s page to continue.
5. Try one scenario per request. Under **Simulate a supplier change or timeout**, apply a price or date change, then recheck and book. $620 exceeds the limit. A revised offer needs personal approval and new payment approval. Restore sample terms with the same menu and close the unfinished request to start over. For a timeout, choose the lost reply, send once, then use **Check supplier status**. The worker can also look up the original operation.
6. After ticket issuance, try Harborlight House with the sold-out response. **Compare alternatives** keeps the ticket and shows the remaining budget. A replacement stay requires approval. Contact the original supplier separately to release an existing stay. Both costs count until a verified refund arrives.
7. On a traveler without an active stay, prepare Wayfarer checkout. Only that traveler can open the local supplier page and approve the total. Return to bookings and verify its code. An unused checkout can close only after the provider confirms there was no purchase.

## Evidence and boundaries

- Run `npm.cmd test`, `npm.cmd run typecheck` and `npm.cmd run build`. The [booking tests](../tests/bookings.test.mjs) use isolated in-memory databases. They include stale approvals, overlapping attempts, provider messages, independent budgets, private drafts and a byte-for-byte comparison of a filed package.
- Follow the [disposable browser setup](phase-3.md#isolate-the-full-browser-suite) for a production build. Use a new storage directory. The accounts suite clears its configured database and storage. Run it first. Run `npm.cmd run test:bookings` on loopback with the worker and the local pass provider. This creates a fresh synthetic paid group, exercises two sessions and checks layout and accessibility at 1440 and 390 px. Set `POROS_CAPTURE=1` for screenshots under `tmp/bookings/`.
- The booking view counts the net pass payment and USD purchases the viewer took part in. Pending amounts, other currencies and day estimates stay separate. The day plan is never proof of purchase. An issued flight updates shared times only for the entire group on matching dates with known times. Confirmed stays update each affected traveler’s private route. An address notice ends stale review and unsent filing approvals on affected document drafts. A submitted package stays frozen. The traveler must check the permitted reporting route.
- The existing adult trip membership model identifies the organizer. Each grant covers one purchase with a maximum per traveler. The direct supplier receives route, dates, names and limits plus operation references and a terms fingerprint. No visa answers, scans, consent records, contact details or private budget are included. A booking grants no cancellation, extra charge, sharing or filing rights.

## Access still needed

| Candidate | Unverified actions |
| --- | --- |
| Duffel flights | Search, reprice, hold and expire, collect payment, create and reconcile orders, verify ticket issuance, enforce individual limits, change, cancel and refund |
| Booking.com direct stays | Search, confirm full charges and cancellation terms, reprice, create and reconcile reservations, verify confirmations, enforce delegated limits, change, cancel and refund |
| Booking.com checkout | Authorized links and attribution, traveler checkout, provider lookup or verified notifications, independent evidence checks and after-sales support |

These are candidates only. Provider accounts, contracts, data-use permissions, credentials, verified records and support responsibilities remain open. No live integration, exchange rate or automatic reporting channel is assumed.

## Files for review

| Area | Files |
| --- | --- |
| Signed-in pages and actions | `app/trips/[id]/page.tsx`, `app/trips/[id]/bookings/page.tsx`, `app/sandbox/supplier/[id]/page.tsx`, `app/booking-actions.ts`, `app/bookings.css` |
| Offer, reservation and private draft screens | `components/account/BookingOffer.tsx`, `components/account/Reservations.tsx`, `components/account/Documents.tsx` |
| Offers, permissions, supplier checks and trip changes | `lib/booking.ts`, `lib/server/bookings.ts`, `lib/server/booking-view.ts`, `lib/server/booking-effects.ts`, `lib/server/suppliers.ts`, `db/migrations/0008_booking_routes.sql` |
| Checks | `package.json`, `tests/accounts.test.mjs`, `tests/bookings.test.mjs`, `tests/bookings-browser.mjs` |
| Handoff | `PROJECT_STATUS.md`, `README.md`, `docs/phase-7.md` |
