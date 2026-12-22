import { createHash, randomUUID } from "node:crypto";
import { filingRoute, filingStates, type FilingRoute, type FilingState } from "../filing.ts";
import type { Kind } from "../visa/maps.ts";
import { asSystem, type Actor, type Q } from "./db.ts";
import { fingerprint } from "./offers.ts";
import { logEvent } from "./log.ts";
import { enqueue } from "./queue.ts";
import { allowDispatch, allowFiling } from "./release.ts";
import { Denied, lockTripChanges } from "./trips.ts";
import {
  audit,
  loadContext,
  lockCase,
  stale,
  unavailable,
  validId,
  withCase,
  type Application,
  type Context,
  type Desk,
} from "./review-context.ts";
import {
  open,
  providerId,
  requireFiling,
  testProvider,
  type Envelope,
  type FilingProvider,
  type Message,
  type Slot,
} from "./filing-provider.ts";

export type Terms = {
  case: string;
  revision: number;
  route: FilingRoute;
  documents: { id: string; kind: Kind; version: number; sha256: string }[];
  package: string;
};
export type Package = {
  form: string;
  edition: string;
  language: string;
  journey: Context["journey"];
  fields: Context["draft"]["rows"];
  documents: Terms["documents"];
};
export type Decision = {
  outcome: "granted" | "refused";
  at: string;
  source: string;
  authority: string;
  reference: string;
};
export type Filing = {
  id: string;
  case_id: string;
  pass_id: string;
  route_id: string;
  mode: FilingRoute["mode"];
  recipient: string;
  revision: number;
  terms: Terms;
  package: Package;
  package_hash: string;
  token: string;
  approved_by: string;
  approved_at: Date;
  state: FilingState;
  reason: string | null;
  sent_at: Date | null;
  reference: string | null;
  filed_at: Date | null;
  decision: Decision | null;
  rehearsal: string;
};
export type FollowUp = {
  id: string;
  filing_id: string;
  origin: "authority" | "traveler";
  topic: Kind;
  detail: string;
  due_at: Date | null;
  state: "open" | "unconfirmed" | "confirmed";
  evidence_id: string | null;
  response: { digest: string; evidence: string; kind: Kind; version: number; sha256: string } | null;
};
export type Appointment = {
  id: string;
  filing_id: string;
  slot: Slot;
  digest: string;
  state: "unconfirmed" | "confirmed" | "lost" | "not_sent" | "withdrawn" | "replaced";
  replaces: string | null;
  reference: string | null;
};
export const rehearsals = ["normal", "response_lost", "never_arrived"] as const;
const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
export const ended = (s: FilingState) => s === "not_sent" || s === "cancelled";

export function provider(s: Desk, route: FilingRoute): FilingProvider {
  requireFiling(s.cfg);
  return s.provider ?? testProvider(s.db, s.cfg, route);
}
export async function one<T>(q: Q, sql: string, ...args: unknown[]): Promise<T | undefined> {
  return (await q.query<T>(sql, args)).rows[0];
}
export const activeFiling = (q: Q, id: string) =>
  one<Filing>(
    q,
    "select * from filings where case_id=$1 and state not in ('not_sent','cancelled') for update",
    id,
  );
async function setState(q: Q, c: Application, f: Filing, state: FilingState, reason: string | null = null) {
  f.state = state;
  await q.query("update filings set state=$2,reason=$3 where id=$1", [f.id, state, reason]);
  await q.query("update cases set next_action=$2,updated_at=now() where id=$1", [c.id, filingStates[state]]);
}

// Worker and provider steps. Same trip lock as edits, checkout and reviews.
async function withFiling<T>(s: Desk, id: string, fn: (q: Q, c: Application, f: Filing) => Promise<T>) {
  if (!validId(id)) throw unavailable();
  return asSystem(s.db, async (q) => {
    const ref = await one<{ case_id: string; trip_id: string }>(
      q,
      "select f.case_id,c.trip_id from filings f join cases c on c.id=f.case_id where f.id=$1",
      id,
    );
    if (!ref) return null;
    await lockTripChanges(q, ref.trip_id);
    const c = await lockCase(q, ref.case_id);
    const f = c && (await one<Filing>(q, "select * from filings where id=$1 for update", id));
    return f ? fn(q, c, f) : null;
  });
}

