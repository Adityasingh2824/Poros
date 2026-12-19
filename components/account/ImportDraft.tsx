"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { readDraft, saveDraft, type Draft } from "@/lib/draft";
import { locationLabel } from "@/lib/geo";
import { importDraft } from "@/app/actions";
import type { Location } from "@/lib/geo";

// Offers to copy this browser's route and preferences into the account.
// Nothing is sent until the traveler chooses to, and uncertain places from an
// older version must be confirmed first.
export function ImportDraft({ open }: { open: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [raw, setRaw] = useState<unknown>(null);
  const [confirmFrom, setFrom] = useState(false);
  const [confirmTo, setTo] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      const v2 = localStorage.getItem("poros-trip-v2");
      const text = v2 ?? localStorage.getItem("poros-trip-v1");
      if (!text) return;
      const d = readDraft(text, !v2);
      setDraft(d);
      setRaw(JSON.parse(saveDraft(d)));
    } catch {}
  }, []);
  if (!draft) return null;
  const t = draft.trip;
  const from: Location | null = t.from ?? draft.confirm.from ?? null;
  const to: Location | null = t.to ?? draft.confirm.to ?? null;
  if (!from || !to) return null;
  const needFrom = !t.from && !!draft.confirm.from;
  const needTo = !t.to && !!draft.confirm.to;
  return (
    <details className="acct-card next" open={open}>
      <summary>
        <strong>Save the route from this browser</strong>
      </summary>
      <p>
        {locationLabel(from)} → {t.stops.map((s) => locationLabel(s) + " → ").join("")}
        {locationLabel(to)}
        {t.start && t.end ? " · " + t.start + " to " + t.end : ""}
      </p>
      <p className="acct-fine">
        Copied: places, dates, budget, pace, interests and changes to your day plan. Never copied: names, passport,
        residence, purpose, where you’re staying, notes, spending, checklist progress, consent or approvals.
      </p>
      {(needFrom || needTo) && (
        <fieldset className="acct-form">
          <legend>An earlier version of Poros filled these in for you. Confirm them or change them in the planner.</legend>
          {needFrom && (
            <label className="check">
              <input type="checkbox" checked={confirmFrom} onChange={(e) => setFrom(e.target.checked)} />
              I’m departing from {locationLabel(from)}
            </label>
          )}
          {needTo && (
            <label className="check">
              <input type="checkbox" checked={confirmTo} onChange={(e) => setTo(e.target.checked)} />
              I’m going to {locationLabel(to)}
            </label>
          )}
        </fieldset>
      )}
      {error && (
        <p className="acct-alert" role="alert">
          {error}
        </p>
      )}
      <div className="acct-row">
        <button
          className="btn dark"
          disabled={busy || (needFrom && !confirmFrom) || (needTo && !confirmTo)}
          onClick={async () => {
            setBusy(true);
            setError("");
            const r = await importDraft({ draft: raw, confirmFrom, confirmTo });
            setBusy(false);
            if ("trip" in r && r.trip) router.push("/trips/" + r.trip);
            else setError(r.error ?? "Couldn’t save this route.");
          }}
        >
          Save to my account
        </button>
        <a className="acct-link" href="/">
          Edit in the planner first
        </a>
      </div>
    </details>
  );
}
