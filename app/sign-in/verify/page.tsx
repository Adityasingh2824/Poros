import type { Metadata } from "next";
import { Shell, one } from "@/components/account/Shell";
import { consumeLink } from "@/app/actions";
import { server } from "@/lib/server/next";
import "../../account.css";

export const metadata: Metadata = {
  title: "Finish signing in — Poros",
  robots: { index: false },
  referrer: "no-referrer",
};

// Opening the link doesn't sign anyone in. The button does, so link scanners
// and previews can't use up the link.
export default async function Page({ searchParams }: PageProps<"/sign-in/verify">) {
  const token = one((await searchParams).token) ?? "";
  const s = server();
  return (
    <Shell actor={null} testMode={!!s?.cfg.testMode}>
      <h1>Finish signing in</h1>
      <section className="acct-card">
        <p>Continue on this device. If this is a shared device, remember to sign out when you’re done.</p>
        <form action={consumeLink}>
          <input type="hidden" name="token" value={token} />
          <button className="btn dark">Continue to Poros</button>
        </form>
      </section>
    </Shell>
  );
}
