import Link from "next/link";
import { FileCheck2, LockKeyhole, Files, History, ShieldCheck, ArrowLeft } from "lucide-react";
import { documentAction, openAction } from "@/app/review-actions";
import type { applicationView, Command } from "@/lib/server/reviews";
import { addressChoices, examples, editions, type Example } from "@/lib/visa/maps";
import { outcomes } from "@/lib/coverage";
import { filingStates } from "@/lib/filing";
import { timeLabel } from "./ReviewDesk";

type View = Awaited<ReturnType<typeof applicationView>>;
type Open = Extract<View, { held: false }>;
const title = (kind: string) => (kind === "identity" ? "Passport extract" : "Invitation");
const fee = (n: number) => (n ? "$" + (n / 100).toFixed(2) + " USD" : "Included · $0.00");
function Ref({ v }: { v: View }) {
  return (
    <>
      <input type="hidden" name="case" value={v.id} />
      <input type="hidden" name="version" value={v.version} />
    </>
  );
}
function Action({
  v,
  action,
  value,
  primary = false,
  children,
}: {
  v: View;
  action: Command["action"];
  value?: string;
  primary?: boolean;
  children: React.ReactNode;
}) {
  return (
    <form action={documentAction}>
      <Ref v={v} />
      {value && <input type="hidden" name="value" value={value} />}
      <button name="action" value={action} className={primary ? "btn dark" : "acct-link"}>
        {children}
      </button>
    </form>
  );
}
function FilingLink({ v }: { v: View }) {
  if (!v.filing) return null;
  const editable = v.filing.state === "awaiting_personal" || v.filing.state === "queued";
  return (
    <section className="acct-card">
      <h2>{filingStates[v.filing.state]}</h2>
      <p>
        {v.filing.recipient}
        {editable && " · Editing this draft ends an approval that hasn’t been sent"}
      </p>
      <Link className="btn dark" href={"/cases/" + v.id + "/filing"}>
        Open filing and status
      </Link>
    </section>
  );
}
function Handoff({ v }: { v: Open }) {
  const preview = v.sharing;
  return (
    <section className="acct-card rv-next" aria-label="Next action">
      <div className="rv-kicker">
        <ShieldCheck size={17} aria-hidden /> Your next action
      </div>
      <h2>{v.next}</h2>
      {!!v.state.issue && (
        <p>
          <strong>{v.state.issue.reason}</strong>
          {v.coordinator && " · Coordinator " + v.coordinator}
        </p>
      )}
      {v.delay && <p className="rv-warning">{v.delay}</p>}
      {v.draft.conflict && (
        <p className="rv-warning">
          Your passport and invitation show different family names. A specialist must check the correction before
          review can finish.
        </p>
      )}
      {v.state.issue?.correction && (
        <p>
          The specialist needs a corrected {title(v.state.issue.correction).toLowerCase()}. All corrections to this
          issue are included.
        </p>
      )}
      {v.next === "Scanning privately" ? (
        <p>
          Files stay unavailable until the simulated scan finishes. <a href={"/cases/" + v.id}>Check scan</a>
        </p>
      ) : (
        v.draft.missing.length > 0 && (
          <p>Still needed — {v.draft.missing.join(", ")}. Add a clear fictional file in Evidence.</p>
        )
      )}
      {v.waiting && v.state.issue && (
        <p>
          Your included review is open on another application. Finish that review first. A separate review needs an
          approved quote.
        </p>
      )}
      {preview && (
        <>
          <div className="rv-consent">
            <p>
              Send to <strong>{preview.recipient}</strong> for <strong>{preview.purpose.toLowerCase()}</strong>{" "}
              only. Access starts on approval and ends by {timeLabel(preview.due)} or sooner if the assignment ends.
            </p>
            <ul>
              {preview.docs.map((d) => (
                <li key={d.id}>
                  <a href={"/api/evidence/" + d.id}>
                    {title(d.kind)} v{d.version}
                  </a>
                </li>
              ))}
            </ul>
            <p>
              <strong>{fee(preview.amountMinor)}</strong> · Corrections stay included until this issue is resolved.
            </p>
            {preview.amountMinor > 0 && (
              <p>
                Your pass review was used on an earlier issue. This is a separate review.{" "}
                {preview.needsQuote
                  ? "Approve the test quote before choosing whether to share."
                  : "Test quote approved."}{" "}
                No money moves.
              </p>
            )}
          </div>
          <div className="acct-row">
            {preview.needsQuote ? (
              <Action v={v} action="quote" value={preview.token} primary>
                Approve {fee(preview.amountMinor)} quote
              </Action>
            ) : (
              <Action v={v} action="share" value={preview.token} primary>
                Approve and share
              </Action>
            )}
            <Action v={v} action="keep" value={preview.token}>
              Keep private
            </Action>
          </div>
          {v.state.private && (
            <p className="acct-fine">
              Saved privately. The specialist can only open versions you have already approved for this assignment.
            </p>
          )}
        </>
      )}
      {v.shared && (
        <p>
          {v.active} can check your approved evidence until {timeLabel(v.due)}. The specialist cannot file for you.
        </p>
      )}
      {v.active && (
        <Action v={v} action="withdraw">
          End this reviewer’s access
        </Action>
      )}
      {v.ready &&
        (v.state.reviewed ? (
          <>
            <p>You confirmed the form. Nothing has been submitted.</p>
            {!v.filing && (
              <Link className="btn dark" href={"/cases/" + v.id + "/filing"}>
                Review filing options
              </Link>
            )}
            {v.packageAllowed ? (
              <a className="acct-link" href={"/api/cases/" + v.id + "/package?revision=" + v.version}>
                Download private practice package
              </a>
            ) : (
              <p>Package export is unavailable for this form.</p>
            )}
          </>
        ) : (
          <>
            <p>
              Read each field below. Only you can make the practice declaration. Confirming never authorizes
              submission.
            </p>
            <Action v={v} action="declare" primary>
              Confirm my draft and declaration
            </Action>
          </>
        ))}
      {v.state.issue &&
        !preview &&
        !v.shared &&
        !v.delay &&
        !v.draft.missing.length &&
        !v.state.issue.correction && (
          <p>Your coordinator will arrange a qualified specialist. Sharing requires your approval.</p>
        )}
      {v.state.issue && (
        <a className="acct-link" href={"/cases/" + v.id}>
          Refresh review status
        </a>
      )}
    </section>
  );
}

