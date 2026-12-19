import Link from "next/link";
import { Clock3, ShieldCheck } from "lucide-react";
import type { reviewQueue, specialistView } from "@/lib/server/specialists";
import { assignmentAction, decisionAction } from "@/app/review-actions";
import { outcomes } from "@/lib/coverage";
import { filingStates } from "@/lib/filing";
import { followUpAction } from "@/app/filing-actions";
import type { filingQueue } from "@/lib/server/filing-desk";

export function timeLabel(time?: Date) {
  return time
    ? new Date(time).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC"
    : "";
}
export function ReviewQueue({
  items,
  coordinator = false,
}: {
  items: Awaited<ReturnType<typeof reviewQueue>>;
  coordinator?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section className="rv" aria-label="Private application queue">
      {items.map((item) => (
        <article className="acct-card rv-task" key={item.id}>
          <div className="rv-stack">
            <p className="rv-kicker">
              <Clock3 aria-hidden size={16} />
              {item.late ? "Overdue" : item.days <= 7 ? "Urgent" : "Upcoming"} · {item.days} days to travel ·{" "}
              {item.id.slice(0, 8)}
            </p>
            <h2>
              {item.name} · {outcomes[item.category]}
            </h2>
            <p>
              <strong>{item.reason}</strong> {item.required && <span className="acct-tag warn">Mandatory</span>}
            </p>
            {item.assigned && (
              <p className="acct-fine">
                {item.assigned} · {item.late ? "Access ended" : "Due"} {timeLabel(item.due)}
              </p>
            )}
            {item.delay && <p className="rv-warning">{item.delay}</p>}
          </div>
          {coordinator ? (
            item.choices.length ? (
              <form action={assignmentAction} className="acct-form">
                <input type="hidden" name="case" value={item.id} />
                <input type="hidden" name="previous" value={item.current} />
                <label>
                  Available specialists
                  <select name="specialist" required defaultValue="">
                    <option value="" disabled>
                      Choose a reviewer
                    </option>
                    {item.choices.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="acct-fine">
                  Verified test scope · {item.name} · {outcomes[item.category]} review only. Due in 48 hours.
                </p>
                <button className="btn dark">{item.current ? "Reassign review" : "Assign review"}</button>
              </form>
            ) : (
              <p className="rv-warning">
                {item.available
                  ? "No other qualified reviewer available."
                  : "No qualified reviewer available. Keep the application on hold."}
              </p>
            )
          ) : (
            <Link className="btn dark" href={"/staff/cases/" + item.id}>
              Open assigned issue
            </Link>
          )}
        </article>
      ))}
    </section>
  );
}

export function FilingQueue({
  items,
}: {
  items: (Awaited<ReturnType<typeof filingQueue>>[number] & { place: string })[];
}) {
  if (!items.length) return null;
  return (
    <section className="rv" aria-label="Filings to follow up">
      <h2>Filings to follow up</h2>
      {items.map((item) => (
        <article className="acct-card rv-task" key={item.id}>
          <div className="rv-stack">
            <p className="rv-kicker">
              <Clock3 aria-hidden size={16} />
              {item.sent ? "Sent " + timeLabel(item.sent) : "Not sent"} · {item.id.slice(0, 8)}
            </p>
            <h3>
              {item.place} · {filingStates[item.state]}
            </h3>
            <p>{item.recipient}</p>
            {item.conflict && (
              <p className="rv-warning">
                The provider sent conflicting messages. Contact the provider before any step.
              </p>
            )}
            {item.waiting && <p>An appointment or reply is waiting for confirmation.</p>}
          </div>
          <form action={followUpAction}>
            <input type="hidden" name="case" value={item.id} />
            <button className="btn dark">Check provider status</button>
          </form>
        </article>
      ))}
    </section>
  );
}

export function Reviewer({ review: r }: { review: Awaited<ReturnType<typeof specialistView>> }) {
  const canAct = !!r.revision && r.files.length > 0;
  return (
    <div className="rv">
      <Link href="/staff">← Your assignments</Link>
      <header className="rv-heading">
        <p className="rv-kicker">
          <ShieldCheck size={17} aria-hidden /> {r.name} · Specialist review
        </p>
        <h1>{r.issue}</h1>
        <p>
          Due {timeLabel(r.due)} · Only approved evidence is shown. You cannot file or change this application.
        </p>
      </header>
      <div className="rv-layout">
        <form className="acct-card" action={decisionAction}>
          <input type="hidden" name="case" value={r.id} />
          <input type="hidden" name="assignment" value={r.assignment} />
          <input type="hidden" name="revision" value={r.revision ?? 0} />
          <h2>{canAct ? "Record a finding" : "Waiting for permission"}</h2>
          {canAct ? (
            <>
              <p>Check the latest approved versions. Request corrections on this issue at no additional cost.</p>
              {r.files.some((f) => f.kind === "invitation") && (
                <button className="btn secondary" name="decision" value="invitation">
                  Request corrected invitation
                </button>
              )}
              <button className="btn secondary" name="decision" value="identity">
                Request clearer passport
              </button>
              <button className="btn dark" name="decision" value="resolve">
                Resolve issue
              </button>
            </>
          ) : (
            <p>The traveler must approve the evidence before you can record a finding.</p>
          )}
          <button className="acct-link" name="decision" value="decline">
            Decline this assignment
          </button>
        </form>
        <div className="rv-stack">
          {r.files.map((f) => (
            <section className="acct-card" key={f.id}>
              <h2>
                {f.kind === "identity" ? "Passport extract" : "Invitation"} v{f.version}
              </h2>
              <pre>{f.text}</pre>
              <a className="acct-link" href={"/api/evidence/" + f.id} rel="noreferrer">
                Download this version
              </a>
            </section>
          ))}
          {!r.files.length && <div className="acct-card">No evidence shared with you.</div>}
        </div>
      </div>
    </div>
  );
}
