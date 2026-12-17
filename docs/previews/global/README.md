# Poros global planner review

The updated planner starts with an open question. Visitors can keep browsing Japan and the other postcards while a saved trip stays intact.

[![The new Poros planner with São Paulo, Doha and Nairobi selected](./after-1440-filled.webp)](./after-1440-filled.webp)

## Before and after

These screenshots use local builds in headless Chrome with reduced motion at 1440 × 900, 768 × 1024 and 390 × 844. The earlier interface is from commit `ab036ab`. It opened with New Delhi and Japan selected. The comparison uses its closest screens where a direct equivalent did not exist. Its document checklist served as the passport selector and its trip summary had no availability message for unverified routes.

| Screen | Previous demo | Global planner |
| --- | --- | --- |
| Opening harbor | [Desktop](./before-1440-home.webp) / [Tablet](./before-768-home.webp) / [Phone](./before-390-home.webp) | [Desktop](./after-1440-home.webp) / [Tablet](./after-768-home.webp) / [Phone](./after-390-home.webp) |
| First planner visit | [Desktop](./before-1440-route.webp) / [Tablet](./before-768-route.webp) / [Phone](./before-390-route.webp) | [Desktop](./after-1440-route.webp) / [Tablet](./after-768-route.webp) / [Phone](./after-390-route.webp) |
| Route with dates and two travelers | [Desktop](./before-1440-filled.webp) / [Tablet](./before-768-filled.webp) / [Phone](./before-390-filled.webp) | [Desktop](./after-1440-filled.webp) / [Tablet](./after-768-filled.webp) / [Phone](./after-390-filled.webp) |
| Traveler information | [Desktop](./before-1440-visa.webp) / [Tablet](./before-768-visa.webp) / [Phone](./before-390-visa.webp) | [Desktop](./after-1440-traveler.webp) / [Tablet](./after-768-traveler.webp) / [Phone](./after-390-traveler.webp) |
| Trip preview and entry coverage | [Desktop](./before-1440-summary.webp) / [Tablet](./before-768-summary.webp) / [Phone](./before-390-summary.webp) | [Desktop](./after-1440-coverage.webp) / [Tablet](./after-768-coverage.webp) / [Phone](./after-390-coverage.webp) |
| Airport search | Unavailable | [Desktop](./after-1440-search.webp) / [Tablet](./after-768-search.webp) / [Phone](./after-390-search.webp) |
| Selected destination beyond the postcards | Unavailable | [Desktop](./after-1440-destination.webp) / [Tablet](./after-768-destination.webp) / [Phone](./after-390-destination.webp) |
| Journal without a sample itinerary | Unavailable | [Desktop](./after-1440-journal.webp) / [Tablet](./after-768-journal.webp) / [Phone](./after-390-journal.webp) |
| Custom place | Unavailable | [Desktop](./after-1440-custom.webp) / [Tablet](./after-768-custom.webp) / [Phone](./after-390-custom.webp) |
| Long destination name | Unavailable | [Desktop](./after-1440-long-name.webp) / [Tablet](./after-768-long-name.webp) / [Phone](./after-390-long-name.webp) |

The earlier filled example uses London, one of the available origins. The new example uses São Paulo to Nairobi via Doha for two fictional travelers. The first uses a passport issued by Portugal and lives in Canada. The second uses a document issued by New Zealand and lives in the United Kingdom. All prices and personal details in the screenshots are illustrative.

## What the preview supports

- Search the [worldwide catalog](../../place-data.md), reverse a route and its stops, add an unlisted place, manage a budget and keep a journal. A listed place does not establish service availability.
- Japan, Italy, Indonesia, France, Switzerland, Thailand, Australia, Singapore, the United Arab Emirates and Greece each have a sample city with local artwork, an itinerary and a narrated guide. A country or its exact sample city can show that example. Other cities and airports can be selected without borrowing a nearby tour. A sample fare requires a supported sample origin and a matching example without intermediate stops.
- There are no verified route-specific visa decisions, live fares, external filings, payments or bookings. An official guidance link, where shown, is a reference for the traveler. Specialist and filing partnerships remain open.

## Reproduce the gallery

Start a local build as described in the [README](../../../README.md). In a separate PowerShell window, set `POROS_URL` if the port differs. Run the following from the repository root to update the after screenshots.

```powershell
$env:POROS_CAPTURE="1"
npm.cmd run test:global
```
