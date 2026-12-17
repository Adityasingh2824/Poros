import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Shell, one } from "@/components/account/Shell";
import { requestLink } from "@/app/actions";
import { server, currentActor } from "@/lib/server/next";
import { safeNext } from "@/lib/server/auth";
import "../account.css";

export const metadata: Metadata = { title: "Sign in — Poros", robots: { index: false } };

export default async function Page({ searchParams }: PageProps<"/sign-in">) {
  const q = await searchParams;
  const next = safeNext(one(q.next));
  const s = server();
  const actor = await currentActor();
  if (actor && !(actor.staffRole && actor.level < 2)) redirect(actor.staffRole ? "/staff" : next);
  return (
    <Shell actor={null} testMode={!!s?.cfg.testMode} notice={one(q.notice)} error={one(q.error)}>
      <h1>Sign in to Poros</h1>
      {!s ? (
        <section className="acct-card">
          <h2>Accounts aren’t set up on this server</h2>
          <p>
            You can still explore destinations and use the free preview without an account. To run accounts locally,
            follow <code>docs/accounts.md</code>.
          </p>
          <p>
            <a className="btn dark" href="/">
              Back to the planner
            </a>
          </p>
        </section>
      ) : (
        <section className="acct-card">
          <p>
            We’ll email you a sign-in link that works once and expires after 15 minutes. You don’t need a password.
            Exploring destinations and the free preview never need an account.
          </p>
          <form className="acct-form" action={requestLink}>
            <input type="hidden" name="next" value={next} />
            <label>
              Email address
              <input name="email" type="email" required autoComplete="email" maxLength={254} />
            </label>
            <div className="acct-row">
              <button className="btn dark">Email me a sign-in link</button>
            </div>
          </form>
          <p className="acct-fine">
            Poros staff also enter a code from their authenticator app. On a shared device, sign out when you’re done.
          </p>
        </section>
      )}
    </Shell>
  );
}
