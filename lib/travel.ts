import { countryByCode, locationLabel, type Location } from "./geo.ts";

export const themes = ["Culture", "Food", "Nature", "Beaches"] as const;
export type Theme = (typeof themes)[number];

export type Destination = {
  id: string;
  name: string;
  city: string;
  code: string;
  accents: Theme[];
  flight: number;
  daily: number;
  sights: [string, string, string];
  indoor: string;
  meal: string;
  thanks: string;
  story: string;
  authority: string;
};
export const destinations: Destination[] = [
  {
    id: "japan",
    name: "Japan",
    city: "Tokyo",
    code: "JP",
    accents: ["Culture", "Food"],
    flight: 495,
    daily: 114,
    sights: ["Sensō-ji temple", "Ueno Park", "Meiji Shrine"],
    indoor: "Tokyo National Museum",
    meal: "Vegetable tempura and soba",
    thanks: "Arigatō gozaimasu",
    story:
      "Welcome to Asakusa. Look up at the enormous red lantern at the entrance to Sensoji. The shops along the approach carry on a tradition of serving visitors to the temple. Take your time on this walk. Look for the little stalls where cakes are baked in the shape of lanterns.",
    authority: "https://www.mofa.go.jp/j_info/visit/visa/index.html",
  },
  {
    id: "italy",
    name: "Italy",
    city: "Rome",
    code: "IT",
    accents: ["Culture", "Food"],
    flight: 530,
    daily: 131,
    sights: ["The Colosseum", "Villa Borghese", "Piazza Navona"],
    indoor: "Capitoline Museums",
    meal: "Cacio e pepe in Monti",
    thanks: "Grazie",
    story:
      "Here in Rome, pause outside the Colosseum. Look at the rows of stone arches, rising above one another. Imagine the streams of spectators making their way through these entrances on a busy afternoon in ancient Rome.",
    authority: "https://vistoperitalia.esteri.it/?lang=en_EN",
  },
  {
    id: "indonesia",
    name: "Indonesia",
    city: "Ubud",
    code: "ID",
    accents: ["Nature", "Beaches"],
    flight: 330,
    daily: 59,
    sights: ["Ubud Palace", "Campuhan Ridge", "Tegallalang terraces"],
    indoor: "Neka Art Museum",
    meal: "Gado-gado at a local warung",
    thanks: "Terima kasih",
    story:
      "In the heart of Ubud, look closely at the carved stone gates of the palace. Notice the leaves, flowers and faces. The gardens and courtyards bring the shapes of the surrounding landscape into the architecture.",
    authority: "https://evisa.imigrasi.go.id/",
  },
  {
    id: "france",
    name: "France",
    city: "Paris",
    code: "FR",
    accents: ["Culture", "Food"],
    flight: 570,
    daily: 153,
    sights: ["The Eiffel Tower", "Luxembourg Gardens", "Montmartre"],
    indoor: "Musée d’Orsay",
    meal: "A buckwheat galette",
    thanks: "Merci",
    story:
      "From the banks of the Seine, look toward the Eiffel Tower. Follow the iron lattice as it curves toward the sky. Built for the World’s Fair, the tower became a symbol of Paris. Watch how the light slips between the beams.",
    authority: "https://france-visas.gouv.fr/en/",
  },
  {
    id: "switzerland",
    name: "Switzerland",
    city: "Lucerne",
    code: "CH",
    accents: ["Nature", "Culture"],
    flight: 685,
    daily: 198,
    sights: ["Chapel Bridge", "Lake Lucerne", "The old town"],
    indoor: "Swiss Museum of Transport",
    meal: "Golden potato rösti",
    thanks: "Danke",
    story:
      "At Lucerne’s Chapel Bridge, take a look up into the roof. Painted panels tell stories from the city’s past. Now turn toward the water tower and watch its reflection move with the current.",
    authority: "https://www.sem.admin.ch/en/entry-requirements-by-nationality",
  },
  {
    id: "thailand",
    name: "Thailand",
    city: "Bangkok",
    code: "TH",
    accents: ["Food", "Beaches"],
    flight: 205,
    daily: 65,
    sights: ["Wat Arun", "Lumphini Park", "The flower market"],
    indoor: "Bangkok National Museum",
    meal: "Basil tofu and rice",
    thanks: "Khop khun",
    story:
      "From the river, look for the tall spire of Wat Arun, the Temple of Dawn. As you draw closer, the surface breaks into patterns of colored porcelain. Look for little flowers in the mosaic.",
    authority: "https://www.thaievisa.go.th/",
  },
  {
    id: "australia",
    name: "Australia",
    city: "Sydney",
    code: "AU",
    accents: ["Nature", "Beaches"],
    flight: 700,
    daily: 146,
    sights: ["Sydney Opera House", "Bondi Beach", "The Rocks"],
    indoor: "Art Gallery of New South Wales",
    meal: "A garden picnic by the harbor",
    thanks: "Thank you",
    story:
      "From Circular Quay, notice the curved shells of the Sydney Opera House. As you walk around the harbor, they seem to open like sails. Look closely where the light catches the tiny tiles on the roof.",
    authority:
      "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-finder",
  },
  {
    id: "singapore",
    name: "Singapore",
    city: "Singapore",
    code: "SG",
    accents: ["Food", "Culture", "Nature"],
    flight: 215,
    daily: 88,
    sights: ["Gardens by the Bay", "Kampong Glam", "Singapore Botanic Gardens"],
    indoor: "National Gallery Singapore",
    meal: "Vegetarian laksa at a hawker centre",
    thanks: "Terima kasih",
    story:
      "At Gardens by the Bay, stand beneath one of the Supertrees. Look for the plants growing up its frame. These vertical gardens bring the canopy of a forest into the middle of the city. Look up to find the walkway between the trees.",
    authority:
      "https://www.ica.gov.sg/enter-transit-depart/entering-singapore/visa_requirements",
  },
  {
    id: "uae",
    name: "United Arab Emirates",
    city: "Dubai",
    code: "AE",
    accents: ["Beaches", "Culture"],
    flight: 235,
    daily: 102,
    sights: ["Dubai Creek", "Kite Beach", "Al Fahidi"],
    indoor: "Etihad Museum",
    meal: "Falafel and fresh flatbread",
    thanks: "Shukran",
    story:
      "Beside Dubai Creek, look for wooden boats crossing the water. These are abras. For generations, people have crossed between the markets on either bank, carrying the sounds of trading from one side to the other.",
    authority:
      "https://u.ae/en/information-and-services/visa-and-emirates-id/Visa-information/do-you-need-an-entry-permit-or-a-visa-to-enter-the-uae",
  },
  {
    id: "greece",
    name: "Greece",
    city: "Athens",
    code: "GR",
    accents: ["Beaches", "Culture"],
    flight: 460,
    daily: 112,
    sights: ["The Acropolis", "Plaka", "The ancient Agora"],
    indoor: "Acropolis Museum",
    meal: "Stuffed vine leaves in Plaka",
    thanks: "Efcharistó",
    story:
      "In Athens, turn toward the Acropolis. For centuries, the rocky hill has given the city a gathering point. Look for the long line of marble columns that frame the sky at the top of the hill.",
    authority: "https://www.mfa.gr/en/visas/",
  },
];
export type Card = Pick<Destination, "name" | "code" | "id">;
export function place(id: string) {
  return destinations.find((d) => d.id === id);
}
export function countryPlace(d: Card) {
  return countryByCode(d.code)!;
}
const sampleCities: Record<string, string> = {
  JP: "g1850147",
  IT: "g3169070",
  ID: "g1622846",
  FR: "g2988507",
  CH: "g2659811",
  TH: "g1609350",
  AU: "g2147714",
  SG: "g1880252",
  AE: "g292223",
  GR: "g264371",
};
export function sampleFor(to: Location | null) {
  if (!to) return;
  return destinations.find(
    (d) =>
      d.code === to.code &&
      (to.kind === "country" ||
        (to.kind === "city" && to.id === sampleCities[d.code])),
  );
}
export function photo(d: Card) {
  return d.id === "world" ? "/art/sea.webp" : "/places/" + d.id + ".webp";
}
export function label(d: Card) {
  return d.id === "uae" && d.name === "United Arab Emirates" ? "UAE" : d.name;
}
export const money = (n: number, exact = false) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: exact ? 2 : 0,
    maximumFractionDigits: exact ? 2 : 0,
  }).format(n);

