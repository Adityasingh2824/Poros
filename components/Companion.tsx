"use client";
import { useEffect, useRef, useState } from "react";
import { ExternalLink, Headphones, LocateFixed, SendHorizonal, Square } from "lucide-react";
import { shortPlace } from "@/lib/geo";
import { photo, sampleFor } from "@/lib/travel";
import { calendar } from "@/lib/itinerary";
import { placesNear, respond, understand, type Ask, type Reply } from "@/lib/companion";
import { canPlay, type Story } from "@/lib/local";
import { usePlan } from "./PlanStore";

// Plays a cleared recording over the ocean. The sea drops while it talks and
// returns to the traveler's own level on pause, finish, error or leaving.
export function AudioGuide({ story }: { story: Story }) {
  const { audio, sandbox } = usePlan();
  const player = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const playable = canPlay(story, sandbox);
  useEffect(() => {
    const el = player.current;
    if (!el) return;
    const visibility = () => {
      if (document.hidden) el.pause();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      el.pause();
      audio?.current?.duck(false);
    };
  }, [audio, playable]);
  const quiet = () => {
    setPlaying(false);
    audio?.current?.duck(false);
  };
  const failed = () => {
    quiet();
    setError(true);
  };
  async function toggle() {
    const el = player.current!;
    if (!el.paused) return el.pause();
    if (error) el.load();
    setError(false);
    try {
      await el.play();
    } catch {
      failed();
    }
  }
  return (
    <div className="audio-guide">
      {playable && (
        <>
          <audio
            ref={player}
            preload="none"
            src={story.narration!.src}
            onPlay={() => {
              setPlaying(true);
              audio?.current?.duck(true);
            }}
            onPause={quiet}
            onEnded={quiet}
            onError={failed}
          />
          <button className="btn dark" onClick={toggle}>
            {playing ? <Square size={16} fill="currentColor" /> : <Headphones size={20} />}
            {playing ? "Pause audio guide" : "Play audio guide"}
          </button>
          {story.narration!.rights !== "cleared" && <p className="fine">Test recording. Not cleared for release.</p>}
        </>
      )}
      {error && <p role="status">Audio unavailable. Read the story below or try again.</p>}
      {!playable && <p className="fine">There’s no licensed narration for this story yet. Read it here.</p>}
      <details open={!playable || undefined}>
        <summary>{story.title} story</summary>
        <p>{story.text}</p>
        <StorySource story={story} />
      </details>
    </div>
  );
}
const StorySource = ({ story }: { story: Story }) => (
  <p className="fine">
    Background:{" "}
    <a href={story.source.url} target="_blank" rel="noreferrer">
      {story.source.label} <ExternalLink size={13} aria-hidden />
    </a>
    . {story.reviewedBy ? "Reviewed by " + story.reviewedBy + "." : "Awaiting an editor’s review."}
  </p>
);

