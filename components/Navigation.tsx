"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Menu, Volume2, VolumeX, X } from "lucide-react";
import { useTrip } from "./TripContext";
import { initialVolume } from "@/lib/audio";

export function Brand() {
  return (
    <a href="#home" className="brand" aria-label="Poros home">
      <img src="/mark.svg" alt="" width="50" height="48" />
      Poros
    </a>
  );
}

export function PlanButton({ small = false }: { small?: boolean }) {
  const { show } = useTrip();
  return (
    <button
      type="button"
      className={"btn coral" + (small ? " small" : "")}
      onClick={() => show("planner")}
    >
      Plan my trip
    </button>
  );
}

function SoundController() {
  const { audio } = useTrip();
  const [on, setOn] = useState(false);
  const [volume, setVolume] = useState(initialVolume);
  const [starting, setStarting] = useState(false);
  const current = useRef(0);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("poros-volume");
      if (raw && +raw > 0 && +raw <= 1) setVolume(+raw);
    } catch {}
    function close(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  function adjust(level: number) {
    setVolume(level);
    audio.current?.setLevel(level);
    try {
      localStorage.setItem("poros-volume", String(level));
    } catch {}
  }
  async function toggle() {
    const run = ++current.current;
    setError(false);
    if (on || starting) {
      audio.current?.stop();
      setStarting(false);
      setOn(false);
      setOpen(false);
      return;
    }
    setStarting(true);
    try {
      const engine = audio.current;
      if (!engine) throw new Error("Sound is still initializing");
      engine.setLevel(volume);
      await engine.start();
      if (run === current.current) {
        setOn(true);
        setOpen(true);
      }
    } catch {
      if (run === current.current) {
        audio.current?.stop();
        setError(true);
      }
    } finally {
      if (run === current.current) setStarting(false);
    }
  }
  return (
    <div
      className="sound"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        className="sound-toggle"
        onClick={toggle}
        aria-pressed={on}
        aria-busy={starting}
        aria-label={
          starting
            ? "Cancel ocean playback"
            : on
              ? "Mute ocean"
              : "Hear the ocean"
        }
      >
        <span className="waveform" aria-hidden="true">
          {[6, 14, 22, 12, 18, 8].map((h, i) => (
            <i key={i} style={{ height: h, animationDelay: i * -0.21 + "s" }} />
          ))}
        </span>
        <span className="sound-label">
          {starting ? "Starting ocean…" : on ? "Mute ocean" : "Hear the ocean"}
        </span>
      </button>
      {on && (
        <button
          className="mix"
          aria-label="Ocean volume controls"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronDown size={15} />
        </button>
      )}
      {on && open && (
        <div className="volume">
          <Volume2 size={17} />
          <input
            type="range"
            min=".01"
            max="1"
            step=".01"
            value={volume}
            aria-label="Ocean volume"
            aria-valuetext={Math.round(volume * 100) + "%"}
            onChange={(e) => adjust(+e.target.value)}
          />
          <output>{Math.round(volume * 100)}%</output>
        </div>
      )}
      {error && (
        <button className="volume" onClick={toggle}>
          <VolumeX size={16} />
          Retry sound
        </button>
      )}
    </div>
  );
}

export function PorosNavigation() {
  const { account: who, show, go } = useTrip();
  const [menu, setMenu] = useState(false);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    const scroll = () =>
      header.current?.classList.toggle("scrolled", scrollY > 42);
    const outside = (e: PointerEvent) => {
      if (!header.current?.contains(e.target as Node)) setMenu(false);
    };
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("pointerdown", outside);
    };
  }, []);
  const links = (
    <>
      <button
        onClick={() => {
          setMenu(false);
          show("search");
        }}
      >
        Destinations <ChevronDown size={15} />
      </button>
      <button
        onClick={() => {
          setMenu(false);
          show("travelers");
        }}
      >
        Check visa requirements
      </button>
      <button
        onClick={() => {
          setMenu(false);
          go("plan");
        }}
      >
        How it works
      </button>
      <button
        onClick={() => {
          setMenu(false);
          go("pricing");
        }}
      >
        Pricing
      </button>
    </>
  );
  const account = (
    <button
      className="account"
      onClick={() => {
        setMenu(false);
        show("account");
      }}
    >
      {who?.signedIn ? (who.staff ? "Work queue" : "My trips") : "Sign in"}
    </button>
  );
  return (
    <header
      className={"nav" + (menu ? " expanded" : "")}
      ref={header}
      onKeyDown={(e) => {
        if (e.key === "Escape") setMenu(false);
      }}
    >
      <div className="nav-inner">
        <Brand />
        <nav className="main-links">{links}</nav>
        <div className="actions">
          <SoundController />
          <span className="separator" />
          {account}
          <PlanButton small />
          <button
            className="hamburger"
            aria-label={menu ? "Close navigation" : "Open navigation"}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {menu && (
        <nav className="mobile-links" onClick={() => setMenu(false)}>
          {links}
          {account}
          <PlanButton small />
        </nav>
      )}
    </header>
  );
}
