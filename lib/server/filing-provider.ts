import { createHmac, timingSafeEqual } from "node:crypto";
import type { FilingRoute } from "../filing.ts";
import type { Config } from "./config.ts";
import type { Db, Q } from "./db.ts";
import { Denied } from "./trips.ts";

export type Slot = { id: string; startsAt: string; zone: string; place: string; instructions: string };
export type Message = {
  event: string;
  provider: string;
  // A reviewer can acknowledge work. Only a filing authority can prove a filing.
  scope: "filing" | "review";
  kind:
    | "acknowledged"
    | "filed"
    | "not_filed"
    | "info_requested"
    | "received"
    | "decision"
    | "booked"
    | "slot_taken"
    | "slot_withdrawn";
  filing: string;
  operation: string;
  digest: string;
  at: string;
  source: string;
  reference?: string;
  authority?: string;
  outcome?: "granted" | "refused";
  topic?: "identity" | "invitation";
  detail?: string;
  due?: string;
  slot?: string;
};
export type Envelope = { payload: string; signature: string };
export type Submission = { filing: string; digest: string; package: unknown; rehearsal: string };
export type Booking = { filing: string; operation: string; digest: string; slot: Slot };
export type Reply = { filing: string; operation: string; digest: string; response: unknown };
// No answer arrived. This says nothing about whether the request was accepted.
export class ProviderTimeout extends Error {}

// One interface for a verified connection, an authorized partner and an
// official step the traveler completes. Every method is keyed by the request
// reference saved beforehand, so repeating a call cannot repeat its effect.
export interface FilingProvider {
  id: string;
  submit(r: Submission): Promise<Envelope[]>;
  // Returns everything known about a filing. For each pending reference the
  // provider never received, it closes the reference and says so.
  lookup(filing: string, pending: { operation: string; digest: string }[]): Promise<Envelope[]>;
  // Checks a reference the traveler brought back. Empty when unrecognized.
  confirm(filing: string, digest: string, reference: string): Promise<Envelope[]>;
  slots(filing: string): Promise<Slot[]>;
  book(r: Booking): Promise<Envelope[]>;
  respond(r: Reply): Promise<Envelope[]>;
}
// The only way to a provider. There is no live adapter to select, so missing
// configuration can never fall through to a real service.
export function requireFiling(cfg: Config) {
  if (!cfg.testMode || !cfg.secretKey || cfg.filing !== "local")
    throw new Denied("Filing is disabled. No live route has been verified.");
}
export const providerId = (route: string) => "test:" + route;
function sign(cfg: Config, payload: string) {
  requireFiling(cfg);
  return createHmac("sha256", cfg.secretKey!)
    .update("sandbox-filing\n" + payload)
    .digest();
}
export function seal(cfg: Config, m: Message): Envelope {
  const payload = JSON.stringify(m);
  return { payload, signature: sign(cfg, payload).toString("hex") };
}
export function open(cfg: Config, e: Envelope): Message {
  if (
    !/^[a-f0-9]{64}$/.test(e.signature) ||
    !timingSafeEqual(sign(cfg, e.payload), Buffer.from(e.signature, "hex"))
  )
    throw new Denied("Unverified provider message.");
  return JSON.parse(e.payload) as Message;
}

export type Simulated =
  | "partner_files"
  | "partner_returns"
  | "repeat_receipt"
  | "reviewer_ack"
  | "request"
  | "granted"
  | "refused"
  | "desk_visit"
  | "booking_taken"
  | "booking_timeout"
  | "no_slots"
  | "slots_back"
  | "slot_withdrawn";
type Op = {
  digest: string | null;
  accepted: boolean;
  next_booking: string | null;
  slots_off: boolean;
  desk_reference: string | null;
};

