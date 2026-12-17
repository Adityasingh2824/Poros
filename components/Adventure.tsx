"use client";
import { useEffect, useRef, useState } from "react";
import {
  BedDouble,
  BookOpen,
  Check,
  CloudRain,
  Headphones,
  MapPin,
  Plane,
  Replace,
  SendHorizonal,
  Square,
  Sun,
  Utensils,
  Wallet,
} from "lucide-react";
import { shortPlace, locationLabel } from "@/lib/geo";
import {
  type Destination,
  place,
  locations,
  travelDates,
  days,
  estimate,
  money,
  schedule,
  photo,
} from "@/lib/travel";
import { useTrip } from "./TripContext";
import { DownloadPlan } from "./TravelerPreview";

const routes = [
  {
    points: [
      [23, 27],
      [61, 43],
      [44, 79],
    ],
    line: "M23 27Q51 19 61 43T44 79",
  },
  {
    points: [
      [61, 26],
      [34, 51],
      [70, 71],
    ],
    line: "M61 26Q23 28 34 51T70 71",
  },
  {
    points: [
      [31, 72],
      [60, 49],
      [83, 30],
    ],
    line: "M31 72C45 75 34 47 60 49S68 22 83 30",
  },
];
const Icons = [MapPin, Utensils, Sun];

function MapRoute({
  d,
  active,
  focus,
}: {
  d: Destination;
  active: number;
  focus: (n: number) => void;
}) {
  const { trip: t } = useTrip();
  const stops = schedule(d, t);
  const route = routes[(t.day + (t.indoor[t.day] ? 1 : 0)) % routes.length];
  return (
    <figure className="map-page">
      <div className="map">
        <img
          src="/art/map.webp"
          loading="lazy"
          alt="Illustrated town map for this sample route"
          width="920"
          height="920"
        />
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={route.line} stroke="white" strokeWidth="1.6" fill="none" />
          <path
            d={route.line}
            stroke="#0d4267"
            strokeWidth=".85"
            strokeDasharray="1.7 1"
            fill="none"
          />
        </svg>
        {route.points.map(([x, y], i) => {
          const Icon = Icons[i];
          return (
            <button
              key={i}
              aria-label={"Map stop, " + stops[i].name}
              aria-pressed={active === i}
              onClick={() => focus(i)}
              style={{ left: x + "%", top: y + "%" }}
            >
              <Icon size={21} />
            </button>
          );
        })}
      </div>
      <figcaption aria-live="polite">
        <span>{stops[active].time}</span> {stops[active].name}
      </figcaption>
    </figure>
  );
}

function TransportChoices({ d }: { d: Destination }) {
  const { trip: t, update } = useTrip();
  const costs = estimate(d, t);
  return (
    <div className="transport">
      <h4>
        <Plane size={18} />
        {t.from ? shortPlace(t.from) : "Departure"} to {d.city}
      </h4>
      {costs.flight === null ? (
        <p className="fine">Flight estimate unavailable</p>
      ) : (
        [false, true].map((direct) => (
          <button
            key={String(direct)}
            aria-pressed={direct === t.direct}
            onClick={() => update({ direct })}
          >
            <span>
              {direct ? "Nonstop" : "One connection"}
              <small>{direct ? "Checked bag" : "Cabin bag"} per traveler</small>
            </span>
            <span>
              {money(costs.flight! - (t.direct ? 85 : 0) + (direct ? 85 : 0))}{" "}
              return {direct === t.direct && <Check size={16} />}
            </span>
          </button>
        ))
      )}
      <h4>
        <BedDouble size={18} />
        {costs.rooms ? "Room for two" : "Staying with a host"}
      </h4>
      {costs.rooms > 0 &&
        [false, true].map((hotel) => (
          <button
            key={String(hotel)}
            aria-pressed={hotel === t.hotel}
            onClick={() => update({ hotel })}
          >
            <span>
              {hotel ? "Central hotel" : "Guesthouse"}
              <small>{hotel ? "Flexible cancellation" : "Nonrefundable"}</small>
            </span>
            <span>
              {money(costs.room - (t.hotel ? 32 : 0) + (hotel ? 32 : 0))} a
              night {hotel === t.hotel && <Check size={16} />}
            </span>
          </button>
        ))}
      <p className="fine">
        Illustrative options only. Sample{" "}
        {costs.partial ? "subtotal without flights" : "total"} with your choices
        and trip pass is {money(costs.total, true)}.
      </p>
    </div>
  );
}

