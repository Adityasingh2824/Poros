import type { FilingState } from "../filing.ts";
import { asActor, type Actor, type Q } from "./db.ts";
import { authorize, fingerprint } from "./offers.ts";
import { Denied } from "./trips.ts";
import {
  audit,
  checkDraft,
  eligibility,
  endAssignment,
  escalate,
  invalidate,
  loadContext,
  saveCase,
  setBaseline,
  stale,
  unavailable,
  validId,
  withCase,
  type Application,
  type Context,
  type Desk,
  type State,
} from "./review-context.ts";
import { intake, quarantine, removeFiles, sampleUpload } from "./documents.ts";
import { addressChoices, changedFields, editions, type Kind } from "../visa/maps.ts";

export async function openApplication(s: Desk, actor: Actor, trip: string, side = false) {
  if (!validId(trip) || !s.cfg.testMode) throw unavailable();
  return asActor(s.db, actor, async (q) => {
    await authorize(q, actor, trip);
    const r = await eligibility(q, s, trip, actor.accountId, side, editions[0]);
    const dest = r?.journey.to?.code;
    if (!r || !dest) throw new Denied("This journey has no current sandbox form and review service.");
    const existing = (
      await q.query<{ id: string }>(
        "select id from cases where trip_id=$1 and account_id=$2 and destination_code=$3 and fixture='documents'",
        [trip, actor.accountId, dest],
      )
    ).rows[0];
    if (existing) return existing.id;
    const state: State = { edition: r.map.edition, side, answers: {}, changed: [] };
    const row = (
      await q.query<{ id: string }>(
        `insert into cases(trip_id,account_id,destination_code,form_edition,fixture,status,next_action)
      values($1,$2,$3,$4,'documents','Private application','Add fictional evidence') returning id`,
        [trip, actor.accountId, dest, state.edition],
      )
    ).rows[0];
    const c = { ...row, account_id: actor.accountId, trip_id: trip, destination_code: dest, version: 1, state };
    if (r.map.mandatory) await escalate(q, c, "Required professional review");
    await q.query("insert into case_states(case_id,state) values ($1,$2)", [row.id, JSON.stringify(state)]);
    await audit(q, c, actor, side ? "Opened separate Kigali application" : "Opened private application", {
      route: r.map.route,
    });
    return row.id;
  });
}

function consent(s: Desk, c: Application, r: Context) {
  const issue = c.state.issue,
    a = r.active;
  if (!issue || !a || r.waiting || issue.correction || r.draft.missing.length || a.shared_revision === c.version)
    return null;
  const docs = r.current.map((f) => ({ id: f.id, kind: f.kind, version: f.version }));
  const terms = {
    case: c.id,
    revision: c.version,
    issue: issue.id,
    purpose: issue.reason,
    recipient: a.name,
    assignment: a.id,
    specialist: a.specialist_id,
    due: a.due_at,
    docs,
    edition: c.state.edition,
    amountMinor: r.fee,
    currency: "USD",
  };
  return {
    ...terms,
    token: fingerprint(s.cfg, terms),
    needsQuote: r.fee > 0 && issue.quote?.amountMinor !== r.fee,
  };
}

