import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Shell } from "@/components/account/Shell";
import { server, requireActor } from "@/lib/server/next";
import { acceptInviteAction } from "@/app/actions";
import "../../account.css";

export const metadata: Metadata = {
  title: "Trip invitation — Poros",
  robots: { index: false },
  referrer: "no-referrer",
};

export default async function Page({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const s = server();
  if (!s) redirect("/sign-in");
  const actor = await requireActor("/invite/" + token);
  return (
    <Shell actor={actor} testMode={s.cfg.testMode}>
      <h1>Join a trip</h1>
      <section className="acct-card">
        <p>
          You’re signed in as <strong>{actor.email}</strong>. Invitations only work for the address they were sent to.
        </p>
        <p className="acct-fine">
          Joining shows you the route and who’s traveling. Your passport, residence and applications stay private to
          you, and others’ stay private to them.
        </p>
        <form action={acceptInviteAction}>
          <input type="hidden" name="token" value={token} />
          <button className="btn dark">Join this trip</button>
        </form>
      </section>
    </Shell>
  );
}
