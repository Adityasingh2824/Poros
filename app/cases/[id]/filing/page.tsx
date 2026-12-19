import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Shell, one } from "@/components/account/Shell";
import { Filing } from "@/components/account/Filing";
import { filingView } from "@/lib/server/filing-desk";
import { Denied } from "@/lib/server/trips";
import { server, requireActor } from "@/lib/server/next";
import "../../../account.css";
import "../../../reviews.css";
import "../../../filing.css";

export const metadata: Metadata = { title: "Filing and status — Poros", robots: { index: false } };

// Only the traveler who owns the application. Staff and companions get the
// same not-found page as for a missing one.
export default async function Page({ params, searchParams }: PageProps<"/cases/[id]/filing">) {
  const { id } = await params;
  const s = server();
  if (!s) redirect("/sign-in");
  const actor = await requireActor("/cases/" + id + "/filing");
  const view = await filingView(s, actor, id).catch((e) => {
    if (e instanceof Denied) notFound();
    throw e;
  });
  return (
    <Shell actor={actor} testMode={s.cfg.testMode} error={one((await searchParams).error)} wide>
      <Filing view={view} />
    </Shell>
  );
}
