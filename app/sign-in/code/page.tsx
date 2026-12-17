import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Shell, one } from "@/components/account/Shell";
import { submitCode, signOutAction } from "@/app/actions";
import { server, currentActor } from "@/lib/server/next";
import "../../account.css";

export const metadata: Metadata = { title: "Authenticator code — Poros", robots: { index: false } };

export default async function Page({ searchParams }: PageProps<"/sign-in/code">) {
  const q = await searchParams;
  const actor = await currentActor();
  if (!actor) redirect("/sign-in");
  if (!actor.staffRole || actor.level === 2) redirect(actor.staffRole ? "/staff" : "/trips");
  return (
    <Shell actor={null} testMode={!!server()?.cfg.testMode} error={one(q.error)}>
      <h1>Enter your authenticator code</h1>
      <section className="acct-card">
        <p>Staff accounts need a second step before opening any application.</p>
        <form className="acct-form" action={submitCode}>
          <label>
            6-digit code
            <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required />
          </label>
          <div className="acct-row">
            <button className="btn dark">Verify</button>
          </div>
        </form>
        <form action={signOutAction}>
          <button className="acct-link">Cancel and sign out</button>
        </form>
      </section>
    </Shell>
  );
}
