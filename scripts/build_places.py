"""Generate Poros search data. See docs/place-data.md for input licenses."""
import argparse
import csv
import io
import json
import math
import urllib.request
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
cache = root / "tmp"
sources = {
    "poros-cities.zip": "https://download.geonames.org/export/dump/cities15000.zip",
    "poros-countries.txt": "https://download.geonames.org/export/dump/countryInfo.txt",
    "poros-regions.txt": "https://download.geonames.org/export/dump/admin1CodesASCII.txt",
    "poros-airports.csv": "https://davidmegginson.github.io/ourairports-data/airports.csv",
}


def write(name, data):
    (root / name).write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf8")


def zones(cities, airports):
    """Time zone per country, with exceptions listed by place ID."""
    by_country = {}
    for r in cities:
        by_country.setdefault(r[8], []).append((float(r[4]), float(r[5]), r[17], "g" + r[0]))
    countries = {}
    places = {}
    for code, rows in by_country.items():
        names = {r[2] for r in rows}
        if len(names) == 1:
            countries[code] = names.pop()
            continue
        for *_, zone, uid in rows:
            places.setdefault(zone, []).append(uid)
        for a in airports:
            if a["iso_country"] != code:
                continue
            lat, lng = float(a["latitude_deg"]), float(a["longitude_deg"])
            # The nearest listed city in the same country. Close enough to prefill a choice the traveler can change.
            near = min(rows, key=lambda r: (r[0] - lat) ** 2 + ((r[1] - lng) * math.cos(math.radians(lat))) ** 2)
            places.setdefault(near[2], []).append("a" + a["id"])
    write("public/place-zones.json", {"countries": dict(sorted(countries.items())),
                                      "places": {z: " ".join(ids) for z, ids in sorted(places.items())}})


def build():
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline", action="store_true", help="Use files already cached in tmp")
    if not parser.parse_args().offline:
        cache.mkdir(exist_ok=True)
        for filename, url in sources.items():
            urllib.request.urlretrieve(url, cache / filename)

    countries = {}
    for line in (cache / "poros-countries.txt").read_text(encoding="utf8").splitlines():
        if line and not line.startswith("#"):
            code, _, _, _, name, *_ = line.split("\t")
            if code not in ("CS", "AN", "YU"):
                countries[code] = name
    countries.update({"XK": "Kosovo", "TR": "Türkiye", "CZ": "Czechia", "CI": "Côte d’Ivoire", "CV": "Cabo Verde"})
    with zipfile.ZipFile(cache / "poros-cities.zip") as z:
        rows = csv.reader(io.TextIOWrapper(z.open("cities15000.txt"), encoding="utf8"),
                          delimiter="\t", quoting=csv.QUOTE_NONE)
        cities = sorted((r for r in rows if r[8] in countries and r[7] != "PPLX"),
                        key=lambda r: -int(r[14] or 0))
    regions = {}
    for row in (cache / "poros-regions.txt").read_text(encoding="utf8").splitlines():
        code, name, *_ = row.split("\t")
        regions[code] = name
    # Key, title, country, region, alternative search text. The order breaks ties.
    places = []
    for row in cities:
        uid, name, ascii_name = row[:3]
        alias = ascii_name if name.casefold() != ascii_name.casefold() else ""
        region = regions.get(row[8]+"."+row[10], "")
        places.append(["g" + uid, name, row[8], region, alias])

    with (cache / "poros-airports.csv").open(encoding="utf-8-sig", newline="") as f:
        airports = [r for r in csv.DictReader(f) if r["iata_code"] and r["type"] != "closed"
                    and r["iso_country"] in countries]
    for r in sorted(airports, key=lambda a: a["scheduled_service"] != "yes"):
        places.append(["a"+r["id"], r["name"], r["iso_country"], r["iata_code"], r["municipality"]])
    if len(countries) < 240 or len(cities) < 15000 or len(airports) < 4000:
        raise ValueError("Catalog incomplete. Check the source files.")
    write("lib/countries.json", dict(sorted(countries.items())))
    write("public/places-index.json", places)
    zones(cities, airports)
    print(len(countries), "regions,", len(cities), "cities,", len(airports), "airports")


if __name__ == "__main__":
    build()
