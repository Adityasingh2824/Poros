import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { config, ready } from "./config.ts";
import { pgDb, type Actor, type Db } from "./db.ts";
import { localStore, type ObjectStore } from "./storage.ts";
import { sessionActor } from "./auth.ts";

export const cookieName = "poros_session";
type Shared = { db: Db; store: ObjectStore };
const g = globalThis as unknown as { __poros?: Shared };

// One pool and store per server process. Null when accounts aren't set up,
// so the public planner keeps working without a database.
export function server(): (Shared & { cfg: ReturnType<typeof config> }) | null {
  const cfg = config();
  if (!ready(cfg)) return null;
  g.__poros ??= { db: pgDb(cfg.databaseUrl!), store: localStore(cfg.storageDir) };
  return { ...g.__poros, cfg };
}
// Checked against the database on every request.
export const currentActor = cache(async (): Promise<Actor | null> => {
  const s = server();
  if (!s) return null;
  const value = (await cookies()).get(cookieName)?.value;
  try {
    return await sessionActor(s.db, value);
  } catch {
    return null;
  }
});
export async function requireActor(path: string) {
  const actor = await currentActor();
  if (!actor) redirect("/sign-in?next=" + encodeURIComponent(path));
  if (actor.staffRole && actor.level < 2) redirect("/sign-in/code");
  return actor;
}
export async function setSessionCookie(token: string, expires: Date) {
  (await cookies()).set(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && !config().appUrl.startsWith("http://127.0.0.1"),
    sameSite: "lax",
    path: "/",
    expires,
  });
}
export async function clearSessionCookie() {
  (await cookies()).delete(cookieName);
}
export async function sessionToken() {
  return (await cookies()).get(cookieName)?.value;
}
