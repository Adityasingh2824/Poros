import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Shell, one } from "@/components/account/Shell";
import { server, requireActor } from "@/lib/server/next";
import { coordinatorQueue, specialistWork } from "@/lib/server/cases";
import { assignAction } from "@/app/actions";
import { countryByCode } from "@/lib/geo";
import "../account.css";
import "../reviews.css";
import { FilingQueue, ReviewQueue } from "@/components/account/ReviewDesk";
import { reviewQueue } from "@/lib/server/specialists";
import { filingQueue } from "@/lib/server/filing-desk";
import { operations } from "@/lib/server/inbox";

export const metadata: Metadata = { title: "Work queue — Poros", robots: { index: false } };
const country = (c: string) => countryByCode(c)?.name ?? c;

// Staff see status and issue types. A coordinator never sees documents or
// answers; a specialist sees only what each traveler approved for them.
export default async function Page({ searchParams }: PageProps<"/staff">) {
  const q = await searchParams;
  const s = server();
  if (!s) redirect("/sign-in");
  const actor = await requireActor("/staff");
  if (!actor.staffRole) redirect("/trips");
  const items = await reviewQueue(s, actor);
  const shell = { actor, testMode: s.cfg.testMode, notice: one(q.notice), error: one(q.error), wide: true };
  if (actor.staffRole === "coordinator") {
    const flags = await operations(s, actor);
    const { cases, specialists } = await coordinatorQueue(s, actor);
    const filings = (await filingQueue(s, actor)).map((f) => ({ ...f, place: country(f.destination) }));
    return (
      <Shell {...shell}>
        <div>
          <p className="eyebrow">Poros coordinator</p>
          <h1>Applications needing attention</h1>
          <p className="muted">
            You see each application’s status and the kind of issue, never its documents or answers.
          </p>
        </div>
        {flags.length>0 && <section className="acct-card">
          <h2>Follow up with travelers</h2>
          <ul className="acct-list">{flags.map(f=><li key={f.id}>
            <strong>{f.traveler || "Traveler"}</strong> · {[
              f.failed && "Urgent delivery failed",
              f.late && "Deadline missed",
              f.missing && "Reviewer unavailable",
            ].filter(Boolean).join(" · ")}{f.due_at && " · "+f.due_at.toUTCString()} · Task {f.id.slice(0,8)}
          </li>)}</ul>
        </section>}
        <ReviewQueue items={items} coordinator />
        <FilingQueue items={filings} />
        {cases.length > 0 && (
          <div className="acct-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Traveler</th>
                  <th scope="col">Destination</th>
                  <th scope="col">Status</th>
                  <th scope="col">Issues</th>
                  <th scope="col">Specialist</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((c) => (
                  <tr key={c.id}>
                    <td>{c.traveler}</td>
                    <td>{country(c.destination_code)}</td>
                    <td>
                      {c.status}
                      <br />
                      <span className="acct-fine">{c.next_action}</span>
                    </td>
                    <td>{c.issues.length ? c.issues.join("; ") : "None"}</td>
                    <td>
                      {c.status === "Paused — with your coordinator" || c.specialist ? (
                        <form className="acct-row" action={assignAction}>
                          <input type="hidden" name="case" value={c.id} />
                          <label className="sr-only" htmlFor={"sp-" + c.id}>
                            Specialist for {c.traveler}
                          </label>
                          <select id={"sp-" + c.id} name="specialist" defaultValue={c.specialist ?? ""} required>
                            <option value="" disabled>
                              Choose
                            </option>
                            {specialists.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.display_name}
                              </option>
                            ))}
                          </select>
                          <button className="btn small secondary">{c.specialist ? "Reassign" : "Assign"}</button>
                        </form>
                      ) : (
                        <span className="acct-fine">Not needed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {cases.length === 0 && !items.length && !filings.length && !flags.length && <p className="muted">Nothing is waiting.</p>}
      </Shell>
    );
  }
  const work = await specialistWork(s, actor);
  return (
    <Shell {...shell}>
      <div>
        <p className="eyebrow">Specialist</p>
        <h1>Your assignments</h1>
        <p className="muted">
          You can open only the document versions each traveler approved for this assignment. Access ends when an
          assignment is reassigned.
        </p>
      </div>
      <ReviewQueue items={items} />
      <ul className="acct-list">
        {work.map((w) => (
          <li key={w.case_id} className="acct-card">
            <h2>
              <Link href={"/staff/cases/" + w.case_id}>Application to {country(w.destination_code)}</Link>
            </h2>
            <p>
              {w.status} · {w.issues.join("; ") || "No open issues"}
            </p>
          </li>
        ))}
      </ul>
      {work.length === 0 && !items.length && <p className="muted">No active assignments.</p>}
    </Shell>
  );
}