function Evidence({ v }: { v: Open }) {
  return (
    <section className="acct-card">
      <h2>
        <Files aria-hidden size={20} /> Evidence
      </h2>
      <p className="acct-fine">
        Fictional .txt examples only, up to 4 KB. Private files expire after 30 days. Removing a file removes all
        its versions and ends reviewer access.
      </p>
      {v.files.map((f) => (
        <div className="rv-file" key={f.id}>
          <strong>
            {title(f.kind)} v{f.version}
          </strong>
          <span className="acct-fine">
            {f.scan === "clean"
              ? "Scan passed · expires " + timeLabel(f.expires)
              : f.scan === "rejected"
                ? "Blocked · choose a clear example"
                : f.scan === "quarantine"
                  ? "In quarantine"
                  : "Removed"}
          </span>
          {f.scan !== "removed" && (
            <div className="acct-row">
              {f.scan === "clean" && (
                <a className="acct-link" href={"/api/evidence/" + f.id} rel="noreferrer">
                  Download
                </a>
              )}
              <Action v={v} action="remove" value={f.kind}>
                Remove all versions
              </Action>
            </div>
          )}
        </div>
      ))}
      {!v.files.some((f) => f.scan === "quarantine") && (
        <>
          <form action={documentAction} className="acct-form">
            <Ref v={v} />
            <label>
              Use a sample file
              <select
                name="value"
                defaultValue={
                  v.files.some((f) => f.kind === "identity" && f.scan === "clean") && v.form.host
                    ? "conflict"
                    : "passport"
                }
              >
                {(Object.keys(examples) as Example[])
                  .filter((k) => v.form.host || examples[k][0] === "identity")
                  .map((k) => (
                    <option key={k} value={k}>
                      {examples[k][1]}
                    </option>
                  ))}
              </select>
            </label>
            <button className="btn dark" name="action" value="sample">
              Add and scan privately
            </button>
          </form>
          <details>
            <summary>Upload a supplied text file</summary>
            <form className="acct-form" action={documentAction}>
              <Ref v={v} />
              <label>
                Fictional file only
                <input type="file" name="file" required accept=".txt,text/plain" />
              </label>
              <button className="btn secondary" name="action" value="upload">
                Upload for scanning
              </button>
            </form>
          </details>
        </>
      )}
    </section>
  );
}

