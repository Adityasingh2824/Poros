import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { signOutAction } from "@/app/actions";
import type { Actor } from "@/lib/server/db";

// Frame for signed-in pages: plain navigation, the test-mode notice, and a
// clear sign-out for shared devices.
export function Shell({
  actor,
  testMode,
  notice,
  error,
  children,
  wide,
}: {
  actor: Actor | null;
  testMode: boolean;
  notice?: string;
  error?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="acct">
      {testMode && (
        <p className="acct-test" role="note">
          <FlaskConical size={16} aria-hidden="true" />
          <span>
            <strong>Test mode.</strong> Fictional data and simulated services only. No real payments, filings,
            bookings or messages.
          </span>
        </p>
      )}
      <header className="acct-bar">
        <Link className="acct-brand" href="/">
          Poros
        </Link>
        <nav aria-label="Account">
          {actor ? (
            <>
              {actor.staffRole ? <Link href="/staff">Work queue</Link> : <Link href="/trips">My trips</Link>}
              {testMode && !actor.staffRole && <Link href="/inbox">Inbox</Link>}
              <Link href="/account">Account</Link>
              <form action={signOutAction}>
                <button className="acct-link">Sign out</button>
              </form>
            </>
          ) : (
            <Link href="/sign-in">Sign in</Link>
          )}
        </nav>
      </header>
      <main className={"acct-main" + (wide ? " wide" : "")} id="main">
        {notice && (
          <p className="acct-note" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="acct-alert" role="alert">
            {error}
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 300);