function Journal() {
  const { trip: t, update, saving } = useTrip();
  const amount = t.spent.reduce((sum, n) => sum + (n || 0), 0);
  return (
    <div className="journal">
      <label>
        <BookOpen size={18} />
        Notes for day {t.day + 1}
        <textarea
          key={t.day}
          value={t.notes[t.day] || ""}
          maxLength={1800}
          placeholder="A place to return to, a dish to remember…"
          onChange={(e) => {
            const notes = t.notes.slice();
            notes[t.day] = e.target.value;
            update({ notes });
          }}
        />
      </label>
      <label>
        <Wallet size={18} />
        Group spending today (USD)
        <input
          type="number"
          min={0}
          value={t.spent[t.day] ?? ""}
          onChange={(e) => {
            const spent = t.spent.slice();
            spent[t.day] = Math.max(0, Number(e.target.value));
            update({ spent });
          }}
        />
      </label>
      <p>
        {money(amount, true)} spent, {money(Math.abs(t.budget - amount), true)}{" "}
        {amount > t.budget ? "over budget" : "left to spend"}.
      </p>
      <p className="fine">
        {saving ? "Saved on this device." : "Changes last for this visit."}{" "}
        Notes and spending stay out of the group download.
      </p>
    </div>
  );
}

export function InteractiveItinerary() {
  const { trip: t, sample, card, update, show } = useTrip();
  const d = t.to ? sample : place(card.id);
  const [active, focus] = useState(0);
  const [view, setView] = useState("Day plan");
  if (!d) return <RouteJournal />;
  const stops = schedule(d, t);
  return (
    <section className="scene stage itinerary" id="itinerary" tabIndex={-1}>
      <div className="spread adventure">
        <div className="chapter">
          <h2>Every day, planned around you.</h2>
          <p>
            Try a day in {d.city}. Pick a stop on the map or swap a visit to see
            how your day changes.
          </p>
          <MapRoute d={d} active={active} focus={focus} />
        </div>
        <div className="daybook">
          <div className="views">
            {["Day plan", "Flights & stay", "Journal"].map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                aria-pressed={view === v}
              >
                {v}
              </button>
            ))}
          </div>
          {view !== "Flights & stay" && (
            <div className="days">
              {Array.from({ length: Math.min(days(t), 3) }, (_, i) => (
                <button
                  key={i}
                  aria-pressed={i === t.day}
                  onClick={() => {
                    update({ day: i });
                    focus(0);
                  }}
                >
                  Day {i + 1}
                </button>
              ))}
            </div>
          )}
          {view === "Day plan" && (
            <>
              <div className="stops" aria-live="polite">
                {stops.map((stop, i) => (
                  <button
                    key={i}
                    aria-pressed={active === i}
                    onClick={() => focus(i)}
                  >
                    <time>{stop.time}</time>
                    <span>
                      {stop.name}
                      <small>{stop.route}</small>
                    </span>
                    <strong>{money(stop.cost)}</strong>
                  </button>
                ))}
              </div>
              <button
                className="link swap"
                onClick={() => {
                  const indoor = t.indoor.slice();
                  indoor[t.day] = !indoor[t.day];
                  update({ indoor });
                  focus(0);
                }}
              >
                <Replace size={17} />
                {t.indoor[t.day]
                  ? "Restore morning visit"
                  : "Swap morning activity"}
              </button>
              <p className="fine">
                Sample route and times. Stops cost about{" "}
                {money(stops.reduce((n, s) => n + s.cost, 0))} per person.
              </p>
            </>
          )}
          {view === "Flights & stay" && <TransportChoices d={d} />}
          {view === "Journal" && <Journal />}
          {t.to ? (
            <DownloadPlan />
          ) : (
            <button className="link" onClick={() => show("planner")}>
              Choose a route for my trip
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function AudioGuide({ d }: { d: Destination }) {
  const { audio } = useTrip();
  const player = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const el = player.current!;
    const visibility = () => {
      if (document.hidden) el.pause();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      el.pause();
      audio.current?.duck(false);
    };
  }, [audio]);
  async function toggle() {
    const el = player.current!;
    if (!el.paused) {
      el.pause();
      return;
    }
    setError(false);
    try {
      await el.play();
    } catch {
      setError(true);
      audio.current?.duck(false);
    }
  }
  return (
    <div className="audio-guide">
      <audio
        ref={player}
        preload="none"
        src={"/audio/" + d.id + ".mp3"}
        onPlay={() => {
          setPlaying(true);
          audio.current?.duck(true);
        }}
        onPause={() => {
          setPlaying(false);
          audio.current?.duck(false);
        }}
        onEnded={() => {
          setPlaying(false);
          audio.current?.duck(false);
        }}
      />
      <button className="btn dark" onClick={toggle}>
        {playing ? (
          <Square size={16} fill="currentColor" />
        ) : (
          <Headphones size={20} />
        )}
        {playing ? "Pause audio guide" : "Play audio guide"}
      </button>
      {error && (
        <p role="status">Audio unavailable. Read the tour below or retry.</p>
      )}
      <details>
        <summary>{d.sights[0]} transcript</summary>
        <p>{d.story}</p>
      </details>
    </div>
  );
}