// Work in integer cents so the group saving is applied exactly once.
export function passPrice(count: number) {
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(count * 6900))
    throw new RangeError("Choose a valid number of travelers.");
  const base = 6900;
  const each = count >= 2 ? (base * 85) / 100 : base;
  return { currency: "USD" as const, each, total: count * each, discount: count * (base - each) };
}
export function pricing(count: number) {
  const { total, discount } = passPrice(count);
  return {
    original: (total + discount) / 100,
    saved: discount / 100,
    total: total / 100,
  };
}
export type Traveler = {
  passport: string;
  residence: string;
  nationality: string;
  docType: string;
  purpose: string;
  hostAddress: string;
  existingPermission: string;
  transit: string[];
  checks: number[];
  reminder: string;
};
export function emptyTraveler(): Traveler {
  return {
    passport: "",
    residence: "",
    nationality: "",
    docType: "",
    purpose: "",
    hostAddress: "",
    existingPermission: "",
    transit: [],
    checks: [],
    reminder: "",
  };
}
export type Trip = {
  from: Location | null;
  to: Location | null;
  stops: Location[];
  travelers: Traveler[];
  start: string;
  end: string;
  people: number;
  budget: number;
  themes: Theme[];
  pace: "Easy" | "Balanced" | "Full";
  direct: boolean;
  hotel: boolean;
  indoor: boolean[];
  day: number;
  notes: string[];
  spent: number[];
};
export const emptyPlan = {
  indoor: [] as boolean[],
  day: 0,
  notes: [] as string[],
  spent: [] as number[],
  direct: false,
  hotel: false,
};
export const defaults: Trip = {
  from: null,
  to: null,
  stops: [],
  travelers: [emptyTraveler()],
  start: "",
  end: "",
  people: 1,
  budget: 1500,
  themes: ["Culture"],
  pace: "Balanced",
  ...emptyPlan,
};
export function days(trip: Trip) {
  if (!trip.start || !trip.end) return 5;
  const difference = Date.parse(trip.end) - Date.parse(trip.start);
  return Number.isFinite(difference)
    ? Math.max(1, 1 + difference / 86400000)
    : 5;
}
export function locations(t: Trip) {
  return [t.from, ...t.stops, t.to].filter((p): p is Location => !!p);
}
export function routeIssue(t: Trip) {
  if (!t.from) return "Choose where you’re leaving from.";
  if (!t.to) return "Choose where you’re going or explore a few ideas.";
  if (t.from.id === t.to.id)
    return "Choose two different places. They can be in the same country.";
  if (locations(t).some((p, i, a) => i > 0 && p.id === a[i - 1].id))
    return "A stop must differ from the places on either side.";
  if (!!t.start !== !!t.end) return "Choose both dates or use flexible dates.";
  if (t.start && t.end < t.start)
    return "Return on or after your departure date.";
  return "";
}
const dateRange = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
export function travelDates(t: Trip) {
  if (!t.start && !t.end) return "Flexible dates";
  if (!t.start || !t.end || t.end < t.start) return "Choose both dates";
  return dateRange.formatRange(new Date(t.start), new Date(t.end));
}
export function missingDetails(p: Traveler) {
  return [
    !p.passport && "issuing country",
    !p.docType && "passport type",
    !p.residence && "residence",
    !p.purpose && "visit purpose",
    p.docType &&
      p.docType !== "Ordinary passport" &&
      !p.nationality &&
      "nationality",
  ]
    .filter(Boolean)
    .join(", ");
}
export const entryNotice =
  "We haven't verified the entry requirements for this trip yet. You can keep planning while you check with the issuing authority.";
