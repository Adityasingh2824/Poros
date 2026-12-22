import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Shell } from "@/components/account/Shell";
import { SavedPlan } from "@/components/PlanStore";
import { TripDays } from "@/components/account/TripDays";
import { requireActor, server } from "@/lib/server/next";
import { planView } from "@/lib/server/itinerary";
import { locations, photo, sampleFor, travelDates } from "@/lib/travel";
import { shortPlace } from "@/lib/geo";
import { calendar } from "@/lib/itinerary";
import "../../../account.css";

export const metadata: Metadata = { title: "Day plan — Poros", robots: { index: false } };

export default async function Page({ params, searchParams }: PageProps<"/trips/[id]/days">) {
  const { id } = await params;
  const s = server();
  if (!s) redirect("/sign-in");
  const day = Number((await searchParams).day) - 1;
  const actor = await requireActor("/trips/" + id + "/days" + (Number.isInteger(day) ? "?day=" + (day + 1) : ""));
  const view = /^[0-9a-f-]{36}$/.test(id) ? await planView(s, actor, id) : null;
  if (!view) notFound();
  const { trip } = view;
  const initialDay = calendar(trip,view.plan.settings)[day]?.n;
  const sample = sampleFor(trip.to);
  return (
    <Shell actor={actor} testMode={s.cfg.testMode} wide>
      <Link href={"/trips/" + id}>← Trip and entry details</Link>
      <header className="days-cover">
        <img src={sample ? photo(sample) : "/art/sea.webp"} alt="" />
        <div>
          <h1>{shortPlace(trip.to!)}</h1>
          <p>
            {locations(trip).map(shortPlace).join(" → ")} · {travelDates(trip)}
          </p>
        </div>
      </header>
      <SavedPlan id={id} initial={view} initialDay={initialDay}>
        <TripDays id={id} />
      </SavedPlan>
    </Shell>
  );
}
