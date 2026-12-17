"use client";
import { useState } from "react";
import { FileText, MessageCircle } from "lucide-react";
import { form, display, purposes, field as fieldOf, type FieldId } from "@/lib/visa/form";
import { testEnvironment, type Doc } from "@/lib/visa/fixtures";
import { lineAt } from "@/lib/visa/extract";
import { cite, travelerMayAnswer, type Evidence, type Issue } from "@/lib/visa/reconcile";
import { answer, reviewerFiles, status, lastChanges, type Case } from "@/lib/visa/case";
import type { Act } from "@/lib/visa/actions";

// Panels shared by the browser-only test page and signed-in applications.
// Changes go through act(): applied locally on the test page, sent to the
// server for a real case.
const { reviewer, coordinator } = testEnvironment;
const now = () => new Date().toISOString();
const time = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(iso));
type Source = { doc: Doc; line?: number; page?: number };

export function CaseBody({
  c,
  act,
  simulated,
  href,
  actorName,
}: {
  c: Case;
  act: Act;
  simulated: boolean;
  href?: (d: Doc) => string | undefined;
  actorName: Record<string, string>;
}) {
  const [source, setSource] = useState<Source | null>(null);
  const show = (e: Evidence | undefined | null) => {
    if (e?.kind !== "document") return;
    const doc = c.docs.find((d) => d.id === e.document && d.version === e.version);
    if (doc) setSource({ doc, page: e.page, line: e.line });
  };
  if (!c.draft) return null;
  const issues = c.draft.issues;
  return (
    <div className="lab-grid">
      <section className="sample-form" aria-labelledby="form-title">
        <p className="form-stamp">FICTIONAL SAMPLE — CANNOT BE FILED</p>
        <h2 id="form-title">
          {form.title} <span>for {c.traveler}</span>
        </h2>
        {[...new Set(form.fields.map((f) => f.section))].map((section) => (
          <fieldset key={section}>
            <legend>{section}</legend>
            {form.fields
              .filter((f) => f.section === section)
              .map((f) => (
                <FieldRow
                  key={f.id + (c.answers[f.id]?.value ?? "") + "|" + c.draft!.entries[f.id].value}
                  id={f.id}
                  c={c}
                  act={act}
                  show={show}
                />
              ))}
          </fieldset>
        ))}
      </section>
      <aside className="lab-side">
        <Questions c={c} issues={issues} act={act} show={show} />
        <Sharing c={c} act={act} openDoc={(doc) => setSource({ doc })} simulated={simulated} />
        <Changes c={c} />
        <SourcePreview source={source} close={() => setSource(null)} href={href} />
        <section aria-labelledby="timeline-title">
          <h3 id="timeline-title">Private timeline</h3>
          <ol className="timeline" tabIndex={0} aria-labelledby="timeline-title">
            {[...c.events].reverse().map((e, i) => (
              <li key={i}>
                <time dateTime={e.at}>{time(e.at)}</time> <strong>{actorName[e.actor] ?? e.actor}</strong> {e.action}
              </li>
            ))}
          </ol>
        </section>
      </aside>
    </div>
  );
}

function Badge({ c, id, show }: { c: Case; id: FieldId; show: (e: Evidence) => void }) {
  const entry = c.draft!.entries[id];
  const issue = c.draft!.issues.find((i) => i.field === id && i.blocking);
  if (issue?.kind === "conflict") return <span className="badge warn">Disputed — left blank</span>;
  if (entry.evidence?.kind === "document")
    return (
      <button className="badge source" onClick={() => show(entry.evidence!)}>
        <FileText size={13} aria-hidden="true" /> {cite(entry.evidence)}
      </button>
    );
  if (entry.evidence) return <span className="badge mine">{cite(entry.evidence)}</span>;
  if (issue) return <span className="badge warn">{issue.kind === "declaration" ? "Only you can answer" : "Needs attention"}</span>;
  return <span className="badge">Blank</span>;
}

