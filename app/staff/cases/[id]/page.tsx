import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Shell } from "@/components/account/Shell";
import { server, requireActor } from "@/lib/server/next";
import { specialistCase } from "@/lib/server/cases";
import { findingAction } from "@/app/actions";
import { countryByCode } from "@/lib/geo";
import "../../../account.css";
import "../../../reviews.css";
import { Reviewer } from "@/components/account/ReviewDesk";
import { specialistView } from "@/lib/server/specialists";
import { Denied } from "@/lib/server/trips";

export const metadata: Metadata = { title: "Assigned application — Poros", robots: { index: false } };

export default async function Page({ params }: PageProps<"/staff/cases/[id]">) {
  const { id } = await params;
  const s = server();
  if (!s) redirect("/sign-in");
  const actor = await requireActor("/staff/cases/" + id);
  if (actor.staffRole !== "specialist") notFound();
  const view = await specialistCase(s, actor, id);
  if (!view) {
    const review = await specialistView(s, actor, id).catch((e) => {
      if (e instanceof Denied) notFound();
      throw e;
    });
    return (
      <Shell actor={actor} testMode={s.cfg.testMode} wide>
        <Reviewer review={review} />
      </Shell>
    );
  }
  const invitations = view.files.filter((f) => f.document.startsWith("inv"));
  const newest = invitations.at(-1);
  return (
    <Shell actor={actor} testMode={s.cfg.testMode} wide>
      <div>
        <p>
          <Link href="/staff">← Your assignments</Link>
        </p>
        <h1>Application to {countryByCode(view.destination)?.name ?? view.destination}</h1>
        <p>
          <strong>{view.status}.</strong> {view.issues.join("; ") || "No open issues"}
        </p>
        <p className="acct-fine">
          Shared with you for this assignment only. You can’t file, change answers or see anything the traveler kept
          private.
        </p>
      </div>
      {view.files.length === 0 ? (
        <section className="acct-card">
          <p>The traveler hasn’t approved any documents for you yet.</p>
        </section>
      ) : (
        <div className="acct-grid">
          {view.files.map((f) => (
            <section key={f.id} className="acct-card" aria-label={f.title + " version " + f.version}>
              <h2>
                {f.title} <span className="acct-tag">v{f.version}</span>
              </h2>
              <p className="acct-fine">
                {f.file} ·{" "}
                <a href={"/api/evidence/" + f.id} rel="noreferrer">
                  Download
                </a>
              </p>
              {f.pages.map((page, i) => (
                <pre className="file" key={i} tabIndex={0} aria-label={"Page " + (i + 1)}>
                  {page.join("\n")}
                </pre>
              ))}
            </section>
          ))}
        </div>
      )}
      {view.rawStatus === "with-reviewer" && newest && (
        <form action={findingAction} className="acct-card">
          <input type="hidden" name="case" value={id} />
          <input type="hidden" name="version" value={newest.version} />
          <p>
            Record your finding on invitation v{newest.version}. Poros applies the result to the traveler’s draft.
          </p>
          <button className="btn dark">Record finding for v{newest.version}</button>
        </form>
      )}
    </Shell>
  );
}
