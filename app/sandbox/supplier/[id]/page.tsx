import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supplierAction } from "@/app/booking-actions";
import { BookingOffer, total } from "@/components/account/BookingOffer";
import { Shell, one } from "@/components/account/Shell";
import { supplierPage } from "@/lib/server/booking-view";
import { requireActor, server } from "@/lib/server/next";
import { Denied } from "@/lib/server/trips";
import "../../../account.css";
import "../../../bookings.css";

export const metadata = { title: "Simulated supplier checkout — Poros", robots: { index: false } };

export default async function Page({ params, searchParams }: PageProps<"/sandbox/supplier/[id]">) {
  const { id } = await params;
  const s = server();
  if (!s) redirect("/sign-in");
  if (s.cfg.bookings !== "local") notFound();
  const actor = await requireActor("/sandbox/supplier/" + id);
  const v = await supplierPage(s, actor, id).catch((e) => {
    if (e instanceof Denied) notFound();
    throw e;
  });
  return (
    <Shell actor={actor} testMode error={one((await searchParams).error)}>
      <div className="bk-stack">
        <h1>Simulated supplier checkout</h1>
        <p>{v.offer.supplier.name} · Only you can approve and pay here. No real money or booking leaves this site.</p>
        <section className="acct-card">
          <h2>Review your stay</h2>
          <BookingOffer offer={v.offer} quoted={v.open && !v.code} />
          {v.code ? (
            <p className="acct-note">
              Your test confirmation code is <strong>{v.code}</strong>. Enter it in Poros to verify this stay.
            </p>
          ) : v.open ? (
            <form action={supplierAction}>
              <input type="hidden" name="operation" value={id} />
              <button className="btn dark small">Approve and pay {total(v.offer)}</button>
            </form>
          ) : (
            <p>Checkout closed.</p>
          )}
        </section>
        <Link href={"/trips/" + v.trip + "/bookings"} prefetch={false}>
          Return to bookings
        </Link>
      </div>
    </Shell>
  );
}
