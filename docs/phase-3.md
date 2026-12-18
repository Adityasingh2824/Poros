# Phase 3 local walkthrough

Use fictional people and dates. No real visa services are enabled. The examples below test software behavior and have no standing as immigration advice.

## Start the simulator

Use Node 24, install the locked dependencies with `npm.cmd ci` on a fresh checkout and follow the [Phase 2 setup](accounts.md). The application, database and worker run in separate terminals.

1. Run `npm.cmd run db:setup` once. Check that the local development settings point to the disposable PostgreSQL instance and set `POROS_TEST_MODE=1`. Leave `POROS_CHECKOUT` unset or set it to `local`. Keep the optional model adapter off.
2. Start `npm.cmd run db:serve`. In another terminal run `npm.cmd run db:seed` to apply all three migrations and seed fictional accounts. For an existing development database, `node scripts/db.mjs migrate` applies just the migrations.
3. Run `npm.cmd run worker` and `npm.cmd run dev -- --hostname 127.0.0.1`. Open [the local planner](http://127.0.0.1:3000/). Use [the test outbox](http://127.0.0.1:3000/dev/outbox) to open the latest link for each synthetic account in its own browser profile.
4. Run `npm.cmd run test:passes` for the two-person rehearsal. Set `$env:POROS_CAPTURE="1"` in that terminal to refresh the screenshots. This test creates new fictional accounts and trips. It refuses nonlocal URLs and blocks browser requests to other origins.

### Isolate the full browser suite

The pre-existing `test:accounts` suite **truncates its database and clears its configured object storage**. Use a disposable instance for it. For this review the database ran in memory with `node scripts/db.mjs serve --temporary` on port 54339. This leaves `.data/pglite` alone. The script below shows the settings for a local production build. Start with `npm.cmd run db:setup` to generate a development secret, then use the same settings in the migration, worker, site and browser test terminals. Pick an unused temporary storage directory.

```powershell
$env:DATABASE_URL = "postgres://postgres@127.0.0.1:54339/postgres?sslmode=disable"
$env:POROS_SECRET_KEY = (Get-Content .env.development.local | Where-Object { $_ -match '^POROS_SECRET_KEY=' }) -replace '^POROS_SECRET_KEY=', ''
$env:POROS_TEST_MODE = "1"
$env:POROS_CHECKOUT = "local"
$env:POROS_STORAGE_DIR = "tmp/phase3-objects-54339"
$env:POROS_APP_URL = "http://127.0.0.1:3143"
$env:POROS_URL = $env:POROS_APP_URL
$env:POROS_ALLOW_TEST_OUTBOX = "1"
$env:POROS_MODEL_PROVIDER = "disabled"
```

Run `node scripts/db.mjs seed`, then start `npm.cmd run worker` and `npm.cmd run start -- -H 127.0.0.1 -p 3143` in separate terminals after building. Keep the test outbox restricted to the loopback server. Run `test:accounts` before `test:passes` because the former resets the fixtures. Stop the test processes when finished.

## Try the journey

1. Select **London, United Kingdom → Paris, France** using the city entries. Choose 12–16 May 2027, two travelers, a $3,200 group budget, an easy pace, culture and food. Use ordinary passports. For this exercise both people reside in the UK, travel for tourism and have no existing permission. Select the issuing country and nationality separately.
2. Use India for the first fictional traveler and Portugal for the second. The [free planner preview](previews/pass/public-preview.png) shows different simulated entry paths, personal tasks, services, a sample day and estimated travel costs. No sign-in, upload or card is needed.
3. Sign in, explicitly save the route and invite the companion. Anonymous identity answers stay in the open tab. After joining, each adult saves their own answers on the trip page. Open **View preview & pass** in each account. The companion chooses **Agree to my group pass**. This shares a service list with the organizer for checkout. The organizer cannot see their passport, answers or private case.
4. Refresh the organizer’s preview. Select **Review & pay $117.30 in test mode**, then **Simulate payment**. The provider records the result separately. The return page stays pending until **Check payment status** or the worker reconciles the receipt. A retry checks the same operation. To try a changed offer, edit a companion’s answer before paying and revisit checkout. Close the obsolete session without paying and check its status before accepting a new offer.
5. From the first traveler’s active pass, expand **Simulate a route change or refusal**. Try the unresolved attempt. No choice is available until the simulated provider confirms whether submission occurred. When it confirms no submission, either accept the named alternative or refund the pass. This exercise ends the affected pass only after the worker verifies the refund. Refresh the page if the request is still pending. The group budget after passes becomes $3,141.35. The companion retains a $58.65 pass and one included review.
6. Use a new trip to try the other choice or a simulated refusal after submission. Accepting a route never authorizes sharing a file, filing or making a purchase. An official refusal is outside the pre-submission refund path.

## Fictional rule register P3-01

[Versioned rules](../lib/coverage.ts) are independent of search, artwork and fares. The two synthetic routes are London → Paris with UK residence and Toronto → Doha → Nairobi with Canadian residence and airside transit. Both support tourism or visiting family or friends for 1–30 days. In these exercises, use matching nationality and passport issuer, an ordinary passport, and no existing permission. The example review is due 18 December 2027. Dates must be current and inside the fictional effective period. After expiry, re-review the fixtures before relying on the exercise.

| Synthetic passport issuer | Simulated result | Traveler action |
| --- | --- | --- |
| India | Visitor visa | Attend an appointment. Two fictional filing desks are available. |
| Brazil | eVisa | Check and sign. The single desk has no replacement. |
| Portugal | Travel authorization | Apply personally. Poros cannot file. |
| New Zealand | Visa-free visit | Complete a separate arrival card. |
| Canada | Mandatory personal step | Attend and submit in person. |

The register holds source, owner, review dates, effective periods and versions separately for the rule, each permitted service and the filing desks. Missing facts prompt questions. Stale, conflicting or uncertain requirements are held for assessment. Other routes keep the planning path. A pass includes one review with corrections through resolution, usable only where review is permitted. Full review operations, actual filing, booking and messaging are outside this phase.

## Payment boundaries

- [Offers](../lib/server/offers.ts) derive prices and service lists from current trip membership, ordered legs and private facts. A server fingerprint binds terms, travelers, rule evidence and amounts. The organizer pays for the joined group. The paid allocation is fixed for this purchase. Late additions are outside this exercise.
- [Orders and events](../lib/server/payments.ts) save the pending operation before checkout and verify provider evidence before activation. The local provider writes a signed receipt. Real card fields are absent. [Pass resolution](../lib/server/passes.ts) requires the affected traveler and current terms. Refunds use the original charge, payer and allocation. Provider events and business operations are deduplicated independently. Government and supplier fees have a separate ledger. Staff access, document approvals and sample cases are unchanged.
- [Stripe test mode](../lib/server/provider.ts) is optional. It requires `POROS_TEST_MODE=1`, `POROS_CHECKOUT=stripe`, `STRIPE_TEST_SECRET_KEY` with the test prefix and `STRIPE_TEST_WEBHOOK_SECRET` in the server and worker. Use [hosted Checkout](https://docs.stripe.com/api/checkout/sessions/create) and forward signed test events to `/api/checkout/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `refund.created` and `refund.updated`. Live events and live keys are rejected. The raw body is verified with the Stripe SDK. A signed event or authenticated provider lookup must match the recorded operation. Creation retries use the [same idempotency key](https://docs.stripe.com/api/idempotent_requests). Unknown creation outcomes older than 23 hours require operator reconciliation. [Partial refunds](https://docs.stripe.com/api/refunds/create) reference the original PaymentIntent.
- No merchant credentials or signed external webhook delivery were available here. Tests used the installed SDK with synthetic signatures and mocked HTTP responses. A merchant test run, verified route sources and partner authority, separate fee terms and retention sign-off for financial records remain open. Do not enable live commitments from these examples.
