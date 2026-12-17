import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Shell, one } from "@/components/account/Shell";
import { server, requireActor } from "@/lib/server/next";
import { getProfile } from "@/lib/server/profile";
import { profileAction, removeIdentityAction, signOutEverywhereAction, deleteAccountAction } from "@/app/actions";
import { themes } from "@/lib/travel";
import { countryByCode } from "@/lib/geo";
import "../account.css";

export const metadata: Metadata = { title: "Account — Poros", robots: { index: false } };

export default async function Page({ searchParams }: PageProps<"/account">) {
  const q = await searchParams;
  const s = server();
  if (!s) redirect("/sign-in");
  const actor = await requireActor("/account");
  const p = await getProfile(s.db, actor);
  return (
    <Shell actor={actor} testMode={s.cfg.testMode} notice={one(q.notice)} error={one(q.error)}>
      <h1>Your account</h1>
      <section className="acct-card" aria-labelledby="profile-title">
        <h2 id="profile-title">Profile and what Poros remembers</h2>
        <p className="acct-fine">Signed in as {p.email}. Saving for future trips is off unless you turn it on.</p>
        <form className="acct-form" action={profileAction}>
          <label>
            Name shown to people on your trips
            <input name="displayName" defaultValue={p.displayName} maxLength={60} autoComplete="name" />
          </label>
          {!actor.staffRole && (
            <>
              <label className="check">
                <input type="checkbox" name="reusePreferences" defaultChecked={p.reusePreferences} />
                <span>Remember my planning preferences (pace, interests, budget) for new trips</span>
              </label>
              <fieldset>
                <legend>Preferences</legend>
                <label>
                  Pace
                  <select name="pace" defaultValue={p.preferences.pace ?? "Balanced"}>
                    <option>Easy</option>
                    <option>Balanced</option>
                    <option>Full</option>
                  </select>
                </label>
                <label>
                  Budget per trip (USD)
                  <input name="budget" type="number" min={0} step={50} defaultValue={p.preferences.budget ?? ""} />
                </label>
              </fieldset>
              <fieldset>
                <legend>Interests</legend>
                {themes.map((t) => (
                  <label className="check" key={t}>
                    <input type="checkbox" name="themes" value={t} defaultChecked={p.preferences.themes?.includes(t)} />
                    {t}
                  </label>
                ))}
              </fieldset>
              <label className="check">
                <input type="checkbox" name="reuseIdentity" defaultChecked={p.reuseIdentity} />
                <span>
                  After I finish reviewing an application, save my verified name and passport (issuer, last 4 digits,
                  expiry) for future trips. Turning this off deletes anything saved.
                </span>
              </label>
            </>
          )}
          <div className="acct-row">
            <button className="btn dark">Save</button>
          </div>
        </form>
      </section>

      {!actor.staffRole && (
        <section className="acct-card private" aria-labelledby="saved-title">
          <h2 id="saved-title">Saved passport details</h2>
          {p.identities.length === 0 ? (
            <p className="muted">Nothing saved.</p>
          ) : (
            <ul className="acct-list">
              {p.identities.map((i) => (
                <li key={i.id} className="acct-row">
                  <span>
                    {i.name} · {countryByCode(i.issuer)?.name ?? i.issuer} passport ending {i.last4} · expires {i.expiry}
                    {i.superseded ? (
                      <span className="acct-tag warn"> Replaced by a newer passport</span>
                    ) : (
                      <span className="acct-fine"> · kept until {i.expires}</span>
                    )}
                  </span>
                  <form action={removeIdentityAction}>
                    <input type="hidden" name="id" value={i.id} />
                    <button className="acct-link">This is wrong — remove it</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="acct-card" aria-labelledby="devices-title">
        <h2 id="devices-title">Devices</h2>
        <p className="acct-fine">Signed in on a shared or lost device? End every session at once.</p>
        <form action={signOutEverywhereAction}>
          <button className="btn secondary">Sign out everywhere</button>
        </form>
      </section>

      {!actor.staffRole && (
        <section className="acct-card danger-zone" aria-labelledby="delete-title">
          <h2 id="delete-title">Delete my account</h2>
          <p className="acct-fine">
            Removes your profile, saved details, applications and their files, and signs you out everywhere. Trips you
            share stay with the other travelers, without you. Activity records keep no link to you.
          </p>
          <form className="acct-form" action={deleteAccountAction}>
            <label>
              Type DELETE to confirm
              <input name="confirm" autoComplete="off" required pattern="DELETE" />
            </label>
            <div className="acct-row">
              <button className="btn danger">Delete my account</button>
            </div>
          </form>
        </section>
      )}
    </Shell>
  );
}
