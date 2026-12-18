import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { CreditCard } from "lucide-react";
import { simulateCheckout } from "@/app/actions";
import { Shell, one } from "@/components/account/Shell";
import { usd } from "@/components/Preview";
import { requireActor, server } from "@/lib/server/next";
import { localCheckout } from "@/lib/server/payments";
import { Denied } from "@/lib/server/trips";
import "../../../account.css";

export const metadata = { title: "Local checkout simulator — Poros", robots: { index: false } };

export default async function Page({ params, searchParams }: PageProps<"/sandbox/checkout/[id]">) {
  const s = server();
  const { id } = await params;
  if (!s?.cfg.testMode || s.cfg.checkout !== "local" || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const actor = await requireActor("/trips");
  const session = await localCheckout(s, actor, id).catch((e) => {
    if (e instanceof Denied) notFound();
    throw e;
  });
  const back = "/trips/" + session.trip + "/pass";
  if (session.done) redirect(back);
  return (
    <Shell actor={actor} testMode error={one((await searchParams).error)}>
      <section className="pass-ticket checkout-simulator">
        <p className="pass-kicker">
          <CreditCard aria-hidden size={18} /> Local provider simulation
        </p>
        <h1>Test checkout</h1>
        <p>
          No card or real money. This simulates a provider holding a payment while Poros waits for confirmation.
        </p>
        <div className="pass-line subtotal">
          Poros trip pass <strong>{usd(session.total)} USD</strong>
        </div>
        <form action={simulateCheckout}>
          <input type="hidden" name="order" value={id} />
          {session.fresh ? (
            <button className="btn dark" name="result" value="paid">
              Simulate payment of {usd(session.total)}
            </button>
          ) : (
            <p role="alert">This offer changed. Close the checkout and review the new terms.</p>
          )}
          <button className="acct-link" name="result" value="expired">
            Close checkout without paying
          </button>
        </form>
        <Link href={back}>Return to pending order</Link>
      </section>
    </Shell>
  );
}