export async function applicationView(s: Desk, actor: Actor, id: string) {
  if (actor.staffRole) throw unavailable();
  return withCase(s, actor, id, async (q, c) => {
    const r = await loadContext(q, s, c).catch((e) => {
      if (e instanceof Denied) return null;
      throw e;
    });
    const state = c.state;
    const history = (
      await q.query<{
        action: string;
        name: string;
        at: Date;
        recipient: string | null;
        refs: {
          revision: number;
          version?: number;
          kind?: Kind;
          docs?: { kind: Kind; version: number }[];
          amountMinor?: number;
        };
      }>(
        `select e.action,coalesce(a.display_name,'Poros') as name,e.at,e.refs,sp.display_name recipient
       from events e left join accounts a on a.id=e.actor_id left join accounts sp on sp.id::text=e.refs->>'recipient'
       where case_id=$1 and private_to=$2 order by e.id desc`,
        [c.id, c.account_id],
      )
    ).rows;
    const filing =
      (
        await q.query<{ state: FilingState; recipient: string }>(
          "select state,recipient from filings where case_id=$1 and state not in ('not_sent','cancelled')",
          [c.id],
        )
      ).rows[0] ?? null;
    const base = { id, trip: c.trip_id, version: c.version, history, filing };
    if (!r) {
      // A locked filing can show the change notice without returning the address or draft.
      const stay = filing && state.stay?.filed ? { filed: true } : undefined;
      return { ...base, held: true as const, state: { stay } };
    }
    const coordinator =
      state.issue?.coordinator &&
      (
        await q.query<{ name: string }>(
          "select display_name as name from accounts where id=$1 and deleted_at is null",
          [state.issue.coordinator],
        )
      ).rows[0]?.name;
    const late = r.assigned?.late;
    const delay = late
      ? "The review deadline passed. Access ended. Your coordinator needs to reassign this case."
      : state.issue && !r.available.length
        ? "No qualified specialist is available. The application stays paused."
        : r.assigned && !r.active
          ? "The reviewer is no longer available. A new assignment needs your approval."
          : state.delay;
    const sharing = consent(s, c, r);
    const shared = r.active?.shared_revision === c.version;
    const next = delay
      ? "Review on hold"
      : r.current.some((f) => f.scan === "quarantine")
        ? "Scanning privately"
        : state.issue?.correction
          ? "Replace the " + (state.issue.correction === "identity" ? "passport extract" : "invitation")
          : r.draft.missing.length
            ? "Add the missing evidence"
            : r.waiting && state.issue
              ? "Finish your open review"
              : sharing?.needsQuote
                ? "Review a separate quote"
                : sharing
                  ? "Check before sharing"
                  : shared
                    ? "With your specialist"
                    : state.issue
                      ? "With your coordinator"
                      : state.reviewed
                        ? "Reviewed · unfiled"
                        : "Ready for your review";
    return {
      ...base,
      held: false as const,
      next,
      delay,
      coordinator,
      sharing,
      shared,
      state,
      journey: r.journey,
      form: r.map,
      draft: r.draft,
      ready: r.ready,
      active: r.active?.name,
      due: r.active?.due_at,
      fee: r.fee,
      waiting: r.waiting,
      packageAllowed: r.packageAllowed,
      files: r.current.map((f) => ({
        id: f.id,
        version: f.version,
        kind: f.kind,
        scan: f.expired ? "removed" : f.scan,
        expires: f.expires_at,
      })),
      side:
        !state.side &&
        r.journey.to?.code === "KE" &&
        Date.parse(r.journey.end) - Date.parse(r.journey.start) >= 172800000,
    };
  });
}
export type Command =
  | { action: "upload"; file: File }
  | { action: "sample" | "address" | "edition" | "remove" | "share" | "quote" | "keep"; value: string }
  | { action: "help" | "unusual" | "declare" | "withdraw" };

