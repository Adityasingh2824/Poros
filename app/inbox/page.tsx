import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Bell, CalendarDays, CloudRain, FileCheck, Plane } from "lucide-react";
import { Shell, one } from "@/components/account/Shell";
import { server, requireActor } from "@/lib/server/next";
import { inbox, forecastStatus } from "@/lib/server/inbox";
import { localTime } from "@/lib/server/assistance";
import { Denied } from "@/lib/server/trips";
import { inboxAction } from "./actions";
import "../account.css";
import "./inbox.css";

export const metadata: Metadata = { title: "Private inbox — Poros", robots: { index: false } };
const icons = { weather: CloudRain, supplier: Plane, visa: FileCheck, itinerary: CalendarDays };
const sources = { weather: "Weather", supplier: "Supplier", visa: "Application", itinerary: "Day plan" };

export default async function Page({ searchParams }: PageProps<"/inbox">) {
  const q = await searchParams;
  const id = one(q.task);
  const s = server();
  if (!s?.cfg.testMode) notFound();
  const actor = await requireActor(id ? "/inbox?task=" + encodeURIComponent(id) : "/inbox");
  if (actor.staffRole) redirect("/staff");
  const { tasks, prefs } = await inbox(s, actor, id).catch((e) => {
    if (e instanceof Denied) notFound();
    throw e;
  });
  const forecast = one(q.forecast);
  const status = forecast ? await forecastStatus(s, actor, forecast) : null;
  const format = (v: Date | string) => localTime(new Date(v), prefs.zone);
  const zones = Array.from(new Set([prefs.zone, "UTC", ...Intl.supportedValuesOf("timeZone")]));
  return (
    <Shell actor={actor} testMode wide notice={one(q.notice)} error={one(q.error)}>
      <header>
        {id ? <Link href="/inbox">← All updates</Link> : <p className="eyebrow">Only you can see this</p>}
        <h1>Private inbox</h1>
        <a className="inbox-jump" href="#alerts">
          Alert preferences
        </a>
      </header>
      {status && (
        <p role="status" className="acct-note">
          {status === "pending" ? (
            <>
              The worker is checking the forecast. <a href={"/inbox?forecast=" + forecast}>Refresh status</a>
            </>
          ) : status === "applied" ? (
            "Forecast checked. See the update below."
          ) : status === "stale" ? (
            "The forecast or plan changed. No stops moved."
          ) : status === "rejected" ? (
            "The rain adjustment was undone."
          ) : (
            "No flexible outdoor stop needs to move."
          )}
        </p>
      )}
      <div className="inbox-layout">
        <section aria-label="Trip updates" className="acct-list">
          {!tasks.length && (
            <div className="acct-card private">
              <h2>No updates yet</h2>
              <p>New requests, deadlines and changes to your saved trips will appear here.</p>
              <p>
                <Link href="/trips">View my trips</Link>
              </p>
            </div>
          )}
          {tasks.map((t) => {
            const source = t.source as keyof typeof icons;
            const Icon = icons[source];
            return (
              <article key={t.id} className="acct-card inbox-task">
                <div className="acct-row acct-fine">
                  <Icon size={19} aria-hidden />
                  {sources[source]} · {t.trip}
                </div>
                <div>
                  <h2>{t.title}</h2>
                  <p>{t.detail}</p>
                </div>
                <div className="inbox-meta">
                  <p>
                    <strong>Responsible</strong> · {t.responsible}
                  </p>
                  <p>
                    <strong>
                      {t.stage === "moved"
                        ? "Original start"
                        : t.issue.startsWith("appointment:")
                          ? "Appointment"
                          : "Deadline"}
                    </strong>{" "}
                    · {t.due_at ? format(t.due_at) : "None set"}
                  </p>
                  {t.approved_at && <p>Approved · {format(t.approved_at)}</p>}
                  {t.resolved_at && (
                    <p>
                      {t.stage === "resolved" ? "Resolved" : "Recorded"} · {format(t.resolved_at)}
                    </p>
                  )}
                </div>
                <form action={inboxAction} className="acct-row">
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="version" value={t.version} />
                  <Link href={t.path} className="btn small dark">
                    {t.action}
                  </Link>
                  {t.stage === "moved" && t.change_id && (
                    <button className="btn small secondary" name="action" value="undo">
                      Undo changes
                    </button>
                  )}
                  {t.acknowledged_at ? (
                    <span className="acct-tag">Acknowledged</span>
                  ) : (
                    <button className="acct-link" name="action" value="acknowledge">
                      Acknowledge
                    </button>
                  )}
                </form>
                <details>
                  <summary>Change and delivery history</summary>
                  <ol>
                    {t.history.map((h, i) => (
                      <li key={i}>
                        {h.title} <span className="acct-fine">· {format(h.at)}</span>
                        {h.detail && <p>{h.detail}</p>}
                      </li>
                    ))}
                  </ol>
                </details>
              </article>
            );
          })}
        </section>
        <aside id="alerts" className="acct-card private">
          <h2 className="acct-row">
            <Bell size={21} aria-hidden />
            Alert preferences
          </h2>
          <p>
            Details stay in your inbox. Acknowledging an update gives no permission to share, file, book or pay.
          </p>
          <form action={inboxAction} className="acct-form">
            <label>
              My time zone
              <input name="zone" list="zones" required maxLength={60} defaultValue={prefs.zone} />
              <datalist id="zones">
                {zones.map((zone) => (
                  <option key={zone} value={zone} />
                ))}
              </datalist>
            </label>
            <label className="check">
              <input name="email" type="checkbox" defaultChecked={prefs.email} />
              Email me records and deadline reminders
            </label>
            <label className="check">
              <input name="whatsapp" type="checkbox" defaultChecked={prefs.whatsapp} />I agree to urgent WhatsApp
              alerts
            </label>
            <p className="acct-fine">
              Clear a box and save to opt out. Both channels are simulated. WhatsApp uses a test inbox from 08:00
              to 20:00 local time, or within two hours of a deadline.
            </p>
            <button className="btn small dark" name="action" value="preferences">
              Save preferences
            </button>
          </form>
        </aside>
      </div>
    </Shell>
  );
}