// A small set of fictional sample fares. Other origins and multi-leg trips have no fare.
const fareFactors: Record<string, number> = {
  g1261481: 1,
  g1275339: 0.95,
  g1277333: 1.03,
  g1880252: 0.75,
  g2643743: 1.24,
  g5128581: 1.45,
  g2147714: 1.2,
  g292223: 0.9,
};
export function estimate(d: Destination, trip: Trip) {
  const { people, from, pace, hotel, direct } = trip;
  const n = days(trip);
  const factor =
    from && from.code !== d.code && !trip.stops.length && fareFactors[from.id];
  const flight = factor
    ? Math.round(d.flight * factor) + (direct ? 85 : 0)
    : null;
  const guests = trip.travelers.filter((p) => p.hostAddress.trim()).length;
  const rooms = Math.ceil((people - guests) / 2);
  const room = Math.round(d.daily * 0.58) + (hotel ? 32 : 0);
  const extras =
    Math.round(d.daily * 0.42) +
    (pace === "Easy" ? -5 : pace === "Full" ? 18 : 5);
  const visits =
    trip.indoor.slice(0, Math.min(n, 3)).filter(Boolean).length * 12;
  const travel =
    people * ((flight ?? 0) + n * extras + visits) + room * (n - 1) * rooms;
  const fee = pricing(people).total;
  return {
    flight,
    room,
    rooms,
    extras,
    travel,
    fee,
    total: travel + fee,
    partial: flight === null,
  };
}
export function ranked(trip: Trip) {
  return destinations
    .filter(
      (d) =>
        trip.from?.id !== sampleCities[d.code] &&
        trip.from?.id !== "c" + d.code &&
        trip.stops.at(-1)?.id !== "c" + d.code,
    )
    .map((d) => {
      const { total, partial } = estimate(d, {
        ...trip,
        travelers: [],
        indoor: [],
        hotel: false,
        direct: false,
      });
      const matches = d.accents.filter((t) => trip.themes.includes(t));
      return {
        d,
        total,
        partial,
        matches,
        score: matches.length * 300 - total,
      };
    })
    .sort((a, b) => {
      if (a.partial !== b.partial) return a.partial ? 1 : -1;
      const overA = a.total > trip.budget,
        overB = b.total > trip.budget;
      if (overA !== overB) return overA ? 1 : -1;
      return overA ? a.total - b.total : b.score - a.score;
    });
}
export function schedule(d: Destination, t: Trip, day = t.day) {
  const wet = !!t.indoor[day],
    fast = t.pace === "Full",
    slow = t.pace === "Easy";
  return [
    {
      name: wet ? d.indoor : d.sights[day],
      time: slow ? "10:30" : fast ? "08:30" : "09:30",
      route: wet ? "Metro, 18 min" : "Walk, 15 min",
      cost: wet ? 20 : 8,
    },
    {
      name: d.meal,
      time: slow ? "13:30" : wet ? "12:45" : "12:00",
      route: "Walk, 10 min",
      cost: 12,
    },
    {
      name: slow
        ? "A café break"
        : fast
          ? "Market walk and tasting"
          : "A neighborhood walk",
      time: slow ? "16:00" : wet ? "15:30" : "14:30",
      route: "Local bus, 12 min",
      cost: fast ? 17 : 5,
    },
  ];
}

export function itineraryText(t: Trip) {
  const d = sampleFor(t.to);
  const cost = d && estimate(d, t);
  return [
    "Poros  /  " + locations(t).map(locationLabel).join(" → "),
    travelDates(t),
    t.people + (t.people === 1 ? " traveler" : " travelers"),
    "Group budget " + money(t.budget) + " USD",
    "Poros pass " + money(pricing(t.people).total, true) + " USD",
    ...(!cost || cost.partial ? ["Flight estimate unavailable"] : []),
    ...(d && cost
      ? [
          "Sample " +
            d.city +
            " " +
            (cost.partial ? "subtotal" : "estimate") +
            " including Poros " +
            money(cost.total, true) +
            " USD",
          "Sample itinerary, no reservations",
          ...Array.from({ length: Math.min(days(t), 3) }, (_, i) =>
            [
              "",
              "Day " + (i + 1),
              ...schedule(d, t, i).map(
                (r) => r.time + "   " + r.name + " (" + r.route + ")",
              ),
            ].join("\n"),
          ),
        ]
      : ["Trip outline only. No local itinerary or reservations."]),
  ].join("\n");
}
