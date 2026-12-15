# Poros

[Open the live demo](https://poros-seven.vercel.app/)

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

Choose a destination with the side postcards, drag the deck, use the navigation arrows or open destination search. The center card opens the planner. Compare group totals, pick a destination, work through the document checklist and export a calendar reminder. A sample itinerary previews up to three days. Map pins and schedule entries select each other. Swap the morning activity, compare flight and stay options, or accept the companion's rainy-day suggestion.

The group download excludes spending and journal text. Trip drafts and a first name stay in local storage. **Sign in** labels a local demo profile. It provides no authentication. Use **Clear local trip data** from the account dialog to remove drafts. Avoid entering private information on a shared device.

## Checks

The unit suite and build do not require a browser. For browser checks, start the site first and use Chrome. To run against a different local server or Edge, set `POROS_URL` or `CHANNEL=msedge` for the browser tests.

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test:browser
node tests/route.mjs
$env:MOTION="on"
node tests/route.mjs
Remove-Item Env:MOTION
node tests/sound.mjs
node tests/audio-fallback.mjs
node tests/render.mjs 1440x900,768x1024,390x844 home,plan,prepare,itinerary,companion,pricing,sunset
```

The sound check plays through one complete surf loop. The fallback check disables Web Audio in an isolated phone viewport and tests playback with the browser's media player. Screenshots go in the ignored `tmp` folder.

## Assets and boundaries

- [Artwork notes](ARTWORK.md) record the built-in image generation prompts. The sailboat logo is an SVG interpretation of the supplied reference. The two postcard sheets provide ten illustrative, generated destination scenes.
- [The sound generator](scripts/soundscape.py) produces original stereo stems using NumPy, SciPy and lameenc. There is no third-party music or field-recording dependency. Regeneration is optional. The demo place stories use Microsoft Zira Desktop reading original scripts. Review voice distribution rights or commission final narration before commercial release.
- [The project log](PROJECT_STATUS.md) tracks what's done and what's left. Quotes, schedules, tours and conversations use example data. The site stores no travel documents and performs no visa decisions, external bookings, payments or account creation.
