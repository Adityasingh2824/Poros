import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Shell, one } from "@/components/account/Shell";
import { ImportDraft } from "@/components/account/ImportDraft";
import { server, requireActor } from "@/lib/server/next";
import { listTrips } from "@/lib/server/trips";
import "../account.css";

export const metadata: Metadata = { title: "My trips — Poros", robots: { index: false } };

export default async function Page({ searchParams }: PageProps<"/trips">) {
  const q = await searchParams;
  const s = server();
  if (!s) redirect("/sign-in");
  const actor = await requireActor("/trips");
  if (actor.staffRole) redirect("/staff");
  const trips = await listTrips(s.db, actor);
  const next = trips.find((t) => t.caseId) ?? trips[0];
  return (
    <Shell actor={actor} testMode={s.cfg.testMode} notice={one(q.notice)} error={one(q.error)}>
      <div>
        <p className="eyebrow">Signed in as {actor.displayName || actor.email}</p>
        <h1>My trips</h1>
      </div>
      {next && (
        <section className="acct-card next" aria-labelledby="next-title">
          <h2 id="next-title">Your next task</h2>
          <p>
            <strong>{next.title}:</strong> {next.next}
          </p>
          <p>
            <Link className="btn dark" href={next.caseId ? "/cases/" + next.caseId : "/trips/" + next.id}>
              Continue
            </Link>
          </p>
        </section>
      )}
      <ImportDraft open={one(q.import) === "1" || trips.length === 0} />
      <section aria-labelledby="list-title">
        <h2 id="list-title">Trips</h2>
        {trips.length === 0 ? (
          <p className="muted">
            No trips yet. <Link href="/">Plan a route</Link>, then save it here, or open an invitation from a fellow
            traveler.
          </p>
        ) : (
          <ul className="acct-list">
            {trips.map((t) => (
              <li key={t.id} className="acct-card">
                <h3>
                  <Link href={"/trips/" + t.id}>{t.title}</Link>
                </h3>
                <p className="acct-fine">
                  {t.start && t.end ? t.start + " to " + t.end : "Dates not set"} ·{" "}
                  {t.organizer ? "You organize this trip" : "You’re traveling"}
                </p>
                <p>
                  <strong>Next:</strong> {t.next}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Shell>
  );
}
