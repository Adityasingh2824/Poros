"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, FlaskConical, Lock, RotateCcw } from "lucide-react";
import { form } from "@/lib/visa/form";
import { sessions, testEnvironment, testTrip, type Session } from "@/lib/visa/fixtures";
import type { Proposal } from "@/lib/visa/schema";
import { applyLocal } from "@/lib/visa/actions";
import {
  openCase,
  applyRun,
  assignReviewer,
  reviewerFinding,
  nextFile,
  addReplacement,
  startFinalReview,
  status,
  statusLabel,
  nextAction,
  latest,
  filingEnabled,
  type Case,
  type Run,
} from "@/lib/visa/case";
import { locations, travelDates } from "@/lib/travel";
import { shortPlace } from "@/lib/geo";
import { CaseBody } from "./parts";

const { reviewer, coordinator } = testEnvironment;
const storeKey = (id: string) => "poros-visa-test-" + id;
const now = () => new Date().toISOString();
const actorName: Record<string, string> = {
  traveler: "You",
  poros: "Poros",
  coordinator: coordinator.name + " (simulated coordinator)",
  reviewer: reviewer.name + " (simulated specialist)",
  adapter: "Draft adapter",
};

export function VisaLab({ sessionId }: { sessionId: "a" | "b" }) {
  const s = sessions.find((x) => x.id === sessionId)!;
  const [c, setCase] = useState<Case | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  useEffect(() => {
    let stored: Case | null = null;
    try {
      const raw = localStorage.getItem(storeKey(s.id));
      const parsed = raw ? (JSON.parse(raw) as Case) : null;
      if (parsed?.id === s.caseId) stored = parsed;
    } catch {}
    setCase(stored ?? openCase(s, now()));
  }, [s]);
  useEffect(() => {
    if (!c) return;
    try {
      localStorage.setItem(storeKey(s.id), JSON.stringify(c));
    } catch {}
  }, [c, s.id]);
  if (!c) return <main className="lab" aria-busy="true" />;

  async function run(next: Case, reason: string) {
    setBusy(true);
    setFailure("");
    try {
      const res = await fetch("/api/visa-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documents: next.docs.map((d) => ({ id: d.id, version: d.version })) }),
      });
      const data = (await res.json()) as { proposal: Proposal | null; run: Run; error?: string };
      if (!res.ok) throw new Error(data.error || "Request failed");
      setCase(applyRun(next, data.proposal, data.run, reason, now()));
    } catch (e) {
      setCase(next);
      setFailure("The draft service didn’t respond. Nothing changed on your form. " + (e instanceof Error ? e.message : ""));
    } finally {
      setBusy(false);
    }
  }
  const st = status(c);
  const next = nextAction(c);
  const reset = () => {
    localStorage.removeItem(storeKey(s.id));
    setCase(openCase(s, now()));
  };

  return (
    <main className="lab" id="visa-draft">
      <p className="test-banner" role="note">
        <FlaskConical size={18} aria-hidden="true" />
        <strong>{testEnvironment.label}.</strong> {testEnvironment.summary}
      </p>
      <header className="lab-head">
        <a className="route-link" href="/">
          <ArrowLeft size={16} aria-hidden="true" /> Back to trip planner
        </a>
        <h1>Sample visa draft</h1>
        <p className="lab-trip">
          {locations(testTrip).map(shortPlace).join(" → ")} / {travelDates(testTrip)} / 2 fictional travelers
        </p>
        <p className="lab-fine">
          {form.title} {form.edition}. {form.notice} Verified visa services for this route:{" "}
          <strong>none</strong>. Entry rules for this journey are unverified. Poros never guarantees approval.
        </p>
        <p className="lab-fine">
          <Lock size={14} aria-hidden="true" /> {testEnvironment.pass.note}
        </p>
      </header>

      <nav className="sessions" aria-label="Test sessions">
        {sessions.map((x) => (
          <a key={x.id} href={"/visa-draft?session=" + x.id} aria-current={x.id === s.id ? "page" : undefined}>
            Session {x.id.toUpperCase()} — {x.traveler}
          </a>
        ))}
        <span className="lab-fine">Each session opens only its own case. {s.scenario}</span>
      </nav>

      <section className="status-card" aria-labelledby="status-title">
        <div>
          <p className="eyebrow">Application status</p>
          <h2 id="status-title" data-status={st}>
            {statusLabel[st]}
          </h2>
          <p>
            <strong>Next:</strong> {next.label}
            {next.who !== "traveler" && " (" + actorName[next.who] + ")"}
          </p>
          {c.run && (
            <p className="lab-fine">
              Prepared by {c.run.label}
              {c.run.adapter === "baseline" ? " — no model was used, so model quality is unevaluated" : ""}.{" "}
              {c.run.latencyMs} ms. Cost {c.run.costUsd === null ? "unknown" : "$" + c.run.costUsd.toFixed(4)}.
            </p>
          )}
          {failure && <p className="lab-alert" role="alert">{failure}</p>}
        </div>
        <div className="status-actions">
          <PrimaryAction c={c} s={s} busy={busy} setCase={setCase} run={run} />
          <button className="route-link" onClick={reset}>
            <RotateCcw size={14} aria-hidden="true" /> Reset this test session
          </button>
        </div>
      </section>

      <CaseBody
        c={c}
        simulated
        actorName={actorName}
        act={(a) => setCase(applyLocal(c, a, now()))}
      />
    </main>
  );
}

function PrimaryAction({
  c,
  s,
  busy,
  setCase,
  run,
}: {
  c: Case;
  s: Session;
  busy: boolean;
  setCase: (c: Case) => void;
  run: (c: Case, reason: string) => Promise<void>;
}) {
  const st = status(c);
  if (st === "not-started")
    return (
      <button className="btn coral" disabled={busy} onClick={() => run(c, "First draft")}>
        {busy ? "Preparing…" : "Prepare my draft"}
      </button>
    );
  if (st === "with-coordinator")
    return (
      <button className="btn dark" onClick={() => setCase(assignReviewer(c, reviewer.id, now()))}>
        Simulate {coordinator.name}: assign {reviewer.name}
      </button>
    );
  if (st === "with-reviewer") {
    const inv = latest(c, "invitation")!;
    return (
      <button className="btn dark" onClick={() => setCase(reviewerFinding(c, reviewer.id, inv.version, now()))}>
        Simulate {reviewer.name}: review invitation v{inv.version}
      </button>
    );
  }
  if (st === "awaiting-replacement") {
    const file = nextFile(c, s);
    return file ? (
      <button
        className="btn coral"
        disabled={busy}
        onClick={() => {
          const next = addReplacement(c, s, now());
          void run(next, "Replacement invitation v" + file.version);
        }}
      >
        {busy ? "Checking…" : "Upload supplied file: invitation v" + file.version}
      </button>
    ) : (
      <p className="lab-fine">No further supplied test files.</p>
    );
  }
  if (st === "ready")
    return (
      <button className="btn coral" onClick={() => setCase(startFinalReview(c, now()))}>
        Start my final review
      </button>
    );
  if (st === "final-review")
    return (
      <div className="final">
        <button className="btn" disabled aria-describedby="filing-off">
          Submit application
        </button>
        <p id="filing-off" className="lab-fine">
          Filing is {filingEnabled ? "on" : "off"} in this test. Poros stops at your final review.
        </p>
      </div>
    );
  return null;
}

