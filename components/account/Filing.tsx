import Link from "next/link";
import { ArrowLeft, CalendarClock, FileCheck2, FlaskConical, History, LockKeyhole, Send } from "lucide-react";
import { filingAction } from "@/app/filing-actions";
import type { filingView } from "@/lib/server/filing-desk";
import type { Simulated } from "@/lib/server/filing-provider";
import { filingStates, modes, type FilingRoute } from "@/lib/filing";
import { examples, type Example, type Kind } from "@/lib/visa/maps";
import { timeLabel } from "./ReviewDesk";

type View = Awaited<ReturnType<typeof filingView>>;
type Current = NonNullable<View["current"]>;
type Preview = NonNullable<View["preview"]>;
const title = (kind: Kind) => (kind === "identity" ? "Passport extract" : "Invitation");
const when = (time: Date | string) => timeLabel(new Date(time));
const money = (minor: number, currency: string) =>
  minor ? "$" + (minor / 100).toFixed(2) + " " + currency : "Included";
// Shown in the place's own time, with its zone and offset spelled out.
function slotTime(startsAt: string, zone: string) {
  const at = new Date(startsAt);
  const format = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: zone, ...o });
  const offset = format({ timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  return format({ dateStyle: "full", timeStyle: "short" }).format(at) + " · " + zone + " (" + offset + ")";
}

function Do({
  id,
  action,
  value,
  token,
  primary = false,
  children,
}: {
  id: string;
  action: string;
  value?: string;
  token?: string;
  primary?: boolean;
  children: React.ReactNode;
}) {
  return (
    <form action={filingAction}>
      <input type="hidden" name="case" value={id} />
      {value && <input type="hidden" name="value" value={value} />}
      {token && <input type="hidden" name="token" value={token} />}
      <button name="action" value={action} className={primary ? "btn dark" : "acct-link"}>
        {children}
      </button>
    </form>
  );
}
function Recipient({ route }: { route: FilingRoute }) {
  return (
    <section className="acct-card">
      <h2>
        <Send aria-hidden size={19} /> Who receives it
      </h2>
      <p>
        <strong>{route.recipient}</strong> · {modes[route.mode]}
      </p>
      <p>{route.handoff}</p>
      <dl className="fl-facts">
        <div>
          <dt>Decision maker</dt>
          <dd>{route.authority}</dd>
        </div>
        <div>
          <dt>Timing</dt>
          <dd>{route.timing}</dd>
        </div>
      </dl>
      <h3>Fees</h3>
      <ul className="fl-list">
        {route.fees.map((f) => (
          <li key={f.label}>
            <span className="fl-line">
              <span>
                {f.label} · {f.payee}
              </span>
              <strong>{money(f.amountMinor, f.currency)}</strong>
            </span>
            <small>{f.terms}</small>
          </li>
        ))}
      </ul>
      <p className="acct-fine">
        Test amounts. Approving here moves no money. Route record {route.evidence.id} v{route.version} · reviewed{" "}
        {route.evidence.reviewed} · review due {route.evidence.reviewBy}. This is a fictional route.
      </p>
    </section>
  );
}
function FullApplication({
  data,
  revision,
  frozen,
}: {
  data: Preview["package"];
  revision: number;
  frozen?: string;
}) {
  const { journey: j } = data;
  return (
    <section className="acct-card rv-form">
      <div className="rv-kicker">
        <FileCheck2 aria-hidden size={18} /> {frozen ? "Approved copy" : "Current version"} · Revision {revision} ·{" "}
        {data.edition}
      </div>
      <h2>Full application</h2>
      <p>
        {[j.from, ...j.stops, j.to].map((p) => p?.name).join(" → ")} · {j.start} to {j.end}
      </p>
      <dl>
        {data.fields.map((row) => (
          <div key={row.id}>
            <dt>
              <span>{row.id}</span>
              {row.label}
            </dt>
            <dd>
              {row.value}
              <small>{row.source}</small>
            </dd>
          </div>
        ))}
      </dl>
      <h3>Documents</h3>
      <ul className="fl-list">
        {data.documents.map((d) => (
          <li key={d.id}>
            <a className="acct-link" href={"/api/evidence/" + d.id} rel="noreferrer">
              {title(d.kind)} v{d.version}
            </a>
          </li>
        ))}
      </ul>
      {frozen && (
        <p className="acct-fine">
          This copy can’t be edited. Corrections go out as a separate follow-up. Check code{" "}
          <span className="fl-digest">{frozen.slice(0, 16)}</span>
        </p>
      )}
    </section>
  );
}
function Changes({ changes: c }: { changes: Preview["changes"] }) {
  const changed = c && c.fields.length + c.documents.length > 0;
  return (
    <section className="acct-card">
      <h2>Changes since review</h2>
      {!c ? (
        <p>There is no earlier review to compare with. Read every field before you approve.</p>
      ) : (
        <>
          <p>
            {changed ? "Changed" : "Nothing changed"} since{" "}
            {c.by === "specialist" ? "your specialist finished" : "you first confirmed the draft"} · revision{" "}
            {c.revision} · {when(c.at)}
          </p>
          {changed && (
            <ul className="fl-list fl-change">
              {c.fields.map((f) => (
                <li key={f.label}>
                  <strong>{f.label}</strong>
                  <span>
                    <del>{f.from || "Empty"}</del> → <ins>{f.to || "Empty"}</ins>
                  </span>
                </li>
              ))}
              {c.documents.map((d) => (
                <li key={d.kind}>
                  New document · {title(d.kind)} v{d.version}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function Approve({ v, p }: { v: View; p: Preview }) {
  const personal = p.route.mode === "personal";
  return (
    <section className="acct-card rv-next" aria-label="Next action">
      <span className="fl-status">{filingStates.ready_for_review}</span>
      <h2>Check everything, then decide</h2>
      <p>
        {personal
          ? "Approving saves this exact version for you to take to " + p.route.recipient + ". Poros sends nothing."
          : "Approving lets Poros send revision " +
            p.revision +
            " to " +
            p.route.recipient +
            " for filing. Nothing else is shared."}
      </p>
      <h3>Only you can do this</h3>
      <ul>
        {personal && <li>Attend the service desk and submit the application yourself</li>}
        {p.route.steps.map((step) => (
          <li key={step.id}>{step.label}</li>
        ))}
        {p.route.appointment && <li>Attend an appointment after filing, at a time you approve</li>}
      </ul>
      <form action={filingAction} className="acct-form">
        <input type="hidden" name="case" value={v.id} />
        <input type="hidden" name="token" value={p.token} />
        <label className="check">
          <input type="checkbox" name="confirmed" value="yes" required /> I checked revision {p.revision}, its
          documents, the recipient, the fees and the changes.
        </label>
        {!personal && (
          <label>
            Test response
            <select name="rehearsal" defaultValue="normal">
              <option value="normal">Provider answers</option>
              <option value="response_lost">Received, but the answer is lost</option>
              <option value="never_arrived">Timeout before it arrives</option>
            </select>
          </label>
        )}
        <button className="btn dark" name="action" value="approve">
          {personal ? "Approve this version to take with me" : "Approve this version for filing"}
        </button>
      </form>
      <p className="acct-fine">
        {personal ? "" : "We send it only after your personal steps are done. "}Any edit ends this approval. The
        authority decides, and approval of your visa is never guaranteed.
      </p>
    </section>
  );
}

const guidance: Partial<Record<Current["state"], string>> = {
  queued: "Your approval is saved. We check your pass, route and version once more before sending.",
  with_partner:
    "The partner has your application. That is not a filing. We’re waiting for a filing receipt with an official reference.",
  unconfirmed:
    "We sent your application once and have no confirmed answer. It may or may not have arrived. We won’t send it again or open another route until the provider confirms.",
  filed:
    "We have a verified receipt for this exact version. Wait for the authority’s update. Filing is not approval.",
  info_requested: "The authority needs something from you. Your filed application stays as it is.",
};
function Next({ v, c }: { v: View; c: Current }) {
  const personal = c.route.mode === "personal";
  const settled = ["filed", "decided"].includes(c.state);
  return (
    <section className="acct-card rv-next" aria-label="Next action">
      <span className={"fl-status" + (settled ? " settled" : "")}>{filingStates[c.state]}</span>
      {c.decision ? (
        <Outcome v={v} d={c.decision} />
      ) : (
        <>
          <h2>{c.state === "awaiting_personal" ? "Your turn" : c.route.recipient}</h2>
          {guidance[c.state] && <p>{guidance[c.state]}</p>}
        </>
      )}
      {c.reference && (
        <dl className="fl-facts">
          <div>
            <dt>Application reference</dt>
            <dd>{c.reference}</dd>
          </div>
          <div>
            <dt>Filed</dt>
            <dd>{c.filedAt && when(c.filedAt)}</dd>
          </div>
        </dl>
      )}
      {c.state === "awaiting_personal" && personal && (
        <>
          <p>
            Take revision {c.revision} to {c.route.recipient} and submit it yourself. Then enter the reference on
            your slip. Until the desk confirms it, this application is not marked as filed.
          </p>
          <form action={filingAction} className="acct-form">
            <input type="hidden" name="case" value={v.id} />
            <label>
              Reference on your slip
              <input name="value" required maxLength={40} autoComplete="off" />
            </label>
            <button className="btn dark" name="action" value="confirm">
              Check my confirmation
            </button>
          </form>
        </>
      )}
      {c.state === "awaiting_personal" && !personal && (
        <>
          <p>Poros and its specialists can’t do these for you. We send revision {c.revision} once they’re done.</p>
          <ul className="fl-list">
            {c.steps.map((step) => (
              <li key={step.step}>
                <strong>{step.label}</strong>
                {step.completed_at ? (
                  <small>You completed this · {when(step.completed_at)}</small>
                ) : (
                  <Do id={v.id} action="step" value={step.step} token={c.id} primary>
                    {step.step === "signature" ? "I signed it myself" : "I completed this myself"}
                  </Do>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {(c.state === "awaiting_personal" || c.state === "queued") && (
        <Do id={v.id} action="cancel" token={c.id}>
          {personal ? "I haven’t submitted this. Cancel it" : "Cancel this approval"}
        </Do>
      )}
      {["unconfirmed", "with_partner"].includes(c.state) && (
        <Do id={v.id} action="check" primary>
          Check status now
        </Do>
      )}
    </section>
  );
}
function Outcome({ v, d }: { v: View; d: NonNullable<Current["decision"]> }) {
  const granted = d.outcome === "granted";
  return (
    <>
      <h2>{granted ? "Permission granted" : "Application refused"}</h2>
      <p>
        {d.authority} · {when(d.at)} · Reference {d.reference}
      </p>
      <p className="acct-fine">Source · {d.source}</p>
      <h3>What to do next</h3>
      <ul>
        {granted ? (
          <>
            <li>Check the name, passport number and dates on the decision against your passport.</li>
            <li>Read its conditions. A permission to travel does not guarantee entry at the border.</li>
            <li>Check the transit rules for each stop before you leave.</li>
          </>
        ) : (
          <>
            <li>Read the reasons and any deadline in the authority’s notice.</li>
            <li>
              Ask a qualified specialist which options apply. A new application needs a new check and approval.
            </li>
            <li>
              Review your bookings’ change terms. Your pass refund covers a route lost before filing, not an
              official refusal.
            </li>
          </>
        )}
      </ul>
      <Link className="acct-link" href={"/trips/" + v.trip + "/pass"}>
        Return to your trip
      </Link>
    </>
  );
}
function Appointments({ v, c }: { v: View; c: Current }) {
  if (!c.route.appointment || !c.filedAt) return null;
  const latest = c.appointments[0];
  const booked = c.appointments.find((a) => a.state === "confirmed");
  return (
    <section className="acct-card" aria-label="Appointment">
      <h2>
        <CalendarClock aria-hidden size={20} /> Appointment
      </h2>
      <p>
        {c.route.appointment.place}. {c.route.appointment.instructions}
      </p>
      {booked && (
        <div className="rv-consent">
          <strong>Confirmed · {booked.reference}</strong>
          <p>{slotTime(booked.slot.startsAt, booked.slot.zone)}</p>
        </div>
      )}
      {latest?.state === "unconfirmed" && (
        <>
          <p className="rv-warning">
            We asked for {slotTime(latest.slot.startsAt, latest.slot.zone)} and have no confirmation yet. Don’t
            travel to the appointment. We won’t request another time until this is settled.
          </p>
          <Do id={v.id} action="check" primary>
            Check booking status
          </Do>
        </>
      )}
      {latest?.state === "lost" && (
        <p className="rv-warning">Someone else took that time. Nothing was booked. Choose another.</p>
      )}
      {latest?.state === "withdrawn" && (
        <p className="rv-warning">The booking desk withdrew your time. Choose and approve a new one.</p>
      )}
      {latest?.state === "not_sent" && (
        <p className="rv-warning">
          The desk never received that request. Nothing was booked. Choose a time again.
        </p>
      )}
      {v.slots && latest?.state !== "unconfirmed" && (
        <>
          <h3>{booked ? "Change your time" : "Available times"}</h3>
          {booked && <p className="acct-fine">You keep your current time until the new one is confirmed.</p>}
          {!v.slots.length && (
            <p>
              No times are available now. This page shows new ones when the desk offers them. Check again later.
            </p>
          )}
          <ul className="fl-list">
            {v.slots.map((slot) => (
              <li key={slot.id}>
                <span>{slotTime(slot.startsAt, slot.zone)}</span>
                <Do id={v.id} action="book" value={slot.id} token={slot.token}>
                  {booked ? "Approve this change" : "Approve and book this time"}
                </Do>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
function FollowUps({ v, c }: { v: View; c: Current }) {
  const can = c.filedAt && !c.decision && c.route.actions.includes("evidence");
  if (!can && !c.followups.length) return null;
  const free = c.package.documents.filter(
    (d) => !c.followups.some((u) => u.topic === d.kind && u.state !== "confirmed"),
  );
  return (
    <section className="acct-card" aria-label="Follow-ups">
      <h2>Follow-ups</h2>
      <p className="acct-fine">Each one is separate from your filed application and needs its own approval.</p>
      {c.followups.length > 0 && (
        <ul className="fl-list">
          {c.followups.map((u) => (
            <li key={u.id}>
              <strong>{u.origin === "authority" ? "Requested by the authority" : "Your correction"}</strong>
              <span>
                {u.detail} · {title(u.topic)}
              </span>
              {u.due && u.state !== "confirmed" && <span>Reply by {when(u.due)}</span>}
              {u.state === "confirmed" && u.sent && (
                <small>
                  Receipt verified · {title(u.sent.kind)} v{u.sent.version}
                </small>
              )}
              {u.state === "unconfirmed" && (
                <>
                  <span>Sent once. Waiting for a receipt.</span>
                  <Do id={v.id} action="check">
                    Check status now
                  </Do>
                </>
              )}
              {u.state === "open" && !c.decision && (
                <>
                  {u.file && (
                    <span>
                      {u.file.scan === "clean" ? (
                        <a className="acct-link" href={"/api/evidence/" + u.file.id} rel="noreferrer">
                          Check {title(u.topic).toLowerCase()} v{u.file.version}
                        </a>
                      ) : u.file.scan === "quarantine" ? (
                        <>
                          Scanning v{u.file.version} privately. <a href={"/cases/" + v.id + "/filing"}>Refresh</a>
                        </>
                      ) : (
                        "That file can’t be used. Choose another."
                      )}
                    </span>
                  )}
                  {u.token && (
                    <Do id={v.id} action="reply" value={u.id} token={u.token} primary>
                      Approve and send v{u.file!.version} to {c.route.recipient}
                    </Do>
                  )}
                  {u.file?.scan !== "quarantine" && (
                    <form action={filingAction} className="acct-form">
                      <input type="hidden" name="case" value={v.id} />
                      <input type="hidden" name="token" value={u.id} />
                      <label>
                        {u.file ? "Use a different sample" : "Add a sample file"}
                        <select name="value">
                          {(Object.keys(examples) as Example[])
                            .filter((k) => examples[k][0] === u.topic)
                            .map((k) => (
                              <option key={k} value={k}>
                                {examples[k][1]}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button className="acct-link" name="action" value="file">
                        Add and scan privately
                      </button>
                    </form>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {can &&
        free.map((d) => (
          <Do key={d.kind} id={v.id} action="followup" value={d.kind}>
            Start a correction to the {title(d.kind).toLowerCase()}
          </Do>
        ))}
    </section>
  );
}
function TestControls({ v, c }: { v: View; c: Current }) {
  const list: [Simulated, string][] = [];
  if (c.route.mode === "personal" && !c.filedAt) {
    if (!c.slip) list.push(["desk_visit", "I visited the fictional desk"]);
  } else {
    if (c.state === "with_partner")
      list.push(
        ["reviewer_ack", "A reviewer says it looks good"],
        ["partner_files", "Partner sends a filing receipt"],
        ["partner_returns", "Partner returns it unfiled"],
      );
    if (c.filedAt && !c.decision) {
      list.push(["repeat_receipt", "Repeat the filing receipt"]);
      if (c.route.actions.includes("evidence") && c.state !== "info_requested")
        list.push(["request", "Authority asks for evidence"]);
      if (c.route.appointment) {
        list.push(
          ["booking_taken", "Next booking · time is taken"],
          ["booking_timeout", "Next booking · answer is lost"],
          ["no_slots", "Remove all times"],
          ["slots_back", "Offer times again"],
        );
        if (c.appointments.some((a) => a.state === "confirmed"))
          list.push(["slot_withdrawn", "Desk withdraws the appointment"]);
      }
      list.push(["granted", "Authority grants"], ["refused", "Authority refuses"]);
    }
  }
  if (!list.length && !c.slip) return null;
  return (
    <details className="acct-card fl-test">
      <summary>
        <FlaskConical aria-hidden size={17} /> Test provider controls
      </summary>
      <p className="acct-fine">
        Fictional events only. Each one sends a signed test message through the usual checks.
      </p>
      {c.slip && (
        <p>
          Fictional slip reference · <strong>{c.slip}</strong>
        </p>
      )}
      <div className="acct-row">
        {list.map(([event, name]) => (
          <Do key={event} id={v.id} action="simulate" value={event}>
            {name}
          </Do>
        ))}
      </div>
    </details>
  );
}
function Log({ v }: { v: View }) {
  if (!v.messages.length && !v.past.length) return null;
  return (
    <section className="acct-card" aria-label="Filing history">
      <h2>
        <History aria-hidden size={19} /> Filing history
      </h2>
      {v.messages.length > 0 && (
        <ol className="fl-log">
          {v.messages.map((m, i) => (
            <li key={i}>
              <strong>{m.title}</strong>
              {m.reference && " · " + m.reference}
              <small>
                {m.source} · {when(m.at)} · Revision {m.revision}
              </small>
            </li>
          ))}
        </ol>
      )}
      {v.past.length > 0 && (
        <>
          <h3>Earlier attempts</h3>
          <ul className="fl-list">
            {v.past.map((p, i) => (
              <li key={i}>
                <strong>{filingStates[p.state]}</strong>
                <span>
                  Revision {p.revision} · {p.recipient} · {when(p.at)}
                </span>
                {p.reason && <small>{p.reason}</small>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function Filing({ view: v }: { view: View }) {
  const { current: c, preview: p } = v;
  const destination = (c ?? p)?.package.journey.to?.name;
  return (
    <div className="rv">
      <Link className="rv-back" href={"/cases/" + v.id}>
        <ArrowLeft size={17} aria-hidden /> Private application
      </Link>
      <header className="rv-heading">
        <p className="rv-kicker">
          <LockKeyhole size={15} aria-hidden /> Private to you · Simulation
        </p>
        <h1>
          {destination ? destination + " · " : ""}
          {p ? "Final check" : "Filing and status"}
        </h1>
      </header>
      {c ? (
        <div className="rv-layout">
          <div className="rv-stack">
            <Next v={v} c={c} />
            <FollowUps v={v} c={c} />
            <Appointments v={v} c={c} />
            <TestControls v={v} c={c} />
          </div>
          <div className="rv-stack">
            <Log v={v} />
            <FullApplication data={c.package} revision={c.revision} frozen={c.digest} />
            <Recipient route={c.route} />
          </div>
        </div>
      ) : p ? (
        <div className="rv-layout">
          <div className="rv-stack">
            <Approve v={v} p={p} />
            <Changes changes={p.changes} />
            <Recipient route={p.route} />
          </div>
          <div className="rv-stack">
            <FullApplication data={p.package} revision={p.revision} />
            <Log v={v} />
          </div>
        </div>
      ) : (
        <>
          <section className="acct-card rv-next" aria-label="Next action">
            <span className="fl-status stopped">{v.unavailable ? filingStates.unavailable : "Not ready yet"}</span>
            <h2>{v.unavailable ? "We can’t file this for you now" : "Finish your draft first"}</h2>
            <p>{v.blocked}</p>
            {v.unavailable ? (
              <>
                <p>
                  Check your trip pass for another verified route or a refund where your agreed service was lost.
                  You can also apply yourself through the authority’s official service.
                </p>
                <Link className="btn dark" href={"/trips/" + v.trip + "/pass"}>
                  See your options
                </Link>
              </>
            ) : (
              <Link className="btn dark" href={"/cases/" + v.id}>
                Return to your draft
              </Link>
            )}
          </section>
          <Log v={v} />
        </>
      )}
    </div>
  );
}
