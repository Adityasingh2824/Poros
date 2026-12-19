# Day plans and the travel companion

The free planner and the signed-in trip share [one planning engine](../lib/itinerary.ts). Nothing here books, pays, files or messages anyone. There are no live routes, opening hours, prices, weather or exchange rates.

## Run it

1. Follow [the isolated settings from Phase 3](phase-3.md#isolate-the-full-browser-suite) with an unused storage directory such as `tmp/phase6-objects-54339`. Use the same settings in every terminal.
2. Start `node scripts/db.mjs serve --temporary`, then run `node scripts/db.mjs seed` to apply all six migrations. Start `npm.cmd run worker`.
3. Run `npm.cmd run build`, then `npm.cmd run start -- -H 127.0.0.1 -p 3143`.
4. Run `npm.cmd run test:days`. It creates one new fictional trip and never resets the database. Set `$env:POROS_CAPTURE="1"` to refresh [the screenshots](previews/days/).
5. `node --test tests/itinerary.test.mjs` runs the [11 focused tests](../tests/itinerary.test.mjs) in memory, without a site.

To try it by hand, plan Vancouver to Auckland for 10–18 May 2027, save the trip and choose **Open day plan**. Without a database, the same planner works on the home page, where stays and needs last until you reload.

## What one edit changes

[The recorded example](previews/days/one-edit.json) swaps a late lunch for two travelers.

| | Before | After | Same edit sent again |
| --- | --- | --- | --- |
| Plan revision | 2 | 3 | 3 |
| Lunch | Hillside Dumplings, NZ$21 | Pier Chowder, NZ$32 | No change |
| Route to lunch | Local transport, 20 min | Walk, 5 min | No change |
| Next stop | 16:15 | 16:30 | No change |
| Planned cost in the download | $492.30 | $506.04 | No change |
| Fixed ferry ticket | 13:00 | 13:00 | 13:00 |

Every edit carries a unique ID. If a reply is lost, **Try again** sends the same ID, and the server recognizes it.

## What the data means

| Label | Where it appears | What it means |
| --- | --- | --- |
| Sample | Ten illustrated cities | Planning allowances in USD and approximate positions. Hours, prices and access aren't checked. |
| Simulated | Auckland, in test mode only | Fictional venues marked "(test)", with prices in NZD, hours and closures, and a made-up exchange rate |
| Yours | Anywhere | A stop, price or exchange rate a traveler entered |
| Open time | Every other city | No suggestion. Poros says it has no checked places and offers to add one you know. |

Travel times are straight-line distance with an allowance. Amounts without an exchange rate stay separate from the USD total.

## Rules

- **Days.** Plans cover up to 31 days. Flight times are local to each place, so a lost or repeated date at the date line is handled. Nothing is planned before landing or close to departure.
- **Protected stops.** Fixed bookings and flights move only with explicit approval. Pinned stops stay put until unpinned. If a change can't fit around them, it is refused with a reason.
- **Undo.** It restores the stops that edit changed and keeps later edits. If a later edit touched the same stop, undo that one first.
- **Companion.** Questions become [typed actions](../lib/companion.ts) on the current trip. A written question is matched by simple rules, not a language model. "$20" asks which currency when the local currency is also a dollar.
- **Location.** The page explains the request before the browser asks. The position stays on that screen. A starting point can always be chosen from the list.
- **Sharing.** All joined travelers can edit the shared plan. A traveler with an old copy gets the latest plan instead of overwriting it.
- **Privacy.** Stays, needs, notes and spending belong to one traveler. They never enter the shared plan or download. On the home page, stays and needs last only until reload. Deleting an account deletes them.
- **Narration.** Recordings play outside test mode only when their rights are marked cleared. None are, so the public site shows the written story and its source. The ocean returns to the traveler's volume after a pause, finish or failure.

## Limits and open decisions

- **Places.** Choose a licensed source for hours, prices, closures and accessibility. The test venues must never reach travelers.
- **Routes, maps, weather and exchange rates.** No provider is connected. Addresses are not geocoded, so travelers pick the closest listed place.
- **Narration.** The demo recordings use a desktop voice that isn't cleared for distribution. Clear it or commission new recordings.
- **Review.** Stories cite background sources but no editor has reviewed them. A fluent speaker should check [the phrases](../lib/local.ts).
- **Group editing.** Decide whether every traveler should be able to change shared bookings.
- **Language model.** One could choose among the same typed actions later. It needs its own evaluation and spending limit.
