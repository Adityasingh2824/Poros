"use client";
import { ArrowLeft, ArrowRight, Compass, ChevronDown } from "lucide-react";
import {
  useId,
  useRef,
  useState,
  type PointerEvent,
  type CSSProperties,
} from "react";
import { countryPlace, label, photo, type Card } from "@/lib/travel";
import { useTrip } from "./TripContext";
import { PlanButton } from "./Navigation";

export function Postmark({ d }: { d: Card }) {
  const id = useId();
  return (
    <svg className="stamp" aria-hidden="true" viewBox="0 0 118 98">
      <defs>
        <path id={id} d="M24 52A31 31 0 1 1 86 52" />
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle
          cx="55"
          cy="49"
          r="42"
          strokeWidth="2.2"
          strokeDasharray="64 1 48 1.4 90 1 46 2"
        />
        <circle cx="55" cy="49" r="38.5" strokeWidth=".8" />
        <path
          d="M20 55q34 4 71 0m-65 8q29 4 59 0M27 51l13-9 4 2 11-14 6 1 16 20M49 39l6-1 5 3 2-3 6 4M36 71q21 7 39 0"
          strokeLinejoin="round"
        />
        <path
          d="M78 57q13-5 22 0t18 0M80 63q10-5 20 0t18 0M81 69q10-5 19 0t18 0"
          strokeWidth="1.35"
        />
      </g>
      <g fill="currentColor">
        <circle cx="37" cy="35" r="5" />
        <text
          fontFamily="sans-serif"
          fontWeight="700"
          fontSize="10.4"
          letterSpacing="1.6"
        >
          <textPath href={"#" + id} startOffset="50%" textAnchor="middle">
            {d.id === "world" ? d.code : label(d).toUpperCase()}
          </textPath>
        </text>
        <text
          x="55"
          y="83"
          textAnchor="middle"
          fontSize="8.7"
          fontWeight="bold"
          letterSpacing="2"
        >
          POROS
        </text>
      </g>
    </svg>
  );
}

