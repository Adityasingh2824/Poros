"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { CaseBody } from "@/components/visa/parts";
import { caseAction } from "@/app/actions";
import { status, statusLabel, nextAction, filingEnabled, type Case } from "@/lib/visa/case";
import type { Action } from "@/lib/visa/actions";

type Props = {
  id: string;
  c: Case;
  version: number;
  preparing: boolean;
  replacement: { title: string; version: number } | null;
  savedPassport: { last4: string; expiry: string; issuer: string } | null;
  files: { document: string; version: number; evidenceId: string }[];
  destination: string;
};
const who: Record<string, string> = {
  traveler: "You",
  poros: "Poros",
  coordinator: "Your coordinator",
  reviewer: "Your specialist",
  adapter: "Draft adapter",
};

// A signed-in traveler's own application. Every change is sent to the
// server, which checks access and the version, then the page reloads its data.
export function CaseRoom(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const st = status(p.c);
  const next = nextAction(p.c);
  const waiting = p.preparing || next.who !== "traveler";
  // While Poros or staff are working, check back every few seconds.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => router.refresh(), p.preparing ? 1500 : 8000);
    return () => clearInterval(t);
  }, [waiting, p.preparing, router]);
  const act = (a: Action) =>
    new Promise<void>((done) =>
      start(async () => {
        setError("");
        const r = await caseAction(p.id, p.version, a);
        if (r.error) setError(r.error);
        done();
      }),
    );
  const busy = pending || p.preparing;
  return (
    <div className="lab case-room">
      <section className="status-card" aria-labelledby="status-title">
        <div>
          <p className="eyebrow">Your application · {p.destination}</p>
          <h2 id="status-title" data-status={st}>
            {p.preparing ? "Preparing your draft…" : statusLabel[st]}
          </h2>
          <p aria-live="polite">
            <strong>Next:</strong> {p.preparing ? "Poros is reading your files. This page updates by itself." : next.label}
            {!p.preparing && next.who !== "traveler" && " (" + who[next.who] + ")"}
          </p>
          {p.c.run && (
            <p className="lab-fine">
              Prepared by {p.c.run.label}
              {p.c.run.adapter === "baseline" ? " — no model was used" : ""}.
            </p>
          )}
          {p.savedPassport && (
            <p className="lab-fine">
              <Lock size={14} aria-hidden="true" /> Saved passport on your profile: {p.savedPassport.issuer} ending{" "}
              {p.savedPassport.last4}, expires {p.savedPassport.expiry}. This application uses only the files attached
              to it.
            </p>
          )}
          {error && (
            <p className="lab-alert" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="status-actions">
          {st === "not-started" && (
            <button className="btn coral" disabled={busy} onClick={() => act({ type: "prepare" })}>
              {busy ? "Preparing…" : "Prepare my draft"}
            </button>
          )}
          {st === "awaiting-replacement" &&
            (p.replacement ? (
              <button className="btn coral" disabled={busy} onClick={() => act({ type: "upload" })}>
                {busy ? "Checking…" : "Upload supplied file: " + p.replacement.title + " v" + p.replacement.version}
              </button>
            ) : (
              <p className="lab-fine">No further supplied test files.</p>
            ))}
          {st === "ready" && (
            <button className="btn coral" disabled={busy} onClick={() => act({ type: "final" })}>
              Start my final review
            </button>
          )}
          {st === "final-review" && (
            <div className="final">
              <button className="btn" disabled aria-describedby="filing-off">
                Submit application
              </button>
              <p id="filing-off" className="lab-fine">
                Filing is {filingEnabled ? "on" : "off"} in this test. Poros stops at your final review.
              </p>
            </div>
          )}
        </div>
      </section>
      <CaseBody
        c={p.c}
        act={act}
        simulated={false}
        actorName={who}
        href={(d) => {
          const f = p.files.find((x) => x.document === d.id && x.version === d.version);
          return f ? "/api/evidence/" + f.evidenceId : undefined;
        }}
      />
    </div>
  );
}