// Deterministic local stand-in with its own books. It commits before it
// answers, so a lost response leaves a real record to look up.
export function testProvider(
  db: Db,
  cfg: Config,
  route: FilingRoute,
): FilingProvider & {
  simulate(filing: string, digest: string, event: Simulated, target?: string): Promise<void>;
} {
  requireFiling(cfg);
  const id = providerId(route.id);
  const op = async (q: Q, operation: string) =>
    (await q.query<Op>("select * from sandbox_filing_ops where operation_id=$1 for update", [operation])).rows[0];
  async function issue(q: Q, m: Omit<Message, "event" | "provider" | "scope" | "at">, n = "", review = false) {
    const e = seal(cfg, {
      ...m,
      event: [m.operation, m.kind, n].filter(Boolean).join(":"),
      provider: id,
      scope: review ? "review" : "filing",
      at: new Date().toISOString(),
    });
    await q.query(
      `insert into sandbox_filing_messages(filing_id,event_id,payload,signature) values ($1,$2,$3,$4)
       on conflict(event_id) do nothing`,
      [m.filing, JSON.parse(e.payload).event, e.payload, e.signature],
    );
  }
  const messages = async (q: Q, filing: string) =>
    (
      await q.query<Envelope>(
        "select payload,signature from sandbox_filing_messages where filing_id=$1 order by id",
        [filing],
      )
    ).rows;
  // Returns false for a repeat or a reference closed by an earlier lookup.
  async function accept(q: Q, filing: string, operation: string, digest: string) {
    const fresh = await q.query(
      `insert into sandbox_filing_ops(operation_id,filing_id,digest,accepted) values ($1,$2,$3,true)
       on conflict(operation_id) do nothing returning operation_id`,
      [operation, filing, digest],
    );
    if (fresh.rows.length) return true;
    const prior = await op(q, operation);
    if (prior.accepted && prior.digest !== digest) throw new Denied("This request reference was already used.");
    return false;
  }
  const source = (kind: string) => "Signed test " + kind + " / " + route.recipient;
  const filed = (filing: string, digest: string) => ({
    kind: "filed" as const,
    filing,
    operation: filing,
    digest,
    reference: "SIM-" + filing.slice(0, 8).toUpperCase(),
    authority: route.authority,
    source: source("filing receipt"),
  });
  return {
    id,
    async submit(r) {
      if (r.rehearsal === "never_arrived") throw new ProviderTimeout();
      const result = await db.tx(async (q) => {
        if (await accept(q, r.filing, r.filing, r.digest)) {
          if (route.mode === "direct") await issue(q, filed(r.filing, r.digest));
          else
            await issue(q, {
              kind: "acknowledged",
              filing: r.filing,
              operation: r.filing,
              digest: r.digest,
              source: source("handoff acknowledgment"),
            });
        }
        return messages(q, r.filing);
      });
      if (r.rehearsal === "response_lost") throw new ProviderTimeout();
      return result;
    },
    lookup: (filing, pending) =>
      db.tx(async (q) => {
        for (const p of pending) {
          const closed = await q.query(
            `insert into sandbox_filing_ops(operation_id,filing_id,digest,accepted) values ($1,$2,$3,false)
             on conflict(operation_id) do nothing returning operation_id`,
            [p.operation, filing, p.digest],
          );
          if (closed.rows.length)
            await issue(q, { kind: "not_filed", filing, ...p, source: source("no-record confirmation") });
        }
        return messages(q, filing);
      }),
    confirm: (filing, digest, reference) =>
      db.tx(async (q) => {
        const visit = await op(q, filing);
        if (!visit?.desk_reference || visit.desk_reference !== reference || visit.digest !== digest) return [];
        await issue(q, { ...filed(filing, digest), reference });
        return messages(q, filing);
      }),
    async slots(filing) {
      const at = route.appointment;
      if (!at) return [];
      const f = (
        await db.query<{ filed_at: Date | null; off: boolean; taken: string[]; departs: string }>(
          `select f.filed_at, coalesce(o.slots_off,false) as off, f.package->'journey'->>'start' as departs,
           array(select slot_id from sandbox_slots_taken where filing_id=f.id) as taken
           from filings f left join sandbox_filing_ops o on o.operation_id=f.id where f.id=$1`,
          [filing],
        )
      ).rows[0];
      if (!f?.filed_at || f.off) return [];
      const base = new Date(f.filed_at).toISOString().slice(0, 10);
      return [5, 6, 8, 9]
        .map((days, i) => ({
          id: "slot-" + days,
          startsAt: new Date(Date.parse(base + "T14:30:00Z") + days * 86400000 + i * 1800000).toISOString(),
          ...at,
        }))
        .filter((s) => !f.taken.includes(s.id) && Date.parse(s.startsAt) > Date.now() && s.startsAt < f.departs);
    },
    async book(r) {
      let lost = false;
      const result = await db.tx(async (q) => {
        const state = await op(q, r.filing);
        if (await accept(q, r.filing, r.operation, r.digest)) {
          const taken = await q.query(
            "insert into sandbox_slots_taken values ($1,$2) on conflict do nothing returning slot_id",
            [r.filing, r.slot.id],
          );
          lost = state?.next_booking === "response_lost";
          const ok = taken.rows.length && state?.next_booking !== "taken";
          await q.query("update sandbox_filing_ops set next_booking=null where operation_id=$1", [r.filing]);
          await issue(q, {
            kind: ok ? "booked" : "slot_taken",
            filing: r.filing,
            operation: r.operation,
            digest: r.digest,
            slot: r.slot.id,
            reference: ok ? "APT-" + r.operation.slice(0, 8).toUpperCase() : undefined,
            source: source("booking desk"),
          });
        }
        return messages(q, r.filing);
      });
      if (lost) throw new ProviderTimeout();
      return result;
    },
    respond: (r) =>
      db.tx(async (q) => {
        if (await accept(q, r.filing, r.operation, r.digest))
          await issue(q, {
            kind: "received",
            filing: r.filing,
            operation: r.operation,
            digest: r.digest,
            reference: "RSP-" + r.operation.slice(0, 8).toUpperCase(),
            source: source("evidence receipt"),
          });
        return messages(q, r.filing);
      }),
    simulate: (filing, digest, event, target) =>
      db.tx(async (q) => {
        const base = { filing, operation: filing, digest };
        const n = String(
          (
            await q.query<{ n: number }>(
              "select count(*)::int as n from sandbox_filing_messages where filing_id=$1",
              [filing],
            )
          ).rows[0].n,
        );
        if (event === "reviewer_ack")
          return issue(q, { ...base, kind: "filed", reference: "REVIEW-OK", source: "Reviewer message" }, n, true);
        if (event === "desk_visit") {
          await q.query(
            `insert into sandbox_filing_ops(operation_id,filing_id,digest,accepted,desk_reference)
             values ($1,$1,$2,true,$3) on conflict(operation_id) do nothing`,
            [filing, digest, "SLIP-" + filing.slice(0, 6).toUpperCase()],
          );
          return;
        }
        const record = await op(q, filing);
        const desk = record?.desk_reference;
        if (!record?.accepted) throw new Denied("The test provider has no record of this filing.");
        switch (event) {
          case "partner_files":
            if (route.mode !== "partner") throw new Denied("This route has no filing partner.");
            return issue(q, filed(filing, digest));
          case "partner_returns":
            return issue(q, { ...base, kind: "not_filed", source: source("unfiled return notice") });
          case "repeat_receipt":
            return issue(q, { ...filed(filing, digest), ...(desk && { reference: desk }) }, n);
          case "request":
            return issue(
              q,
              {
                ...base,
                kind: "info_requested",
                reference: "REQ-" + filing.slice(0, 6).toUpperCase() + "-" + n,
                authority: route.authority,
                source: "Signed test notice / " + route.authority,
                topic: "identity",
                detail: "Send a clear copy of the passport details page.",
                due: new Date(Date.now() + 7 * 86400000).toISOString(),
              },
              n,
            );
          case "granted":
          case "refused":
            return issue(q, {
              ...base,
              kind: "decision",
              outcome: event,
              reference: "DEC-" + filing.slice(0, 8).toUpperCase(),
              authority: route.authority,
              source: "Signed test decision / " + route.authority,
            });
          case "booking_taken":
          case "booking_timeout":
            await q.query("update sandbox_filing_ops set next_booking=$2 where operation_id=$1", [
              filing,
              event === "booking_taken" ? "taken" : "response_lost",
            ]);
            return;
          case "no_slots":
          case "slots_back":
            await q.query("update sandbox_filing_ops set slots_off=$2 where operation_id=$1", [
              filing,
              event === "no_slots",
            ]);
            return;
          case "slot_withdrawn": {
            const booking = target && (await op(q, target));
            if (!booking) throw new Denied("No confirmed appointment.");
            return issue(q, {
              filing,
              operation: target,
              digest: booking.digest!,
              kind: "slot_withdrawn",
              source: source("booking desk"),
            });
          }
        }
      }),
  };
}
