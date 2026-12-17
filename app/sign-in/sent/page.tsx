import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Shell } from "@/components/account/Shell";
import { server } from "@/lib/server/next";
import "../../account.css";

export const metadata: Metadata = { title: "Check your email — Poros", robots: { index: false } };

export default async function Page() {
  await connection();
  const s = server();
  return (
    <Shell actor={null} testMode={!!s?.cfg.testMode}>
      <h1>Check your email</h1>
      <section className="acct-card">
        <p>If that address can use Poros, a sign-in link is on its way. It works once and expires in 15 minutes.</p>
        {s?.cfg.testMode && (
          <p>
            Test mode: no email is sent. Open the <Link href="/dev/outbox">local test outbox</Link> to find the link.
          </p>
        )}
        <p>
          <Link href="/sign-in">Use a different address</Link>
        </p>
      </section>
    </Shell>
  );
}