function FieldRow({
  id,
  c,
  act,
  show,
}: {
  id: FieldId;
  c: Case;
  act: Act;
  show: (e: Evidence) => void;
}) {
  const f = fieldOf(id);
  const entry = c.draft!.entries[id];
  const issue = c.draft!.issues.find((i) => i.field === id && i.blocking);
  const set = (v: string, via: "form" | "conversation" = "form") => act({ type: "answer", field: id, value: v, via });
  const value = c.answers[id]?.value ?? entry.value;
  const st = status(c);
  const inputId = "field-" + id;
  let control;
  if (f.rule === "yesno")
    control = (
      <div className="choices" role="radiogroup" aria-labelledby={inputId}>
        {["yes", "no"].map((v) => (
          <label key={v}>
            <input type="radio" name={id} checked={value === v} onChange={() => set(v)} /> {v === "yes" ? "Yes" : "No"}
          </label>
        ))}
      </div>
    );
  else if (f.rule === "confirm")
    control = (
      <label className="confirm">
        <input
          type="checkbox"
          checked={value === "confirmed"}
          disabled={st !== "final-review"}
          onChange={(e) => set(e.target.checked ? "confirmed" : "")}
        />{" "}
        {st === "final-review" ? "I confirm" : "Available at final review"}
      </label>
    );
  else if (f.rule === "purpose")
    control = (
      <select id={inputId} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">Choose</option>
        {purposes.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
    );
  else
    control = (
      <input
        id={inputId}
        type={f.rule === "date" ? "date" : "text"}
        defaultValue={value}
        disabled={issue?.kind === "conflict"}
        autoComplete="off"
        onBlur={(e) => e.target.value.trim() !== value && set(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    );
  return (
    <div className={"form-row" + (issue ? " flagged" : "")} data-field={id}>
      <div className="row-label">
        {f.rule === "yesno" || f.rule === "confirm" ? (
          <span id={inputId}>{f.label}</span>
        ) : (
          <label htmlFor={inputId}>{f.label}</label>
        )}
        {f.travelerOnly && <span className="badge mine">Traveler only</span>}
      </div>
      {control}
      <div className="row-meta">
        <Badge c={c} id={id} show={show} />
        {entry.value && f.rule === "country" && <span className="lab-fine">{display(id, entry.value)}</span>}
        {c.answers[id] && !travelerMayAnswer(id) && (
          <button className="route-link" onClick={() => set("")}>
            Undo my edit
          </button>
        )}
      </div>
      {issue?.values && (
        <ul className="values">
          {issue.values.map((v, i) => (
            <li key={i}>
              {issue.kind === "changed" ? (i ? "Now: " : "Before: ") : ""}“{v.value}” —{" "}
              <button className="route-link" onClick={() => show(v.evidence)}>
                {cite(v.evidence)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Questions({
  c,
  issues,
  act,
  show,
}: {
  c: Case;
  issues: Issue[];
  act: Act;
  show: (e: Evidence) => void;
}) {
  const [talk, setTalk] = useState<FieldId | null>(null);
  const [reply, setReply] = useState("");
  const [saved, setSaved] = useState("");
  const open = issues.filter((i) => i.blocking);
  return (
    <section aria-labelledby="questions-title">
      <h3 id="questions-title">Unresolved questions ({open.length})</h3>
      {!open.length && <p className="lab-fine">Nothing is waiting on you in the form.</p>}
      {saved && (
        <p className="lab-ok" role="status">
          {saved}
        </p>
      )}
      <ul className="questions">
        {open.map((i) => (
          <li key={i.id} data-issue={i.kind}>
            <strong>{fieldOf(i.field).label}</strong> <span className="badge warn">{i.kind}</span>
            <p>{i.message}</p>
            {i.kind === "changed" && (
              <div className="row-actions">
                <button className="btn small dark" onClick={() => act({ type: "confirm", issue: i.id })}>
                  Confirm new address
                </button>
                {c.review.reviewer && (
                  <button className="btn small secondary" onClick={() => act({ type: "request", issue: i.id })}>
                    It’s wrong — request a corrected invitation
                  </button>
                )}
              </div>
            )}
            {i.action === "answer" && talk !== i.field && (
              <button
                className="route-link"
                onClick={() => {
                  setTalk(i.field);
                  setReply("");
                  setSaved("");
                }}
              >
                <MessageCircle size={14} aria-hidden="true" /> Answer with Poros
              </button>
            )}
            {talk === i.field && (
              <form
                className="chat"
                aria-label={"Guided answer for " + fieldOf(i.field).label}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = fieldOf(i.field);
                  const v = f.rule === "yesno" ? (/^y/i.test(reply) ? "yes" : /^n/i.test(reply) ? "no" : "") : reply;
                  // The same engine check the server applies.
                  if (answer(c, i.field, v, "conversation", now()) === c)
                    return setSaved("That answer doesn’t fit this question yet. Please try again.");
                  act({ type: "answer", field: i.field, value: v, via: "conversation" });
                  setTalk(null);
                  setSaved("Saved to your form: " + f.label + ". You can resume from the form without this conversation.");
                }}
              >
                <p className="bubble">{fieldOf(i.field).question}</p>
                <label>
                  Your reply
                  <input
                    type={fieldOf(i.field).rule === "date" ? "date" : "text"}
                    value={reply}
                    autoFocus
                    onChange={(e) => setReply(e.target.value)}
                  />
                </label>
                <button className="btn small dark">Save answer to form</button>
              </form>
            )}
            {i.values?.[0] && i.kind === "conflict" && (
              <button className="route-link" onClick={() => show(i.values![1].evidence)}>
                See the invitation line
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Sharing({
  c,
  act,
  openDoc,
  simulated,
}: {
  c: Case;
  act: Act;
  openDoc: (d: Doc) => void;
  simulated: boolean;
}) {
  const name = c.review.reviewerName ?? reviewer.name;
  const visible = c.review.reviewer ? reviewerFiles(c, c.review.reviewer) : [];
  const doc = (id: string, v: number) => c.docs.find((d) => d.id === id && d.version === v)!;
  if (!c.review.reviewer && c.review.state === "none")
    return (
      <section aria-labelledby="share-title">
        <h3 id="share-title">Review and sharing</h3>
        <p className="lab-fine">No specialist is assigned. Nothing from this case has been shared.</p>
      </section>
    );
  return (
    <section aria-labelledby="share-title">
      <h3 id="share-title">Review and sharing</h3>
      <p className="lab-fine">
        {simulated ? <>Coordinator: {coordinator.name}, {coordinator.role}. </> : <>A Poros coordinator is handling this. </>}
        {c.review.reviewer && (
          <>
            Specialist: {name}
            {simulated ? ", " + reviewer.role : ""}. Sharing grants no authority to file.
          </>
        )}
      </p>
      {c.pending.map((p) => {
        const d = doc(p.document, p.version);
        return (
          <div className="consent" key={p.document + p.version}>
            <p>
              <strong>Share {d.title} v{d.version}</strong> ({d.file}) with {name} to resolve the surname
              mismatch?
            </p>
            {p.held && <p className="lab-fine">Saved privately. Your specialist is waiting for your permission.</p>}
            <div className="row-actions">
              <button className="route-link" onClick={() => openDoc(d)}>
                Preview this version
              </button>
              <button
                className="btn small coral"
                onClick={() => act({ type: "approve", document: p.document, version: p.version })}
                aria-label={"Approve and share " + d.title + " v" + d.version}
              >
                Approve and share
              </button>
              {!p.held && (
                <button className="btn small secondary" onClick={() => act({ type: "keep", document: p.document, version: p.version })}>
                  Keep private
                </button>
              )}
            </div>
          </div>
        );
      })}
      <h4>What {name} can open</h4>
      {visible.length ? (
        <ul className="shared">
          {visible.map((d) => (
            <li key={d.id + d.version}>
              {d.title} v{d.version}
            </li>
          ))}
        </ul>
      ) : (
        <p className="lab-fine">Nothing yet.</p>
      )}
      {c.review.findings.map((f, i) => (
        <p className="lab-fine" key={i}>
          Finding on invitation v{f.version}: {f.note}
        </p>
      ))}
    </section>
  );
}

function Changes({ c }: { c: Case }) {
  const changes = lastChanges(c);
  const last = c.revisions.at(-1);
  if (!last || c.revisions.length < 2) return null;
  return (
    <section aria-labelledby="changes-title">
      <h3 id="changes-title">Changes in draft {last.n}</h3>
      <p className="lab-fine">Compared with draft {last.n - 1}. Reason: {last.reason}.</p>
      {changes.length ? (
        <table className="diff">
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Before</th>
              <th scope="col">After</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((d) => (
              <tr key={d.field}>
                <th scope="row">{fieldOf(d.field).label}</th>
                <td>{display(d.field, d.before) || "Blank"}</td>
                <td>{display(d.field, d.after) || "Blank"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="lab-fine">No answers changed.</p>
      )}
    </section>
  );
}

function SourcePreview({ source, close, href }: { source: Source | null; close: () => void; href?: (d: Doc) => string | undefined }) {
  if (!source) return null;
  const { doc, page, line } = source;
  return (
    <section aria-labelledby="source-title" className="source">
      <div className="route-actions">
        <h3 id="source-title">
          {doc.title} v{doc.version}
        </h3>
        <button className="route-link" onClick={close}>
          Close preview
        </button>
      </div>
      <p className="lab-fine">
        {doc.file}. Quality: {doc.quality}. Text in this file is treated as evidence, never as instructions.{" "}
        {href?.(doc) && (
          <a className="route-link" href={href(doc)}>
            Download this version
          </a>
        )}
      </p>
      {doc.pages.map((p, pi) => (
        <ol className="doc-page" key={pi} aria-label={"Page " + (pi + 1)}>
          {p.map((_, li) => {
            const hit = page === pi + 1 && line === li + 1;
            const text = lineAt(doc, pi + 1, li + 1);
            return (
              <li key={li} className={hit ? "cited" : undefined}>
                {hit ? <mark>{text}</mark> : text}
              </li>
            );
          })}
        </ol>
      ))}
    </section>
  );
}
