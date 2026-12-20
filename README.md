<h1 align="center">
  <img src="public/mark.svg" width="38" alt=""> Poros
</h1>

<p align="center">
  An illustrated trip planner that keeps your daily schedule, cost estimates, and group itinerary in sync.
</p>

<p align="center">
  <a href="https://poros-seven.vercel.app/"><strong>Open the live planner</strong></a> ·
  <a href="docs/previews/global/README.md">Screenshot gallery</a> ·
  <a href="docs/previews/poros-journey.mp4">Video tour</a> ·
  <a href="#quick-start">Quick start</a>
</p>

[![Poros home page with destination postcards above an illustrated harbor and a red sailboat](docs/previews/global/after-1440-home.webp)](https://poros-seven.vercel.app/)

## Try a trip

Plan five days in **Singapore** for two travelers in the [public demo](https://poros-seven.vercel.app/). No sign-in is required.

1. Choose **Plan my trip** and set the route from **Mumbai** to **Singapore**. Add a second traveler and choose your dates.
2. Set a group budget and choose your interests. Select **Continue**, enter fictional traveler details, then select **Preview my trip**.
3. Select **Explore my itinerary**, open **Day 2**, and choose **Swap first activity**. Compare the revised route and cost, or ask the travel companion for a rainy-day alternative.
4. Write a note in **Journal**, then select **Download group itinerary**. The file leaves out journal entries, spending, and personal answers.

For a route with a stop, try [São Paulo → Doha → Nairobi](docs/previews/global/after-1440-filled.webp). Poros leaves time open wherever it has no sample activities, so you can add places you know.

> [!IMPORTANT]
> Use fictional data only. Prices and travel times are estimates. The [sample visa draft](https://poros-seven.vercel.app/visa-draft) shows how to trace answers to fictional documents and resolve a surname mismatch. Poros makes no visa decisions. Accounts, purchases, and filing are disabled on the public site.

## How the planner works

- **Place search.** The [bundled catalog](docs/place-data.md) covers 250 countries and territories, 31,853 cities and populated places, and 9,052 airports. The first search loads the city and airport index. Subsequent searches run in the browser.
- **Day plans.** Build up to 31 days around local flight times, pinned stops, and fixed bookings. The [planning engine](lib/itinerary.ts) updates the schedule, costs, and download together. See [what changes when two travelers swap lunch](docs/phase-6.md#what-one-edit-changes).
- **Travel companion.** The [rule-based companion](lib/companion.ts) uses your current trip to suggest changes. You can review an edit before applying it and undo it later.
- **Illustrations and sound.** Browse ten destination postcards, follow the sailboat as you scroll, or turn on **Hear the ocean**. Sound starts muted, and the page respects reduced-motion preferences.

**Browser storage.** The public planner saves your route, preferences, itinerary, journal, and spending on this device. Passport and residence answers, stay addresses, and personal needs clear on reload. On a shared device, open **Sign in**, choose **Clear this browser’s trip draft**, and confirm.

## Quick start

Use **Node.js 24** and **npm**. The public planner runs without a database, environment file, or API key.

```sh
git clone https://github.com/Adityasingh2824/Poros.git
cd Poros
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [127.0.0.1:3000](http://127.0.0.1:3000/). For a production build, stop the development server, run `npm run build`, then `npm start`. In Windows PowerShell, use `npm.cmd` if script execution is restricted.

## Local sandbox

The optional sandbox adds saved trips, invitations, private applications, and simulated service providers. It uses PGlite for local PostgreSQL, a background worker, and fictional accounts.

Stop the development server first. From the project root, run `npm run db:setup` once to create `.env.development.local`. Check that the settings point to your local test database. Start the following processes in order.

| Terminal | Command | Purpose |
| --- | --- | --- |
| 1 | `npm run db:serve` | Keep the local database running on port 54329. |
| 2 | `npm run db:seed` | Apply migrations and load fictional people and trips. |
| 2 | `npm run worker` | After seeding finishes, keep the worker running. |
| 3 | `npm run dev -- --hostname 127.0.0.1` | Start the app with the sandbox settings. |

[Sign in locally](http://127.0.0.1:3000/sign-in) as `lea@example.test` and open the link in the [local outbox](http://127.0.0.1:3000/dev/outbox). Test mode sends no email. Keep the outbox and test credentials local.

| Walkthrough | What to explore |
| --- | --- |
| [Accounts and trips](docs/accounts.md) | Invite travelers and see which details each person can access. |
| [Trip passes](docs/phase-3.md) | Compare individual offers, simulate checkout, and reconcile refunds. |
| [Document review](docs/phase-4.md) | Resolve a name mismatch and approve specific versions for a specialist. |
| [Filing and tracking](docs/phase-5.md) | Rehearse submission, appointments, and follow-ups with a test provider. |
| [Shared day plans](docs/phase-6.md) | Recover a lost edit without applying it twice. |
| [Flights and stays](docs/phase-7.md) | Give an organizer a spending limit, check a revised price and verify a simulated supplier confirmation. |

## Checks

Run the automated tests, TypeScript checks, and production build from the repository root.

```sh
npm test
npm run typecheck
npm run build
```

With Chrome installed, run `npm start` after the build and launch the browser checks in a second terminal. The Playwright tests default to `http://127.0.0.1:3000`. Set `POROS_URL` to change the address or `CHANNEL=msedge` to use Edge for the planner tests.

| Command | Coverage |
| --- | --- |
| `npm run test:browser` | Day edits, accessibility, pricing, and the travel companion |
| `npm run test:global` | Multi-stop routes, exports, and browser storage on desktop, tablet, and phone |
| `npm run test:visa` | Both [fictional visa cases](docs/visa-draft/README.md) |

Run `npm run eval:visa` to regenerate the [visa draft evaluation](docs/visa-draft/report.md) from fixtures. This check runs without a browser and reports any optional model results separately.

<details>
<summary>Additional browser and sandbox checks</summary>

Run the route, audio, and visual checks against a running site. The visual check uses Chrome and writes screenshots to `tmp/`.

```sh
node tests/route.mjs
node tests/sound.mjs
node tests/audio-fallback.mjs
npm run test:visual -- 1440x900,768x1024,390x844 home,plan,prepare,itinerary,companion,pricing,sunset
```

Set `MOTION=on` to exercise the animated route. Set `POROS_CAPTURE=1` when running `npm run test:global` to refresh the screenshot gallery.

**Use a disposable database and storage directory for sandbox checks.** `npm run test:accounts` resets database tables and deletes the configured object storage directory. Follow the [isolation guide](docs/phase-3.md#isolate-the-full-browser-suite) first.

```sh
npm run test:accounts
npm run test:passes
npm run test:reviews
npm run test:filing
npm run test:days
npm run test:bookings
```

</details>

## Code and credits

Poros uses **Next.js 16** with the App Router, **React 19**, and **TypeScript**. Explore the [routes and server actions](app/), [UI components](components/), [server logic](lib/server/), and [database migrations](db/migrations/).

[GeoNames and OurAirports](docs/place-data.md#source-credits) supply the place data. See the [artwork notes](ARTWORK.md) and [sound generator](scripts/soundscape.py) for the visual and audio assets. The public demo shows written stories while narration rights remain pending.

[Project history](PROJECT_STATUS.md) · [Engineering roadmap](docs/poros-engineering-roadmap.md) · [Configuration reference](.env.example)
