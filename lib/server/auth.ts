import type { Actor, Db } from "./db.ts";
import { asSystem } from "./db.ts";
import { checkTotp, open, sha256, token } from "./crypto.ts";

export const linkMinutes = 15;
export const travelerSessionDays = 30;
export const staffSessionHours = 12;
const emailPattern = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
export const normalEmail = (e: string) => e.trim().toLowerCase();
// Only relative paths inside the site can be a destination after sign-in.
export const safeNext = (p?: string | null) =>
  p && /^\/(?!\/)[\w\-/?=&%.]*$/.test(p) && !p.startsWith("/sign-in") ? p : "/trips";

export type Delivery = { testMode: boolean; appUrl: string; perWindow?: number };
// Always answers the same way, whether or not an account exists.
export async function requestSignIn(db: Db, email: string, next: string | null, d: Delivery) {
  const e = normalEmail(email);
  if (!emailPattern.test(e)) return { ok: false as const, reason: "Enter a valid email address." };
  return asSystem(db, async (q) => {
    const recent = await q.query<{ n: string }>(
      "select count(*)::text n from login_links where email = $1 and created_at > now() - interval '15 minutes'",
      [e],
    );
    if (+recent.rows[0].n >= (d.perWindow ?? 5)) return { ok: true as const, delivered: d.testMode };
    const t = token();
    await q.query(
      "insert into login_links (email, token_hash, next_path, expires_at) values ($1, $2, $3, now() + make_interval(mins => $4))",
      [e, sha256(t), safeNext(next), linkMinutes],
    );
    // Test mode delivers to the local outbox. Without a configured email
    // provider nothing is sent and the link cannot be used.
    if (d.testMode)
      await q.query("insert into outbox (to_email, subject, body) values ($1, $2, $3)", [
        e,
        "Your Poros sign-in link",
        "Sign in within " + linkMinutes + " minutes: " + d.appUrl + "/sign-in/verify?token=" + t,
      ]);
    return { ok: true as const, delivered: d.testMode };
  });
}

export type NewSession = { token: string; expires: Date; needsCode: boolean; next: string };
// Consumes the link once and opens a level-1 session. Staff must add a code.
export async function verifySignIn(db: Db, linkToken: string, userAgent = ""): Promise<NewSession | null> {
  if (!/^[\w-]{30,80}$/.test(linkToken)) return null;
  return asSystem(db, async (q) => {
    const link = await q.query<{ email: string; next_path: string | null }>(
      `update login_links set used_at = now()
       where token_hash = $1 and used_at is null and expires_at > now() returning email, next_path`,
      [sha256(linkToken)],
    );
    if (!link.rows[0]) return null;
    const { email, next_path } = link.rows[0];
    let acct = (
      await q.query<{ id: string; staff_role: string | null }>(
        "select id, staff_role from accounts where lower(email) = $1 and deleted_at is null",
        [email],
      )
    ).rows[0];
    if (!acct) {
      acct = (
        await q.query<{ id: string; staff_role: string | null }>(
          "insert into accounts (email) values ($1) returning id, staff_role",
          [email],
        )
      ).rows[0];
      await q.query("insert into profiles (account_id) values ($1) on conflict do nothing", [acct.id]);
    }
    const staff = !!acct.staff_role;
    if (!staff)
      await q.query(
        "insert into alert_preferences(account_id,verified_email) values ($1,$2) on conflict(account_id) do update set verified_email=$2",
        [acct.id, email],
      );
    const t = token();
    const r = await q.query<{ expires_at: Date }>(
      `insert into sessions (account_id, token_hash, level, expires_at)
       values ($1, $2, 1, now() + $3::interval) returning expires_at`,
      [acct.id, sha256(t), staff ? staffSessionHours + " hours" : travelerSessionDays + " days"],
    );
    void userAgent;
    await q.query(
      "insert into events (actor_id, actor_role, action, refs) values ($1, $2, 'Signed in with an email link', '{}')",
      [acct.id, staff ? acct.staff_role : "traveler"],
    );
    return {
      token: t,
      expires: new Date(r.rows[0].expires_at),
      needsCode: staff,
      next: staff ? "/staff" : safeNext(next_path),
    };
  });
}

// Staff step-up. Each code works once.
export async function verifyCode(db: Db, sessionToken: string, code: string, key: Buffer, ms = Date.now()) {
  return asSystem(db, async (q) => {
    const row = (
      await q.query<{ sid: string; aid: string; totp_secret: string | null; totp_last_step: string | null }>(
        `select s.id sid, a.id aid, a.totp_secret, a.totp_last_step::text from sessions s join accounts a on a.id = s.account_id
         where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and a.deleted_at is null
         and a.staff_role is not null for update of a`,
        [sha256(sessionToken)],
      )
    ).rows[0];
    if (!row?.totp_secret) return false;
    const s = checkTotp(open(row.totp_secret, key), code.trim(), ms);
    if (s === null || (row.totp_last_step !== null && s <= +row.totp_last_step)) return false;
    await q.query("update accounts set totp_last_step = $2 where id = $1", [row.aid, s]);
    await q.query("update sessions set level = 2 where id = $1", [row.sid]);
    await q.query(
      "insert into events (actor_id, actor_role, action, refs) values ($1, 'staff', 'Confirmed an authenticator code', '{}')",
      [row.aid],
    );
    return true;
  });
}

// Every request checks the session in the database, not only the cookie.
export async function sessionActor(db: Db, sessionToken: string | undefined): Promise<Actor | null> {
  if (!sessionToken || !/^[\w-]{30,80}$/.test(sessionToken)) return null;
  const r = await db.query<{
    id: string;
    email: string;
    display_name: string;
    level: number;
    staff_role: Actor["staffRole"];
  }>(
    `update sessions s set last_seen_at = now()
     from accounts a
     where s.token_hash = $1 and a.id = s.account_id and s.revoked_at is null
       and s.expires_at > now() and a.deleted_at is null
     returning a.id, a.email, a.display_name, s.level, a.staff_role`,
    [sha256(sessionToken)],
  );
  const a = r.rows[0];
  if (!a) return null;
  return {
    accountId: a.id,
    email: a.email,
    displayName: a.display_name,
    level: a.level === 2 ? 2 : 1,
    staffRole: a.staff_role,
  };
}
export async function signOut(db: Db, sessionToken: string | undefined) {
  if (!sessionToken) return;
  await db.query("update sessions set revoked_at = now() where token_hash = $1 and revoked_at is null", [
    sha256(sessionToken),
  ]);
}
export async function signOutEverywhere(db: Db, accountId: string) {
  await db.query("update sessions set revoked_at = now() where account_id = $1 and revoked_at is null", [accountId]);
}
