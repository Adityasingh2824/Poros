# Poros place catalog

The route picker includes 250 country and territory entries, 31,853 city and populated place records and 9,052 airports with IATA codes in the 16 December 2026 snapshot. These are place names for planning. They establish no visa, transit, airline or booking coverage.

## Source credits

[GeoNames](https://www.geonames.org/export/) provides the [country list](https://download.geonames.org/export/dump/countryInfo.txt), [city subset](https://download.geonames.org/export/dump/cities15000.zip) and [first-level administrative names](https://download.geonames.org/export/dump/admin1CodesASCII.txt) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [dump documentation](https://download.geonames.org/export/dump/readme.txt) for inclusion criteria. Poros removes historical country entries and city subdivisions, edits a few display names, combines area names with cities, keeps selected fields and sorts cities by population. Country codes include the common user-assigned XK code for Kosovo. The picker uses the country list as a geographic vocabulary, without making claims about citizenship or how any authority recognizes a document.

[OurAirports](https://ourairports.com/data/) publishes its [airport data](https://davidmegginson.github.io/ourairports-data/airports.csv) in the public domain. Poros selects records with an IATA code, excludes closed fields and prioritizes scheduled service. A listed airport may have no flights for a particular route or date.

The local files retain the GeoNames attribution and license through this notice and the picker credits. Keep both credits with a redistributed build. Neither data source endorses Poros.

## Search behavior

- The country catalog ships with the UI. The first place search fetches the city and airport index from the same site. After it loads, typing, filtering, and selecting happen in the tab. Country selection and custom places also work if the index fails to load. A fresh offline visit still needs the app itself.
- Country IDs start with `c` followed by the country code. City IDs use `g` and the GeoNames ID. Airport IDs use `a` and the OurAirports record ID. The five columns of each compact index row store ID, name, country code, area or IATA code, and an alternate name or municipality.
- Search compares Unicode names, accent-insensitive spellings, codes, local aliases and area names. Aliases are selective. For example, search for Bali and select Ubud in Indonesia for the sample itinerary. Smaller settlements and some alternate scripts are absent. A custom entry uses the original spelling and an explicit country or territory. The ID uses the normalized name within that country. A custom entry has no linked illustration, narration, fare or entry source.
- For planning examples see the [global preview gallery](./previews/global/README.md). The ten selected destinations in [travel.ts](../lib/travel.ts) supply all sample itineraries. Test mode adds fictional venues in Auckland. Matching an exact sample city or its country enables the corresponding sample. Other cities in the same country keep their own route and journal.

## Refreshing the snapshot

Run these commands from the project root with Python 3 and Node 24. The first command downloads the four public files into the ignored `tmp` directory and rewrites [countries.json](../lib/countries.json), [places-index.json](../public/places-index.json) and [place-zones.json](../public/place-zones.json), which holds the GeoNames time zones. Pass `--offline` to reuse the local inputs.

```powershell
python scripts/build_places.py
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

Review changed counts, removed IDs, region names, license terms, airport codes and sample-city mappings before release. Update this snapshot description, then run `npm.cmd run test:global` against the local preview. The runtime does not fetch upstream data or send searches to either provider.
