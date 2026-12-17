import { asActor, type Actor, type Db } from "./db.ts";
import { enqueue } from "./queue.ts";
import { signOutEverywhere } from "./auth.ts";
import { themes } from "../travel.ts";

export type Preferences = { pace?: "Easy" | "Balanced" | "Full"; themes?: string[]; budget?: number };
export type ProfileView = {
  email: string;
  displayName: string;
  reusePreferences: boolean;
  reuseIdentity: boolean;
  preferences: Preferences;
  identities: { id: string; name: string; issuer: string; last4: string; expiry: string; expires: string; superseded: boolean }[];
  deletionRequested: boolean;
};
export async function getProfile(db: Db, actor: Actor): Promise<ProfileView> {
  return asActor(db, actor, async (q) => {
    const p = (
      await q.query<{ reuse_preferences: boolean; reuse_identity: boolean; preferences: Preferences }>(
        "select reuse_preferences, reuse_identity, preferences from profiles where account_id = $1",
        [actor.accountId],
      )
    ).rows[0] ?? { reuse_preferences: false, reuse_identity: false, preferences: {} };
    const ids = (
      await q.query<Record<string, string | null>>(
        `select id, surname, given_names, passport_issuer, passport_last4, passport_expiry::text, expires_at::text, superseded_at::text
         from verified_identities where account_id = $1 and withdrawn_at is null order by verified_at desc`,
        [actor.accountId],
      )
    ).rows;
    return {
      email: actor.email,
      displayName: actor.displayName,
      reusePreferences: p.reuse_preferences,
      reuseIdentity: p.reuse_identity,
      preferences: p.reuse_preferences ? p.preferences : {},
      identities: ids.map((i) => ({
        id: i.id!,
        name: i.given_names + " " + i.surname,
        issuer: i.passport_issuer!,
        last4: i.passport_last4!,
        expiry: i.passport_expiry!,
        expires: i.expires_at!.slice(0, 10),
        superseded: !!i.superseded_at,
      })),
      deletionRequested: false,
    };
  });
}
export async function updateProfile(
  db: Db,
  actor: Actor,
  input: { displayName: string; reusePreferences: boolean; reuseIdentity: boolean; preferences: Preferences },
) {
  const name = input.displayName.trim().replace(/\s+/g, " ").slice(0, 60);
  const prefs: Preferences = input.reusePreferences
    ? {
        pace: (["Easy", "Balanced", "Full"] as const).find((p) => p === input.preferences.pace),
        themes: (input.preferences.themes ?? []).filter((t) => (themes as readonly string[]).includes(t)),
        budget:
          Number.isFinite(input.preferences.budget) && input.preferences.budget! > 0
            ? Math.min(Math.round(input.preferences.budget!), 1_000_000)
            : undefined,
      }
    : {};
  return asActor(db, actor, async (q) => {
    await q.query("update accounts set display_name = $2 where id = $1", [actor.accountId, name]);
    await q.query(
      `insert into profiles (account_id, reuse_preferences, reuse_identity, preferences, updated_at) values ($1,$2,$3,$4, now())
       on conflict (account_id) do update set reuse_preferences = $2, reuse_identity = $3, preferences = $4, updated_at = now()`,
      [actor.accountId, input.reusePreferences, input.reuseIdentity, JSON.stringify(prefs)],
    );
    // Withdrawing reuse removes saved identity details at once.
    if (!input.reuseIdentity)
      await q.query("delete from verified_identities where account_id = $1", [actor.accountId]);
    await q.query(
      "insert into events (actor_id, actor_role, action, refs) values ($1, 'traveler', 'Updated profile and reuse choices', $2)",
      [actor.accountId, JSON.stringify({ reusePreferences: input.reusePreferences, reuseIdentity: input.reuseIdentity })],
    );
  });
}
// Marking saved details as wrong removes them. The next application verifies again.
export async function removeIdentity(db: Db, actor: Actor, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  return asActor(db, actor, async (q) => {
    await q.query("delete from verified_identities where id = $1 and account_id = $2", [id, actor.accountId]);
    await q.query(
      "insert into events (actor_id, actor_role, action, refs) values ($1, 'traveler', 'Removed saved identity details', '{}')",
      [actor.accountId],
    );
  });
}
// Signs out everywhere, then the worker removes private data.
export async function requestDeletion(db: Db, actor: Actor) {
  await db.tx(async (q) => {
    await q.query("insert into deletion_requests (account_id) values ($1) on conflict do nothing", [actor.accountId]);
    await enqueue(q, "account.delete", { account: actor.accountId }, "delete:" + actor.accountId);
  });
  await signOutEverywhere(db, actor.accountId);
}