export function DestinationCarousel() {
  const {
    card: country,
    deck: destinations,
    select,
    show,
    update,
    sample,
  } = useTrip();
  const current = destinations.findIndex((d) => d.id === country.id),
    count = destinations.length;
  const start = useRef<{
    x: number;
    y: number;
    time: number;
    lock: "x" | "y" | null;
  } | null>(null);
  const [drag, setDrag] = useState(0);
  const moved = useRef(false);
  function shift(by: number) {
    select(destinations[(current + by + count) % count].id);
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    start.current = {
      x: e.clientX,
      y: e.clientY,
      time: e.timeStamp,
      lock: null,
    };
    moved.current = false;
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const p = start.current;
    if (!p || !e.isPrimary) return;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (!p.lock && Math.hypot(dx, dy) > 7) {
      p.lock = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      moved.current = true;
      if (p.lock === "x") e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (p.lock === "x")
      setDrag(
        Math.max(-1, Math.min(1, dx / (e.currentTarget.clientWidth * 0.35))),
      );
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    const p = start.current;
    if (!p || !e.isPrimary) return;
    const dx = e.clientX - p.x;
    const speed = dx / Math.max(32, e.timeStamp - p.time);
    if (p.lock === "x" && (Math.abs(dx) > 42 || Math.abs(speed) > 0.4))
      shift(dx > 0 ? -1 : 1);
    start.current = null;
    setDrag(0);
  }
  return (
    <div
      className="carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label="Destination postcards"
      onKeyDown={(e) => {
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        if (e.key === "Home" || e.key === "End")
          select(destinations[e.key === "Home" ? 0 : count - 1].id);
        else shift(e.key === "ArrowRight" ? 1 : -1);
        if ((e.target as HTMLElement).classList.contains("postcard")) {
          const deck = e.currentTarget;
          requestAnimationFrame(() =>
            deck
              .querySelector<HTMLButtonElement>('.postcard[tabindex="0"]')
              ?.focus({ preventScroll: true }),
          );
        }
      }}
    >
      <div
        className={"deck" + (drag ? " dragging" : "")}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => {
          setDrag(0);
          start.current = null;
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        {destinations.map((d, i) => {
          const diff = ((i - current + count * 1.5) % count) - count / 2;
          if (Math.abs(diff) > 2) return null;
          const offset = diff + drag,
            depth = Math.min(1.5, Math.abs(offset)),
            side = offset < 0 ? -1 : 1;
          const style = {
            "--x": Math.min(1.17, Math.abs(offset)) * side * 57 + "%",
            "--y": depth * 8.6 + "%",
            "--angle": offset * 12 + "deg",
            "--scale": 1 - depth * 0.168,
            "--turn": -offset * 10 + "deg",
            opacity: Math.max(0, Math.min(1, (1.48 - Math.abs(offset)) * 3)),
            zIndex: 10 - Math.round(depth * 4),
            pointerEvents: Math.abs(diff) > 1 ? "none" : "auto",
          } as CSSProperties;
          return (
            <button
              key={d.id}
              type="button"
              className="postcard"
              style={style}
              aria-label={
                diff === 0 ? "Plan a trip to " + d.name : "Choose " + d.name
              }
              tabIndex={diff === 0 ? 0 : -1}
              aria-hidden={Math.abs(diff) > 1}
              onClick={(e) => {
                if (moved.current && e.detail) {
                  moved.current = false;
                  return;
                }
                if (d.id !== "world" && sample?.id !== d.id)
                  update({ to: countryPlace(d) });
                select("");
                if (diff === 0) show("planner");
              }}
            >
              <span className={d.id === "world" ? "paper open-sea" : "paper"}>
                <img
                  className="country-photo"
                  src={photo(d)}
                  alt=""
                  draggable="false"
                  fetchPriority={!diff ? "high" : "low"}
                  loading={Math.abs(diff) > 1 ? "lazy" : "eager"}
                  width="500"
                  height="500"
                />
                <span
                  className={
                    "caption" +
                    (label(d).length > 8 ? " long" : "") +
                    (label(d).length > 13 ? " extended" : "")
                  }
                >
                  {label(d)}
                </span>
                {d.id === "world" && (
                  <img className="ocean-boat" src="/art/boat.webp" alt="" />
                )}
                <Postmark d={d} />
              </span>
            </button>
          );
        })}
      </div>
      <div className="carousel-controls">
        <button aria-label="Previous destination" onClick={() => shift(-1)}>
          <ArrowLeft size={21} />
        </button>
        <span
          className="indicator"
          aria-label={`Destination ${current + 1} of ${count}`}
        >
          {String(current + 1).padStart(2, "0")}
          <i>
            <b style={{ width: ((current + 1) / count) * 100 + "%" }} />
          </i>
          <span>{count}</span>
        </span>
        <button aria-label="Next destination" onClick={() => shift(1)}>
          <ArrowRight size={21} />
        </button>
      </div>
    </div>
  );
}

function DestinationEnvironment() {
  const { card: country } = useTrip();
  if (country.id === "world") return null;
  return (
    <div key={country.id} className="destination" aria-hidden="true">
      <img className="coast" src={"/art/" + country.id + ".webp"} alt="" />
      {country.id === "japan" && (
        <div className="petals">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <i
              key={i}
              style={{
                left: 53 + ((i * 21) % 43) + "%",
                animationDelay: -i * 2.5 + "s",
                animationDuration: 13 + (i % 4) + "s",
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function AnimatedLandscape() {
  return (
    <div aria-hidden="true" className="landscape">
      <img
        src="/art/harbor.webp"
        className="morning"
        alt=""
        fetchPriority="high"
      />
      <div className="haze" />
      <div className="drifting-cloud" />
      <div className="wavelets" />
      <DestinationEnvironment />
      <div className="flock">
        {[0, 1, 2, 3].map((i) => (
          <svg key={i} viewBox="0 0 48 20">
            <path
              d="M1 4Q14 1 23 12 Q30 1 47 2 Q32 6 25 17L22 17Q15 8 1 4"
              fill="currentColor"
            />
          </svg>
        ))}
      </div>
      <div className="glints">
        {Array.from({ length: 24 }, (_, i) => (
          <i
            key={i}
            style={{
              left: ((i * 37) % 96) + "%",
              top: ((i * 29) % 90) + "%",
              animationDelay: -(i % 13) * 0.34 + "s",
              width: 9 + (i % 5) * 9,
            }}
          />
        ))}
      </div>
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="wake-path"
      >
        <path
          d="M-55 155Q142 178 281 119C374 80 363 46 442 54S553 91 663 67"
          fill="none"
          stroke="#fff"
          strokeWidth="2.4"
          strokeDasharray="9 9"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function Hero() {
  const { card: country, show, go } = useTrip();
  const size = label(country) === "UAE" ? 7 : label(country).length;
  return (
    <section className="hero scene" id="home" tabIndex={-1}>
      <AnimatedLandscape />
      <div className="hero-grid">
        <div className="intro">
          <h1
            aria-live="polite"
            className={
              size > 8
                ? "extra-long"
                : size > 6
                  ? "long"
                  : size === 6
                    ? "medium"
                    : ""
            }
          >
            {size > 11 ? (
              <>
                Ready to
                <br />
                explore{" "}
              </>
            ) : (
              <>
                What if we
                <br />
                went to {label(country) === "UAE" ? "the " : ""}
              </>
            )}
            <span key={country.id}>
              {size > 11 ? "together" : label(country)}
              <svg
                aria-hidden="true"
                viewBox="0 0 260 24"
                preserveAspectRatio="none"
              >
                <path d="M2 19C40 4 169 -8 255 8Q266 11 251 13C169 6 67 13 5 23Q-1 23 2 19Z" />
                <path d="M53 22C110 10 192 5 238 14Q166 9 53 22Z" />
              </svg>
            </span>
            ?
          </h1>
          <p>
            Plan a trip from anywhere to anywhere. Explore the costs, see which
            entry steps may apply to you and build a plan for every day.
          </p>
          <div className="hero-ctas">
            <PlanButton />
            <button className="btn secondary" onClick={() => show("search")}>
              <Compass strokeWidth={1.8} size={20} />
              Explore destinations
            </button>
          </div>
        </div>
        <DestinationCarousel />
      </div>
      <button className="scroll-link" onClick={() => go("plan")}>
        Scroll to explore
        <ChevronDown size={19} />
      </button>
    </section>
  );
}
