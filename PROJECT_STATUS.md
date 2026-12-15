# Poros project log

Updated 15 December 2026

## Current state

The [Poros demo](https://poros-seven.vercel.app/) is live on Vercel. The [GitHub repository](https://github.com/Adityasingh2824/Poros) contains the source, media, tests and previews on `main`. The site uses sample travel data and stores trip drafts in the visitor's browser.

The [first production build](https://vercel.com/aditya-singhs-projects-b64c1d72/poros/7GV4mXsn5qRXJFRYLRkUNdSewjuJ) deployed [commit 5353926](https://github.com/Adityasingh2824/Poros/commit/5353926210dddc30f5af49b32f424af34e3bff89) on 15 December 2026. The public homepage, boat illustration, ocean track and Japan narration all returned HTTP 200 without authentication.

[Watch the journey with sound](docs/previews/poros-journey.mp4) / [Desktop](docs/previews/desktop.webp) / [Tablet](docs/previews/tablet.webp) / [Phone](docs/previews/mobile.webp)

## Latest changes

The live deployment passed the desktop and mobile browser checks, including the planner, itinerary, pricing, touch gestures, ocean playback, guide volume changes and native audio fallback. Automated accessibility checks reported no violations on the tested page.

- The boat leaves from the center of the harbor and sails between the [planning form and the island](docs/previews/planner.webp). The [map and day plan](docs/previews/itinerary.webp) now sit on opposite sides of the water. On phones the boat slows between panels, passing beside long forms to keep the controls clear.
- The island, documents, map, phone and trip pass move into place at different rates as you scroll. Scroll back to reverse them. The harbor changes from daylight to dusk as the boat docks. Reduced motion keeps the panels still.
- Consolidated three simultaneous startup fades into one. In a local Chrome test the ocean measured about −39 dBFS one second after activation, compared with −65 dBFS before the change. The control now indicates loading, allows cancellation and shows the selected volume as a percentage.
- If Web Audio cannot start, the browser plays the local surf track directly. This fallback supports volume, mute and guide ducking. The full seven-layer environmental mix needs Web Audio.

## Completed

- Used the 36-page AI Travel Companion plan to inform the flow. New Delhi is the default origin. Japan opens the experience. Singapore is included for the pilot described in the plan.
- Redrew the supplied three-color sailboat as SVG. Created and optimized the harbor, day and night environments, ten destination panoramas and travel postcards, miniature boat and map. [Artwork notes](ARTWORK.md) include the generation prompts.
- Connected postcard selection, drag, swipe, keyboard controls, place search and country-specific scenery to one trip state. Native scrolling drives the boat, with reduced-motion support and distinct phone and tablet layouts.
- Built budget recommendations, visa preparation tasks, official entry links, an exportable calendar reminder, a route map, sample flight and stay comparisons, schedule changes and private trip notes. Downloading the group itinerary excludes those notes and personal spending.
- Added a local demo profile, destination-specific drafts, example conversations, an optional rainy-day change and ten narrated tour samples.
- Implemented the $69 trip pass with 15% off the entire service fee from two travelers onward. The calculator shows the original fee, savings, final amount and exclusions.
- Added seven locally generated environmental stems, per-scene mixing, volume memory, narration ducking and background-tab suspension. Sound starts off.
- Kept all quotes, checklists, plans and assistant answers illustrative. No official approval, transaction or reservation is represented as complete.

## Verification

| Check                                                                                        | Result                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript, production build, four unit tests                                                | Passed                                                                                                                                                                 |
| Chrome desktop, tablet and phone screenshots                                                 | Reviewed all seven scenes                                                                                                                                              |
| Touch swipe, vertical pan, drag, keyboard rotation, mobile navigation                        | Passed                                                                                                                                                                 |
| Budget, checklist, calendar file, editable schedule, conversation, saved journal, fee totals | Passed                                                                                                                                                                 |
| Automated axe WCAG 2 A and AA checks on the main page                                        | No violations reported in the tested state                                                                                                                             |
| Boat clearance, docking, page width | Passed 73 scroll positions with standard and reduced motion at 1440 × 900, 1280 × 720, 1024 × 768, 768 × 1024, 390 × 844 and 360 × 700. All 876 samples passed. |
| Native audio fallback | Passed in a phone viewport with Web Audio disabled. Checked playback time, volume, mute, reuse, remembered level and opt-in on reload. |
| Local preview | Verified the 18-second MP4 includes a stereo recording of the Poros audio output. |
| Local sound and spoken tours                                                                 | Decoded all ten narrations. Verified 86 seconds of continuous output, overlapping surf buffers, seven layers, evening mix, guide ducking, mute and visibility handling |

## Remaining before a customer launch

- Replace the local profile with authentication, protected trip storage, permission-based group sharing and deletion controls. The demo saves data in this browser only.
- Replace price examples and the three-day itinerary preview with live availability, actual routes, reviewed place content, supplier terms and an operational booking workflow.
- Have authorized travel professionals review passport-specific eligibility, official sources and appointment workflows. There is no visa filing or upload in this demo.
- Add a live assistant, consent and support workflows, payment verification, receipts and refunds before offering paid trips.
- Review narration rights or commission final voices, fact-check destination images and stories, and conduct physical-device, cross-browser, assistive-technology and listening tests. Automated Chrome checks used emulated viewports and audio measurements.
- Confirm the customer-facing domain and release process before launch. See [the README](README.md) for local startup and test instructions.