// Everything the traveler approves, rebuilt from current records every time.
export function finalTerms(s: Desk, c: Application, r: Context) {
  const route = filingRoute(r.coverage, r.channel);
  if (!route || (route.mode !== "personal" && !r.packageAllowed))
    return {
      blocked: "Poros has no verified filing route for this application. Your draft stays saved and private.",
      unavailable: true,
    };
  if (!r.ready || !c.state.reviewed || !c.state.answers.declaration)
    return { blocked: "Finish every check and confirm your draft before filing.", unavailable: false };
  const documents = r.current.map(({ id, kind, version, sha256 }) => ({ id, kind, version, sha256 }));
  const pkg: Package = {
    form: r.map.source,
    edition: r.map.edition,
    language: r.map.language,
    journey: r.journey,
    fields: r.draft.rows,
    documents,
  };
  const terms: Terms = { case: c.id, revision: c.version, route, documents, package: digest(pkg) };
  return { terms, pkg, token: fingerprint(s.cfg, terms) };
}
export const contextOrNull = (q: Q, s: Desk, c: Application) =>
  loadContext(q, s, c).catch((e) => {
    if (e instanceof Denied) return null;
    throw e;
  });

// The traveler approves one exact version. A specialist or coordinator is
// refused before any record is read.
export async function approveFiling(
  s: Desk,
  actor: Actor,
  id: string,
  token: string,
  confirmed: boolean,
  rehearsal = "normal",
) {
  if (actor.staffRole) throw new Denied("Only the traveler can approve filing.");
  requireFiling(s.cfg);
  const queued = await withCase(s, actor, id, async (q, c) => {
    const existing = await activeFiling(q, id);
    if (existing) {
      if (existing.token === token) return existing.state === "queued" ? existing.id : null;
      throw new Denied("An attempt is already open. Check its status first.");
    }
    const r = await loadContext(q, s, c);
    const final = finalTerms(s, c, r);
    if (!final.terms) throw new Denied(final.blocked);
    if (final.token !== token) throw stale();
    if (!confirmed) throw new Denied("Confirm that you checked this version.");
    if (!rehearsals.some((v) => v === rehearsal)) throw unavailable();
    const { route } = final.terms;
    await allowDispatch(q, "filing", route.id, r.coverage.evidence?.id);
    const waits = route.mode === "personal" || route.steps.length > 0;
    const f = (await one<Filing>(
      q,
      `insert into filings(case_id,pass_id,route_id,mode,recipient,revision,terms,package,package_hash,token,
        approved_by,state,rehearsal) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
      id,
      r.pass,
      route.id,
      route.mode,
      route.recipient,
      c.version,
      JSON.stringify(final.terms),
      JSON.stringify(final.pkg),
      final.terms.package,
      token,
      actor.accountId,
      waits ? "awaiting_personal" : "queued",
      rehearsal,
    ))!;
    for (const step of route.steps)
      await q.query("insert into filing_steps(filing_id,step,label) values ($1,$2,$3)", [
        f.id,
        step.id,
        step.label,
      ]);
    await setState(q, c, f, f.state);
    await audit(q, c, actor, "Approved this exact version for filing", { filing: f.id, revision: f.revision });
    if (waits) return null;
    await enqueue(q, "filing.submit", { filing: f.id }, "filing:" + f.id, 30);
    return f.id;
  });
  if (queued) await deliverFiling(s, queued);
}

// Signatures, identity checks and declarations belong to the traveler.
export async function completeStep(s: Desk, actor: Actor, id: string, filing: string, step: string) {
  if (actor.staffRole) throw new Denied("Only the traveler can complete this step.");
  requireFiling(s.cfg);
  const ready = await withCase(s, actor, id, async (q, c) => {
    const f = await activeFiling(q, id);
    if (!f || f.id !== filing || f.state !== "awaiting_personal" || f.mode === "personal") throw stale();
    await allowFiling(q, f);
    const done = await q.query(
      `update filing_steps set completed_by=$3,completed_at=now() where filing_id=$1 and step=$2
       and completed_at is null returning step`,
      [filing, step, actor.accountId],
    );
    if (!done.rows.length) throw stale();
    await audit(q, c, actor, "Completed a personal step", { filing, step });
    if (await one(q, "select 1 from filing_steps where filing_id=$1 and completed_at is null", filing))
      return false;
    await setState(q, c, f, "queued");
    await enqueue(q, "filing.submit", { filing }, "filing:" + filing, 30);
    return true;
  });
  if (ready) await deliverFiling(s, filing);
}
export async function cancelFiling(s: Desk, actor: Actor, id: string, filing: string) {
  if (actor.staffRole) throw unavailable();
  return withCase(s, actor, id, async (q, c) => {
    const f = await activeFiling(q, id);
    if (!f || f.id !== filing || !["awaiting_personal", "queued"].includes(f.state))
      throw new Denied("This attempt was already sent. Check its status first.");
    await setState(q, c, f, "cancelled", "You cancelled this approval before anything was submitted.");
    await audit(q, c, actor, "Cancelled a filing approval", { filing });
  });
}

// Checked again at the moment of sending: active route and pass, authority,
// exact version, consent, personal steps and required reviews.
async function refusal(q: Q, s: Desk, c: Application, f: Filing) {
  const r = await contextOrNull(q, s, c);
  if (!r) return "Your pass, trip or filing route changed before sending.";
  const final = finalTerms(s, c, r);
  if (!final.terms) return final.blocked;
  if (c.version !== f.revision || final.terms.package !== f.package_hash || final.token !== f.token)
    return "The application or filing terms changed after you approved them.";
  if (f.approved_by !== c.account_id) return "The traveler has not approved this version.";
  const steps = (
    await q.query<{ completed_by: string | null }>("select completed_by from filing_steps where filing_id=$1", [
      f.id,
    ])
  ).rows;
  if (steps.length !== f.terms.route.steps.length || steps.some((p) => p.completed_by !== c.account_id))
    return "A personal step is incomplete.";
  return null;
}
// Any failure while waiting leaves the saved attempt unconfirmed. It is never
// reported as sent or failed, and never sent again.
export async function answer(call: () => Promise<Envelope[]>): Promise<Envelope[]> {
  try {
    return await call();
  } catch {
    logEvent("filing.no_answer");
    return [];
  }
}
export async function deliverFiling(s: Desk, id: string) {
  requireFiling(s.cfg);
  const f = await withFiling(s, id, async (q, c, f) => {
    if (f.state !== "queued") return null;
    await allowFiling(q, f);
    const reason = await refusal(q, s, c, f);
    if (reason) {
      await setState(q, c, f, "cancelled", reason);
      await audit(q, c, null, "Stopped before sending", { filing: id });
      return null;
    }
    await q.query("update filings set sent_at=now() where id=$1", [id]);
    await q.query("update trip_passes set attempt='unknown' where id=$1", [f.pass_id]);
    await setState(q, c, f, "unconfirmed");
    await audit(q, c, null, "Saved the request before sending", { filing: id, revision: f.revision });
    await enqueue(q, "filing.check", { filing: id }, "check:" + id, 120);
    return f;
  });
  if (!f) return "nothing to send";
  const found = await answer(() =>
    provider(s, f.terms.route).submit({
      filing: id,
      digest: f.package_hash,
      package: f.package,
      rehearsal: f.rehearsal,
    }),
  );
  await receive(s, id, found);
  return "sent once";
}

// Applies provider messages. Returns how many were new and verified.
export async function receive(s: Desk, id: string, envelopes: Envelope[]) {
  let added = 0;
  for (const e of envelopes) {
    try {
      if (await withFiling(s, id, (q, c, f) => ingest(q, s, c, f, e))) added++;
    } catch (error) {
      if (!(error instanceof Denied)) throw error;
      // One bad message must not hide a valid one behind it.
      logEvent("filing.message_rejected", { reason: error.message });
    }
  }
  return added;
}
async function ingest(q: Q, s: Desk, c: Application, f: Filing, e: Envelope) {
  const m = open(s.cfg, e);
  if (m.filing !== f.id || m.provider !== providerId(f.route_id))
    throw new Denied("This message is for another filing.");
  if (await one(q, "select 1 from filing_messages where provider=$1 and event_id=$2", m.provider, m.event))
    return null;
  const effect = m.scope === "filing" ? await apply(q, c, f, m) : "not_proof";
  // Out of order. Leave it with the provider and read it again later.
  if (effect === "early") return null;
  await q.query(
    `insert into filing_messages(filing_id,provider,event_id,kind,effect,payload,occurred_at)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [f.id, m.provider, m.event, m.kind, effect, e.payload, m.at],
  );
  await audit(q, c, null, label(m, effect), { filing: f.id, event: m.event }, m.at);
  return effect;
}
export function label(m: Message, effect: string) {
  if (effect === "not_proof") return "Reviewer acknowledgment received · not a filing receipt";
  if (effect === "duplicate") return "Repeated provider message · no change";
  if (effect === "conflict") return "Conflicting provider message · with your coordinator";
  return {
    acknowledged: "Partner has the application · not filed yet",
    filed: "Filing receipt verified",
    not_filed:
      m.operation === m.filing
        ? "Provider confirmed no submission"
        : "Provider confirmed the request never arrived",
    info_requested: "Authority requested more information",
    received: "Follow-up receipt verified",
    decision: "Official decision received",
    booked: "Appointment confirmed",
    slot_taken: "Appointment slot was taken",
    slot_withdrawn: "Appointment withdrawn by the booking desk",
  }[m.kind];
}
async function apply(q: Q, c: Application, f: Filing, m: Message) {
  if (m.operation !== f.id) return applyRequest(q, c, f, m);
  if (m.digest !== f.package_hash) throw new Denied("This message does not match the approved version.");
  const official = !!m.reference && !!m.source && m.authority === f.terms.route.authority;
  switch (m.kind) {
    case "acknowledged":
      if (f.state !== "unconfirmed" || f.mode !== "partner") return "noted";
      await setState(q, c, f, "with_partner");
      return "applied";
    case "filed":
      if (!official) throw new Denied("A filing receipt needs an official reference.");
      if (f.filed_at) return m.reference === f.reference ? "duplicate" : "conflict";
      if (
        !["unconfirmed", "with_partner"].includes(f.state) &&
        !(f.mode === "personal" && f.state === "awaiting_personal")
      )
        return "conflict";
      await q.query(
        "update filings set state='filed',filed_at=$2,reference=$3,sent_at=coalesce(sent_at,$2) where id=$1",
        [f.id, m.at, m.reference],
      );
      // A filed application leaves the paused and refundable path.
      await q.query(
        "update trip_passes set attempt='filed',state=case when state='paused' then 'active' else state end where id=$1",
        [f.pass_id],
      );
      await setState(q, c, f, "filed");
      return "applied";
    case "not_filed":
      if (f.filed_at) return "conflict";
      if (!["unconfirmed", "with_partner"].includes(f.state)) return "noted";
      await setState(q, c, f, "not_sent", m.source);
      await q.query("update trip_passes set attempt='not_sent' where id=$1", [f.pass_id]);
      return "applied";
    case "info_requested": {
      if (!f.filed_at) return "early";
      if (f.decision) return "noted";
      if (!official || !m.topic || !m.detail) throw new Denied("Incomplete request.");
      // A correction the traveler already started becomes the answer. Another
      // open request on the same document waits until the first is answered.
      const opened = await q.query(
        `insert into filing_followups(filing_id,origin,provider_ref,topic,detail,due_at)
         values ($1,'authority',$2,$3,$4,$5)
         on conflict (filing_id,topic) where state<>'confirmed' do update
         set origin='authority',provider_ref=$2,detail=$4,due_at=$5
         where filing_followups.state='open' and filing_followups.origin='traveler' returning id`,
        [f.id, m.reference, m.topic, m.detail, m.due ?? null],
      );
      if (!opened.rows.length) return "early";
      await setState(q, c, f, "info_requested");
      return "applied";
    }
    case "decision": {
      if (!f.filed_at) return "early";
      if (!official || !m.outcome) throw new Denied("Incomplete decision.");
      if (f.decision) return f.decision.reference === m.reference ? "duplicate" : "conflict";
      const { outcome, at, source, authority, reference } = m;
      await q.query("update filings set decision=$2 where id=$1", [
        f.id,
        JSON.stringify({ outcome, at, source, authority, reference }),
      ]);
      await setState(q, c, f, "decided");
      if (outcome === "refused")
        await q.query("update trip_passes set attempt='refused' where id=$1", [f.pass_id]);
      return "applied";
    }
    default:
      throw new Denied("Unexpected provider message.");
  }
}
// Messages about an appointment or a follow-up, matched by request reference.
async function applyRequest(q: Q, c: Application, f: Filing, m: Message) {
  const a = await one<Appointment>(
    q,
    "select * from filing_appointments where id=$1 and filing_id=$2 for update",
    m.operation,
    f.id,
  );
  if (a) {
    if (a.digest !== m.digest) throw new Denied("This message is for a different slot.");
    const set = (state: Appointment["state"]) =>
      q.query("update filing_appointments set state=$2 where id=$1", [a.id, state]);
    if (m.kind === "slot_withdrawn") {
      if (a.state !== "confirmed") return "noted";
      await set("withdrawn");
      return "applied";
    }
    if (a.state !== "unconfirmed") return "noted";
    if (m.kind === "slot_taken") await set("lost");
    else if (m.kind === "not_filed") await set("not_sent");
    else if (m.kind === "booked" && m.reference && m.slot === a.slot.id) {
      // The earlier time is released only once the new one is confirmed.
      if (a.replaces)
        await q.query("update filing_appointments set state='replaced' where id=$1 and state='confirmed'", [
          a.replaces,
        ]);
      await q.query("update filing_appointments set state='confirmed',reference=$2,confirmed_at=$3 where id=$1", [
        a.id,
        m.reference,
        m.at,
      ]);
    } else throw new Denied("Unexpected booking message.");
    return "applied";
  }
  const u = await one<FollowUp>(
    q,
    "select * from filing_followups where operation=$1 and filing_id=$2 for update",
    m.operation,
    f.id,
  );
  if (!u) return "noted";
  if (u.response?.digest !== m.digest) throw new Denied("This message is for a different response.");
  if (u.state !== "unconfirmed") return "noted";
  if (m.kind === "not_filed") await q.query("update filing_followups set state='open' where id=$1", [u.id]);
  else if (m.kind === "received" && m.reference) {
    await q.query("update filing_followups set state='confirmed',confirmed_at=$2 where id=$1", [u.id, m.at]);
    const waiting = await one(
      q,
      "select 1 from filing_followups where filing_id=$1 and origin='authority' and state<>'confirmed'",
      f.id,
    );
    if (f.state === "info_requested" && !waiting) await setState(q, c, f, "filed");
  } else throw new Denied("Unexpected response message.");
  return "applied";
}

// Looks up the saved references with the provider. Works even when the route
// has since closed. Never submits anything.
export async function reconcileFiling(s: Desk, id: string) {
  const f = await one<Filing>(s.db, "select * from filings where id=$1", id);
  if (!f) return "skipped";
  const pending = async () =>
    (
      await s.db.query<{ operation: string; digest: string }>(
        `select id as operation,package_hash as digest from filings where id=$1 and state='unconfirmed'
         union all select id,digest from filing_appointments where filing_id=$1 and state='unconfirmed'
         union all select operation,response->>'digest' from filing_followups where filing_id=$1 and state='unconfirmed'`,
        [id],
      )
    ).rows;
  const open = await pending();
  await receive(s, id, await answer(() => provider(s, f.terms.route).lookup(id, open)));
  return (await pending()).length ? "unconfirmed" : "settled";
}
// A personal step counts as filed only when the desk recognizes the reference.
export async function confirmPersonal(s: Desk, actor: Actor, id: string, reference: string) {
  if (actor.staffRole) throw unavailable();
  const f = await withCase(s, actor, id, (q) => activeFiling(q, id));
  if (!f || f.mode !== "personal" || f.state !== "awaiting_personal") throw stale();
  await receive(
    s,
    f.id,
    await answer(() => provider(s, f.terms.route).confirm(f.id, f.package_hash, reference.trim())),
  );
  const now = await one<Filing>(s.db, "select * from filings where id=$1", f.id);
  if (!now?.filed_at)
    throw new Denied("The desk doesn’t recognize that reference. This stays open until we have a confirmation.");
}