export async function changeApplication(s: Desk, actor: Actor, id: string, version: number, cmd: Command) {
  if (actor.staffRole) throw unavailable();
  let orphan: string | undefined;
  try {
    return await withCase(s, actor, id, async (q, c) => {
      if (c.version !== version) throw stale();
      const state = c.state;
      if (cmd.action === "remove") {
        if (cmd.value !== "identity" && cmd.value !== "invitation") throw unavailable();
        await removeFiles(q, id, cmd.value);
        await endAssignment(q, id, "removed");
        invalidate(c);
        state.answers = {};
        state.changed = [];
        state.baseline = undefined;
        return saveCase(q, c, actor, "Removed all versions and revoked access", { kind: cmd.value });
      }
      const r = await loadContext(q, s, c);
      if (r.current.some((f) => f.scan === "quarantine")) throw new Denied("Wait for the private scan to finish.");
      switch (cmd.action) {
        case "sample":
        case "upload": {
          const { kind, bytes } = await intake(cmd.action === "upload" ? cmd.file : sampleUpload(cmd.value));
          if (kind === "invitation" && !r.map.host) throw new Denied("This form does not require an invitation.");
          const object = await s.store.put(bytes);
          orphan = object.key;
          const f = await quarantine(q, id, kind, object);
          invalidate(c);
          if (kind === "invitation") state.answers.address = undefined;
          state.changed = [];
          return saveCase(q, c, actor, "Quarantined private evidence", {
            kind,
            version: f.version,
            evidence: f.id,
          });
        }
        case "edition": {
          if (cmd.value === state.edition || !editions.some((e) => e === cmd.value)) throw stale();
          state.edition = cmd.value;
          invalidate(c);
          const revised = await loadContext(q, s, c);
          state.changed = changedFields(r.draft.rows, revised.draft.rows);
          await endAssignment(q, id, "form changed");
          await checkDraft(q, c, revised);
          return saveCase(q, c, actor, "Changed form edition · new review required");
        }
        case "address": {
          if (!r.map.host || r.draft.missing.length || !addressChoices.includes(cmd.value)) throw unavailable();
          state.answers.address = cmd.value === addressChoices[0] ? undefined : cmd.value;
          invalidate(c);
          const revised = await loadContext(q, s, c);
          state.changed = changedFields(r.draft.rows, revised.draft.rows);
          await checkDraft(q, c, revised);
          return saveCase(q, c, actor, "Updated host address");
        }
        case "help":
        case "unusual":
          if (state.issue) throw stale();
          await escalate(q, c, cmd.action === "help" ? "Traveler requested help" : "Unusual circumstances");
          state.answers.declaration = false;
          return saveCase(q, c, actor, "Requested specialist review");
        case "withdraw":
          if (!r.assigned) throw stale();
          await endAssignment(q, id, "permission withdrawn");
          state.private = true;
          return saveCase(q, c, actor, "Withdrew specialist access");
        case "declare":
          if (!r.ready || state.reviewed) throw new Denied("Complete every check before confirming the form.");
          if (!state.baseline) setBaseline(c, "traveler", r);
          state.answers.declaration = true;
          state.stay = undefined;
          state.reviewed = true;
          return saveCase(q, c, actor, "Traveler confirmed this draft · no filing");
        case "keep":
        case "quote":
        case "share": {
          const terms = consent(s, c, r);
          if (!terms || terms.token !== cmd.value || !state.issue) throw stale();
          if (cmd.action === "keep") {
            state.private = true;
            state.keptRevision = c.version + 1;
            return saveCase(q, c, actor, "Kept this version private");
          }
          if (cmd.action === "quote") {
            if (!terms.needsQuote) throw stale();
            state.issue.quote = { amountMinor: r.fee, currency: "USD", approvedBy: actor.accountId };
            return saveCase(q, c, actor, "Accepted separate test quote", {
              amountMinor: r.fee,
              currency: "USD",
              assignment: terms.assignment,
            });
          }
          if (terms.needsQuote) throw new Denied("Approve the separate quote first.");
          if (!r.fee) {
            const reserved = await q.query(
              `update included_reviews set reserved_issue=$2 where pass_id=$1 and ended_at is null
              and consumed_at is null and (reserved_issue is null or reserved_issue=$2) returning pass_id`,
              [r.pass, state.issue.id],
            );
            if (!reserved.rows.length) throw stale();
          }
          for (const f of terms.docs) {
            await q.query(
              `insert into approvals(case_id,evidence_id,assignment_id,purpose,approved_by)
              values($1,$2,$3,$4,$5) on conflict(evidence_id,assignment_id) do nothing`,
              [id, f.id, terms.assignment, terms.purpose, actor.accountId],
            );
          }
          state.private = false;
          await q.query("update assignments set shared_revision=$2 where id=$1", [terms.assignment, c.version + 1]);
          return saveCase(q, c, actor, "Approved exact document versions", {
            assignment: terms.assignment,
            recipient: terms.specialist,
            docs: terms.docs,
            due: terms.due,
            amountMinor: r.fee,
            currency: "USD",
          });
        }
        default:
          throw unavailable();
      }
    });
  } catch (e) {
    if (orphan) await s.store.delete(orphan);
    throw e;
  }
}

export async function privatePackage(s: Desk, actor: Actor, id: string, version: number) {
  if (actor.staffRole) throw unavailable();
  return withCase(s, actor, id, async (q, c) => {
    const r = await loadContext(q, s, c);
    if (c.version !== version || !r.ready || !c.state.reviewed || !c.state.answers.declaration || !r.packageAllowed)
      throw unavailable();
    await audit(q, c, actor, "Downloaded private practice package");
    return {
      simulation: true,
      filingAuthorized: false,
      revision: c.version,
      form: r.map.source,
      language: r.map.language,
      fields: r.draft.rows,
    };
  });
}