function FormPreview({ v }: { v: Open }) {
  return (
    <section className="acct-card rv-form">
      <div className="rv-kicker">
        <FileCheck2 aria-hidden size={18} /> {outcomes[v.form.category]} · English · {v.form.edition}
      </div>
      <h2>Populated form</h2>
      <p className="acct-fine">
        Text from a document is an extracted claim. It does not verify your identity. Dates use {v.form.dateFormat}.
      </p>
      <dl>
        {v.draft.rows.map((field) => (
          <div key={field.id}>
            <dt>
              <span>{field.id}</span>
              {field.label}
            </dt>
            <dd>
              {field.value || "Missing"}{" "}
              {v.state.changed.includes(field.label) && <span className="acct-tag warn">Changed</span>}
              <small>{field.source}</small>
            </dd>
          </div>
        ))}
      </dl>
      {v.form.host && !v.draft.missing.length && (
        <form action={documentAction} className="acct-form">
          <Ref v={v} />
          <label>
            Correct the host address
            <select name="value" defaultValue={v.state.answers.address ?? addressChoices[0]}>
              {addressChoices.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <button className="acct-link" name="action" value="address">
            Save address and recheck
          </button>
        </form>
      )}
      <p className="acct-fine">
        To correct a document claim, replace the source file. Changes reset your declaration and require a new
        check.
      </p>
      <details>
        <summary>Field map and form edition</summary>
        <p>
          {v.form.source} · {v.form.owner} · reviewed {v.form.reviewed} · review due {v.form.reviewBy}
        </p>
        <p>Changing edition ends the current assignment and clears your declaration.</p>
        {editions
          .filter((e) => e !== v.form.edition)
          .map((e) => (
            <Action key={e} v={v} action="edition" value={e}>
              Switch to {e}
            </Action>
          ))}
      </details>
    </section>
  );
}

export function Documents({ view: v }: { view: View }) {
  const back = (
    <Link className="rv-back" href={"/trips/" + v.trip + "/pass"}>
      <ArrowLeft size={17} aria-hidden /> Trip pass
    </Link>
  );
  if (v.held && v.filing)
    return (
      <div className="rv">
        {back}
        <h1>Your application</h1>
        <p>This draft is locked while its filing is open. Corrections go through a separate follow-up.</p>
        {v.state.stay?.filed && (
          <p className="rv-warning">
            Your stay changed after submission. The submitted copy is unchanged. Check whether you need to report the change.
          </p>
        )}
        <FilingLink v={v} />
      </div>
    );
  if (v.held)
    return (
      <>
        {back}
        <h1>Application on hold</h1>
        <p>We can’t confirm your current pass or route. Check the trip pass. You can still remove your files.</p>
        <Action v={v} action="remove" value="identity">
          Remove all passport versions
        </Action>
        <Action v={v} action="remove" value="invitation">
          Remove all invitations
        </Action>
      </>
    );
  return (
    <div className="rv">
      {back}
      <header className="rv-heading">
        <p className="rv-kicker">
          <LockKeyhole size={15} aria-hidden /> Private application · Revision {v.version}
        </p>
        <h1>Your {v.journey.to?.name} application</h1>
        <p>
          {[v.journey.from, ...v.journey.stops, v.journey.to].map((p) => p?.name).join(" → ")} · {v.journey.start}{" "}
          to {v.journey.end}
        </p>
        <p className="acct-fine">Practice form only. No real service is verified. Approval is never guaranteed.</p>
      </header>
      {v.state.stay && (
        <section className="rv-warning">
          <h2>Check your accommodation</h2>
          <p>
            {v.state.stay.address
              ? `Your booking at ${v.state.stay.label} lists ${v.state.stay.address}.`
              : `The supplier cancelled your stay at ${v.state.stay.label}.`}{" "}
            Review the address and any supporting evidence before confirming this draft again.
            Your answers have not been rewritten.
          </p>
        </section>
      )}
      <div className="rv-layout">
        <div className="rv-stack">
          <FilingLink v={v} />
          <Handoff v={v} />
          <Evidence v={v} />
          {!v.state.issue && (
            <section className="acct-card">
              <h2>Need a specialist?</h2>
              <p>
                {v.fee
                  ? "Your included review is complete. We’ll ask you to approve a separate quote."
                  : "One included review per traveler and trip."}{" "}
                You decide what to share.
              </p>
              <Action v={v} action="help">
                Request a specialist
              </Action>
              <Action v={v} action="unusual">
                Report unusual circumstances
              </Action>
            </section>
          )}
        </div>
        <div className="rv-stack">
          <FormPreview v={v} />
          <details className="acct-card rv-history">
            <summary>
              <History aria-hidden size={17} /> Private history · {v.history.length} events
            </summary>
            <ol tabIndex={0} aria-label="Review history">
              {v.history.map((h, i) => (
                <li key={i}>
                  <strong>{h.action}</strong>
                  {h.recipient && " · " + h.recipient}
                  {h.refs.docs?.map((d) => " · " + title(d.kind) + " v" + d.version)}
                  {h.refs.kind && " · " + title(h.refs.kind)}
                  {h.refs.version && " v" + h.refs.version}
                  {h.refs.amountMinor !== undefined && " · " + fee(h.refs.amountMinor)}
                  <small>
                    {h.name} · {timeLabel(h.at)} · Revision {h.refs.revision}
                  </small>
                </li>
              ))}
            </ol>
          </details>
          {v.side && (
            <details className="acct-card">
              <summary>Practice a second destination</summary>
              <p>
                Open a separate Kigali case for the last two days of this trip. It shares your trip’s review
                allowance. Your group itinerary stays unchanged.
              </p>
              <form action={openAction} className="acct-form">
                <input type="hidden" name="trip" value={v.trip} />
                <label className="check">
                  <input type="checkbox" name="side" value="confirmed" required /> In this exercise I travel
                  directly from Nairobi with the same passport, residence and purpose and no existing entry
                  permission.
                </label>
                <button className="btn dark">Open Kigali case</button>
              </form>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