export function TravelCompanion() {
  const { sample, card, trip: t, update, go, show } = useTrip();
  const d = t.to ? sample : place(card.id);
  const [question, ask] = useState(0);
  if (!d)
    return (
      <section className="scene stage companion" id="companion" tabIndex={-1}>
        <div className="spread">
          <div className="chapter">
            <h2>What will you discover?</h2>
            <p>
              We don’t have a local guide for {shortPlace(t.to!)} yet. Keep the
              route handy and collect ideas for your trip in your journal.
            </p>
            <button className="btn dark" onClick={() => go("itinerary")}>
              Open travel journal
            </button>
          </div>
          <div className="phone route-phone">
            <div className="phone-header">
              <img src="/mark.svg" alt="" width="32" />
              <span>
                Your route<small>{travelDates(t)}</small>
              </span>
            </div>
            <img
              className="phone-photo"
              src="/art/sea.webp"
              alt=""
              loading="lazy"
            />
            <div className="waypoints">
              {locations(t).map((p, i) => (
                <p key={p.id + i}>
                  <MapPin size={17} />
                  {locationLabel(p)}
                </p>
              ))}
            </div>
            <button className="link" onClick={() => show("trip")}>
              Review my trip
            </button>
          </div>
        </div>
      </section>
    );
  const questions = [
    "What’s the story of this place?",
    t.travelers.some((p) => p.hostAddress.trim())
      ? "How do I get back to my host?"
      : "How do I get back to my hotel?",
    "Where can I eat vegetarian?",
    "What can I do for under $20?",
    "It’s raining. Can we go indoors?",
    "How do I say thank you?",
  ];
  const answers = [
    d.story.split(". ").slice(0, 2).join(". ") + ".",
    t.travelers.some((p) => p.hostAddress.trim())
      ? "Ask your host for their nearest stop and the last departure time. This sample has no live directions."
      : "For the sample " +
        (t.hotel ? "hotel" : "guesthouse") +
        " route, take the bus to the center and walk five minutes. Allow 25 minutes in all.",
    "Try a vegetarian café near " +
      d.sights[t.day] +
      ". Ask about the broth or sauces when ordering. I’d set aside $12 for lunch.",
    "Start with a walk near " +
      d.sights[t.day] +
      ", then stop at a neighborhood café. Let’s keep $8 for a snack.",
    t.indoor[t.day]
      ? "You’ve got an indoor morning at " +
        d.indoor +
        " on day " +
        (t.day + 1) +
        "."
      : "Let’s swap " +
        d.sights[t.day] +
        " for " +
        d.indoor +
        " on day " +
        (t.day + 1) +
        ". Allow $12 more per person and move lunch to " +
        (t.pace === "Easy" ? "13:30." : "12:45."),
    "Try “" + d.thanks + "”. It’s a way to say thank you in " + d.city + ".",
  ];
  return (
    <section className="scene stage companion" id="companion" tabIndex={-1}>
      <div className="spread">
        <div className="chapter">
          <h2>Explore like someone who lives here.</h2>
          <p>
            Listen to a story on your walk, find a lunch spot or make a new plan
            when the weather turns.
          </p>
          <AudioGuide d={d} key={d.id} />
        </div>
        <div className="phone">
          <div className="phone-header">
            <img src="/mark.svg" width="32" height="30" alt="" />
            <span>
              Poros in {d.city}
              <small>Sample AI conversation</small>
            </span>
          </div>
          <img className="phone-photo" src={photo(d)} alt="" loading="lazy" />
          <div className="thread" aria-live="polite">
            <p className="message">{questions[question]}</p>
            <p className="answer">{answers[question]}</p>
            {question === 4 &&
              (!t.indoor[t.day] ? (
                <button
                  className="link"
                  onClick={() => {
                    const indoor = t.indoor.slice();
                    indoor[t.day] = true;
                    update({ indoor });
                  }}
                >
                  <CloudRain size={17} />
                  Update my day
                </button>
              ) : (
                <button className="link" onClick={() => go("itinerary")}>
                  View updated day
                </button>
              ))}
          </div>
          <div className="questions">
            {questions.map(
              (q, i) =>
                i !== question && (
                  <button key={q} onClick={() => ask(i)}>
                    {q} <SendHorizonal size={14} />
                  </button>
                ),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function RouteJournal() {
  const { trip: t, update, show } = useTrip();
  return (
    <section className="scene stage itinerary" id="itinerary" tabIndex={-1}>
      <div className="spread adventure">
        <div className="chapter">
          <h2>Every day, planned around you.</h2>
          <p>
            There’s no sample itinerary for {shortPlace(t.to!)} yet. Jot down
            your own plans for the first{" "}
            {Math.min(3, days(t)) === 1
              ? "day"
              : Math.min(3, days(t)) + " days"}{" "}
            and track your spending.
          </p>
          <button className="btn dark" onClick={() => show("trip")}>
            Review my trip
          </button>
        </div>
        <div className="daybook">
          <h4>Travel journal</h4>
          <p className="trip-line">
            {locations(t).map(shortPlace).join(" → ")}
          </p>
          <div className="days">
            {Array.from({ length: Math.min(days(t), 3) }, (_, i) => (
              <button
                key={i}
                aria-pressed={i === t.day}
                onClick={() => update({ day: i })}
              >
                Day {i + 1}
              </button>
            ))}
          </div>
          <Journal />
          <DownloadPlan />
        </div>
      </div>
    </section>
  );
}
