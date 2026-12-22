import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Shell } from "@/components/account/Shell";
import { server, currentActor } from "@/lib/server/next";
import { asSystem } from "@/lib/server/db";
import "../../account.css";

export const metadata: Metadata = { title: "Test outbox — Poros", robots: { index: false } };

// Test mode only: stands in for email delivery on a local machine.
export default async function Page() {
  await connection();
  const s = server();
  if (!s || !s.cfg.testMode || process.env.NODE_ENV === "production" && process.env.POROS_ALLOW_TEST_OUTBOX !== "1") notFound();
  const rows = await asSystem(s.db, async (q) =>
    (
      await q.query<{ id: string; to_email: string; subject: string; body: string; created_at: string }>(
        "select id::text, to_email, subject, body, created_at::text from outbox o order by o.id desc limit 30",
      )
    ).rows,
  );
  const actor = await currentActor();
  return (
    <Shell actor={actor} testMode>
      <h1>Local test outbox</h1>
      <p className="muted">
        Simulated email on this machine. Sign-in links are single-use. Alert links require the recipient’s account.
      </p>
      <ol className="acct-list" aria-label="Messages, newest first">
        {rows.map((m) => {
          const link = m.body.match(/https?:\/\/\S+/)?.[0];
          return (
            <li className="acct-card" key={m.id}>
              <p className="acct-fine">
                To <strong>{m.to_email}</strong> · {m.created_at.slice(0, 19)}
              </p>
              <h2>{m.subject}</h2>
              <p>{m.body.replace(/https?:\/\/\S+/, "").trim()}</p>
              {link && (
                <p>
                  <a href={link.replace(s.cfg.appUrl, "")} data-to={m.to_email}>
                    Open link for {m.to_email}
                  </a>
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </Shell>
  );
}
