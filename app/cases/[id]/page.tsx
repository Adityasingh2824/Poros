import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Shell, one } from "@/components/account/Shell";
import { Documents } from "@/components/account/Documents";
import { applicationView } from "@/lib/server/reviews";
import { Denied } from "@/lib/server/trips";
import "../../reviews.css";
import { CaseRoom } from "@/components/account/CaseRoom";
import { server, requireActor } from "@/lib/server/next";
import { travelerCase } from "@/lib/server/cases";
import { countryByCode } from "@/lib/geo";
import "../../account.css";
import "../../visa.css";

export const metadata: Metadata = { title: "Your application — Poros", robots: { index: false } };

// Only the traveler who owns the application can open it. Anyone else gets
// the same not-found page as for a missing one.
export default async function Page({ params, searchParams }: PageProps<"/cases/[id]">) {
  const { id } = await params;
  const s = server();
  if (!s) redirect("/sign-in");
  const actor = await requireActor("/cases/" + id);
  const view = await travelerCase(s, actor, id);
  if (!view) {
    const application = await applicationView(s, actor, id).catch((e) => {
      if (e instanceof Denied) notFound();
      throw e;
    });
    return (
      <Shell actor={actor} testMode={s.cfg.testMode} error={one((await searchParams).error)} wide>
        <Documents view={application} />
      </Shell>
    );
  }
  return (
    <Shell actor={actor} testMode={s.cfg.testMode} wide>
      <div>
        <p>
          <Link href={"/trips/" + view.trip.id}>← {view.trip.title}</Link>
        </p>
        <h1>Your visa draft</h1>
        <p className="acct-fine">
          A fictional sample form for testing. Verified visa services for this journey: none. Poros never guarantees
          approval and nothing is filed.
        </p>
      </div>
      <CaseRoom
        id={id}
        c={view.case}
        version={view.version}
        preparing={view.preparing}
        replacement={view.replacement}
        savedPassport={view.savedPassport}
        files={view.files}
        destination={countryByCode(view.destination)?.name ?? view.destination}
      />
    </Shell>
  );
}
