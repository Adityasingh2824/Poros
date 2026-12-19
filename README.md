# Poros

[Previously deployed demo](https://poros-seven.vercel.app/) / [Global planner preview gallery](docs/previews/global/README.md)

An illustrated, interactive trip planner built with Next.js, TypeScript, React, CSS, SVG and Web Audio. All artwork, fonts, environmental tracks and example tours are served locally.

[Watch the journey with sound](docs/previews/poros-journey.mp4) / [Desktop](docs/previews/desktop.webp) / [Tablet](docs/previews/tablet.webp) / [Phone](docs/previews/mobile.webp)

## Run

Use Node 24 and npm. In PowerShell, run the following from this folder.

```powershell
npm.cmd ci
npm.cmd run dev -- --hostname 127.0.0.1
```

Open [the local site](http://127.0.0.1:3000). For production output use `npm.cmd run build` followed by `npm.cmd start`.

## Try a journey

Select **Hear the ocean** to start the surf. The waveform button does the same on phones. Use the volume slider to change the level, then select **Mute ocean** to stop it. Poros remembers your volume and starts muted on every visit.

Select **How it works** to follow the boat between the islands and the planning tools. Scrolling back reverses the transitions. The pages stay level with reduced motion enabled.

Choose **Plan my trip** to start with blank travel details. The opening Japan postcard is an invitation. Dragging, swiping or using arrows explores other cards without editing the itinerary. Clicking a postcard makes a selection. **Explore destinations** searches beyond the ten cards.

Try São Paulo to Nairobi with a stop in Doha. Select two travelers, set a group budget in USD and choose **Continue**. Use fictional details for both travelers. **Preview my trip** shows which information is missing. **Check visa requirements** opens the traveler step directly for a complete route. The preview has no verified visa decisions.

**I’m flexible** compares example trips by budget and interests. For a sample with a flight, try London to Japan without intermediate stops. Swap, pin or undo a stop, add a fixed booking, compare flight and stay options or accept the companion’s rainy-day suggestion. Destinations without local examples start with open time, where travelers add places they know. See [day plans and the companion](docs/phase-6.md).

The group download excludes private traveler details, preparation tasks, spending and journal text. Local storage keeps the itinerary, preferences, journal, spending and demo first name. The passport issuer, document type, nationality, residence, visit purpose, host or hotel address, mobility and food needs, checklist and reminder last only in the current tab until reload. Use fictional information throughout. **Sign in** labels a local demo profile. It provides no authentication. Use **Clear local trip data** from the account dialog to remove drafts. Avoid entering private information on a shared device.

## Sample visa draft

Open **See a sample visa draft (test environment)** from the trip preview, or open `/visa-draft`. Two fictional sessions show a clean case and a surname conflict that goes through a simulated coordinator, a named specialist and two replacement invitations. Everything is synthetic and filing is off. See [the walkthrough](docs/visa-draft/README.md).

## Accounts (Phase 2)

Sign-in, saved trips and private applications need PostgreSQL and a few settings. Without them, the planner and free preview still work and sign-in says accounts aren't set up. For local setup with synthetic people, see [docs/accounts.md](docs/accounts.md): `npm run db:setup`, `db:serve`, `db:seed`, `worker`, then `dev`. Browser check: `npm run test:accounts` (it resets the local test database).

## Checks

The unit suite and build do not require a browser. `test:days` also needs the [local account setup](docs/phase-6.md#run-it). For browser checks, start the site first and use Chrome. To run against a different local server or Edge, set `POROS_URL` or `CHANNEL=msedge` for the browser tests.

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test:browser
npm.cmd run test:global
npm.cmd run test:visa
npm.cmd run test:days
npm.cmd run eval:visa
node tests/route.mjs
$env:MOTION="on"
node tests/route.mjs
Remove-Item Env:MOTION
node tests/sound.mjs
node tests/audio-fallback.mjs
node tests/render.mjs 1440x900,768x1024,390x844 home,plan,prepare,itinerary,companion,pricing,sunset
```

The sound check plays through one complete surf loop. The fallback check disables Web Audio in an isolated phone viewport and tests playback with the browser's media player. Screenshots go in the ignored `tmp` folder. To refresh the global gallery, set `$env:POROS_CAPTURE="1"` before running `npm.cmd run test:global`. The gallery uses synthetic examples.

## Assets and boundaries

- [Place data](docs/place-data.md) covers the GeoNames and OurAirports sources, attribution, search behavior and the optional refresh script. The application ships with the index and needs no lookup API keys.
- [Artwork notes](ARTWORK.md) record the built-in image generation prompts. The sailboat logo is an SVG interpretation of the supplied reference. The two postcard sheets provide ten illustrative, generated destination scenes.
- [The sound generator](scripts/soundscape.py) produces original stereo stems using NumPy, SciPy and lameenc. There is no third-party music or field-recording dependency. Regeneration is optional. The demo place stories use Microsoft Zira Desktop reading original scripts. Those rights aren’t cleared, so recordings play only in test mode. Other visitors get the written story and its source.
- [The project log](PROJECT_STATUS.md) tracks what's done and what's left. Quotes, schedules, tours and conversations use example data. The site stores no real travel documents and performs no visa decisions, filing, external bookings, payments or account creation. The sample visa draft uses supplied synthetic files only.