// Where the traveler is now. A place from the list always works. The device's
// position is asked for once, used on this screen and never sent or stored.
function StartPoint() {
  const { plan, ctx, day, start, setStart } = usePlan();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const select = useRef<HTMLSelectElement>(null);
  const pool = placesNear(plan, ctx, day);
  const manual = (text: string) => {
    setProblem(text);
    setAsking(false);
    select.current?.focus();
  };
  return (
    <div className="start-point">
      <label>
        Starting from
        <select
          ref={select}
          value={start?.label ?? ""}
          onChange={(e) => {
            const p = pool.find((x) => x.name === e.target.value);
            setStart(p ? { label: p.name, point: p.point } : null);
            setProblem("");
          }}
        >
          <option value="">My last stop of the day</option>
          {start && !pool.some((p) => p.name === start.label) && <option>{start.label}</option>}
          {pool.map((p) => (
            <option key={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      {asking ? (
        <div role="group" aria-label="Use your location">
          <p className="fine">Share your location once? It’s used on this screen only and isn’t saved or sent to Poros.</p>
          <button
            className="link"
            onClick={() => {
              if (!navigator.geolocation) return manual("Location isn’t available here. Choose a starting point instead.");
              navigator.geolocation.getCurrentPosition(
                ({ coords }) => {
                  setStart({ label: "your location", point: [coords.latitude, coords.longitude] });
                  setAsking(false);
                  setProblem("");
                },
                () => manual("Location is off. Choose a starting point instead."),
                { timeout: 10000, maximumAge: 60000 },
              );
            }}
          >
            Share once
          </button>
          <button className="link" onClick={() => setAsking(false)}>
            Not now
          </button>
        </div>
      ) : (
        <button className="link" onClick={() => setAsking(true)}>
          <LocateFixed size={16} /> Use my location
        </button>
      )}
      {problem && <p role="status">{problem}</p>}
    </div>
  );
}

export function Companion({ open }: { open: (where: "stay" | "add" | "day") => void }) {
  const { plan, ctx, day, act, busy, start, now, today, trip, status, retry } = usePlan();
  const at = calendar(trip, plan.settings)[day].at;
  const city = shortPlace(at);
  const host = ctx.personal.stay?.kind === "host";
  const quick: [string, Ask][] = [
    ["What’s the story of this place?", { tool: "story" }],
    [host ? "How do I get back to my host?" : "How do I get back to my hotel?", { tool: "stay" }],
    ["Find a vegetarian lunch under $20", { tool: "food", vegetarian: true, max: 20 }],
    ["What can I do for under $20?", { tool: "activity", max: 20 }],
    ["It’s raining. Can we go indoors?", { tool: "indoors" }],
    ["How do I say thank you?", { tool: "say", phrase: "thanks" }],
  ];
  const [asked, setAsked] = useState<{ text: string; ask: Ask } | null>(null);
  const [done, setDone] = useState("");
  const current = asked ?? { text: quick[0][0], ask: quick[0][1] };
  const reply: Reply = respond(current.ask, plan, ctx, day, start, day === today ? now : null);
  const say = (text: string, ask: Ask) => {
    setAsked({ text, ask });
    setDone("");
  };
  const sample = sampleFor(at);
  // Phrases that suit what's on today's plan.
  const items = plan.items.filter((i) => i.day === day);
  const phrases: [string, Ask][] = [
    ...(items.some((i) => i.kind === "food") ? ([["Say “I don’t eat meat or fish”", { tool: "say", phrase: "food" }]] as [string, Ask][]) : []),
    ...(ctx.personal.stay ? ([["Say “Take me to this address”", { tool: "say", phrase: "address" }]] as [string, Ask][]) : []),
    ...(ctx.personal.stepFree ? ([["Ask for a step-free entrance", { tool: "say", phrase: "steps" }]] as [string, Ask][]) : []),
  ];
  return (
    <div className="phone">
      <div className="phone-header">
        <img src="/mark.svg" width="32" height="30" alt="" />
        <span>
          Poros in {city}
          <small>Works from your day {day + 1} plan</small>
        </span>
      </div>
      <img className="phone-photo" src={sample ? photo(sample) : "/art/sea.webp"} alt="" loading="lazy" />
      <div className="thread" aria-live="polite">
        <p className="message">{current.text}</p>
        <div className="answer">
          <p>{done || reply.text}</p>
          {!done && (
            <>
              {reply.phrase && (
                <p className="phrase">
                  <span lang={reply.phrase.lang} dir="auto">
                    {reply.phrase.text}
                  </span>
                  {reply.phrase.sound && <small>{reply.phrase.sound}</small>}
                  <small>{reply.phrase.english}</small>
                </p>
              )}
              {reply.show && (
                <p className="phrase">
                  <small>Show this to a driver</small>
                  <span>{reply.show}</span>
                </p>
              )}
              {reply.lines?.map((l) => (
                <p key={l} className="detail">
                  {l}
                </p>
              ))}
              {reply.story && (
                <>
                  <p className="detail">{reply.story.text}</p>
                  <StorySource story={reply.story} />
                </>
              )}
            </>
          )}
        </div>
        {!done && reply.choices && (
          <div className="choices">
            {reply.choices.map((c) => (
              <button key={c.label} onClick={() => setAsked({ text: current.text + " (" + c.label + ")", ask: c.ask })}>
                {c.label}
              </button>
            ))}
          </div>
        )}
        {!done && reply.action && (
          <button
            className="link"
            disabled={busy}
            onClick={async () => {
              if ((await act(reply.action!.edit)).ok) setDone("Done. Your route, costs and download now include it.");
            }}
          >
            {reply.action.label}
          </button>
        )}
        {done && (
          <button className="link" onClick={() => open("day")}>
            View updated day
          </button>
        )}
        {!done && status?.bad && reply.action && (
          <p role="alert" className="detail">
            {status.text}{" "}
            {retry && (
              <button className="link" onClick={retry}>
                Try again
              </button>
            )}
          </p>
        )}
        {!done && reply.open === "stay" && (
          <button className="link" onClick={() => open("stay")}>
            Add where I’m staying
          </button>
        )}
        {!done && reply.open === "add" && (
          <button className="link" onClick={() => open("add")}>
            Add a place I know
          </button>
        )}
        {(current.ask.tool === "stay" || current.ask.tool === "food") && !reply.choices && <StartPoint />}
      </div>
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const text = String(new FormData(form).get("q")).trim();
          if (!text) return;
          say(text, understand(text));
          form.reset();
        }}
      >
        <input name="q" aria-label="Ask about this day" placeholder="Ask about this day" maxLength={160} autoComplete="off" />
        <button aria-label="Send question">
          <SendHorizonal size={17} />
        </button>
      </form>
      <div className="questions">
        {[...quick, ...phrases].map(
          ([q, ask]) =>
            q !== current.text && (
              <button key={q} onClick={() => say(q, ask)}>
                {q} <SendHorizonal size={14} aria-hidden />
              </button>
            ),
        )}
      </div>
    </div>
  );
}
