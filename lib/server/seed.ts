import { asSystem, type Db } from "./db.ts";
import { seal } from "./crypto.ts";
import { testTrip, repeatTrip } from "../visa/fixtures.ts";
import type { Location } from "../geo.ts";

// Fictional people for local testing only. The authenticator keys are test
// values; real staff enroll their own.
export const people = {
  ines: { email: "ines@example.test", name: "Inês Carvalho" },
  kabir: { email: "kabir@example.test", name: "Kabir Mehra" },
  lea: { email: "lea@example.test", name: "Lea Ortiz" },
  sam: { email: "sam.coordinator@example.test", name: "Sam Rivera", staff: "coordinator", totp: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXA" },
  ada: { email: "ada.specialist@example.test", name: "Ada Fieldstone", staff: "specialist", totp: "KRSXG5CTMVRXEZLUKRSXG5CTMVRXEZLB" },
  ben: { email: "ben.specialist@example.test", name: "Ben Okoro", staff: "specialist", totp: "MFRGGZDFMZTWQ2LKMFRGGZDFMZTWQ2LC" },
} as const;
export type Person = keyof typeof people;

async function trip(
  q: Parameters<Parameters<Db["tx"]>[0]>[0],
  by: string,
  t: { from: Location; stops: Location[]; to: Location; start: string; end: string; budget: number; pace: string; themes: string[] },
) {
  const id = (
    await q.query<{ id: string }>(
      "insert into trips (created_by, title, start_date, end_date, budget_minor, pace, themes) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [by, t.from.name + " to " + t.to.name, t.start, t.end, t.budget * 100, t.pace, t.themes],
    )
  ).rows[0].id;
  const places = [t.from, ...t.stops, t.to];
  for (let i = 0; i < places.length; i++)
    await q.query(
      "insert into trip_legs (trip_id, position, kind, place_id, place_name, country_code, place_kind, detail) values ($1,$2,$3,$4,$5,$6,$7,$8)",
      [id, i, i === 0 ? "origin" : i === places.length - 1 ? "destination" : "stop", places[i].id, places[i].name, places[i].code, places[i].kind, places[i].detail ?? null],
    );
  return id;
}
export async function seed(db: Db, key: Buffer) {
  return asSystem(db, async (q) => {
    const ids = {} as Record<Person, string>;
    for (const [k, p] of Object.entries(people) as [Person, (typeof people)[Person]][]) {
      const staff = "staff" in p ? p.staff : null;
      const secret = "totp" in p ? seal(p.totp, key) : null;
      ids[k] = (
        await q.query<{ id: string }>(
          `insert into accounts (email, display_name, staff_role, totp_secret) values ($1,$2,$3,$4)
           on conflict (lower(email)) where deleted_at is null do update set display_name = excluded.display_name
           returning id`,
          [p.email, p.name, staff, secret],
        )
      ).rows[0].id;
      await q.query("insert into profiles (account_id) values ($1) on conflict do nothing", [ids[k]]);
      if (!staff) await q.query(
        "insert into alert_preferences(account_id,verified_email) values ($1,$2) on conflict(account_id) do update set verified_email=$2",
        [ids[k], p.email],
      );
    }
    const existing = (await q.query<{ n: string }>("select count(*)::text n from trips")).rows[0];
    if (+existing.n > 0) return { ids, trips: null };
    const t = testTrip;
    const group = await trip(q, ids.lea, {
      from: t.from!, stops: t.stops, to: t.to!, start: t.start, end: t.end, budget: t.budget, pace: t.pace, themes: t.themes,
    });
    for (const [who, organizer, fixture] of [
      ["lea", true, null],
      ["ines", false, "a"],
      ["kabir", false, "b"],
    ] as const)
      await q.query(
        "insert into memberships (trip_id, account_id, organizer, traveler, sample_fixture) values ($1,$2,$3,true,$4)",
        [group, ids[who], organizer, fixture],
      );
    const r = repeatTrip;
    const repeat = await trip(q, ids.kabir, {
      from: r.from!, stops: [], to: r.to!, start: r.start, end: r.end, budget: 1800, pace: r.pace, themes: r.themes,
    });
    await q.query(
      "insert into memberships (trip_id, account_id, organizer, traveler, sample_fixture) values ($1,$2,true,true,'b-repeat')",
      [repeat, ids.kabir],
    );
    return { ids, trips: { group, repeat } };
  });
}
