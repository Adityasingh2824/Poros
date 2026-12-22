import { filingStates } from "../filing.ts";
import type { Q } from "./db.ts";
import { Denied } from "./trips.ts";
import { one, type Filing, type FollowUp, type Appointment } from "./filing.ts";
import { lockCase, loadContext, type Application, type Desk } from "./review-context.ts";
import type { Order } from "./bookings.ts";
import type { WatchEvent } from "./watch.ts";
import type { Fact } from "./inbox-store.ts";

// Derive tasks from authoritative records only. No party list, recipient,
// free text or permissions from an incoming message are trusted here.
async function reviewFact(q: Q, s: Desk, c: Application): Promise<Fact> {
  const issue = c.state.issue!;
  const base = {
    account: c.account_id,
    caseId: c.id,
    issue: "review:" + issue.id,
    path: "/cases/" + c.id,
    action: "Open private review",
    responsible: "You",
  };
  const r = await loadContext(q, s, c).catch((error) => {
    if (error instanceof Denied) return null;
    throw error;
  });
  if (!r)
    return {
      ...base,
      stage: "paused",
      title: "Review paused",
      detail: "Check the current journey and trip pass before continuing.",
    };
  const a = r.active;
  const owner = "Poros coordinator";
  if (!a) {
    const last = await one<{ end_reason: string; due_at: Date }>(
      q,
      `
      select end_reason,due_at from assignments where case_id=$1 and issue_id=$2 order by created_at desc limit 1`,
      c.id,
      issue.id,
    );
    const late = r.assigned?.late || last?.end_reason === "late";
    const missing = !!r.assigned || !r.available.length || !!c.state.delay;
    return {
      ...base,
      responsible: owner,
      stage: late ? "overdue" : missing ? "unavailable" : "assign",
      title: late ? "Review deadline missed" : missing ? "Reviewer unavailable" : "Finding a reviewer",
      detail:
        late || missing
          ? "Your review is delayed. Poros will check availability and arrange a new assignment. Sharing requires fresh approval."
          : "Poros will check qualifications and availability.",
      due: late ? last?.due_at : null,
    };
  }
  const assigned = { ...base, due: a.due_at };
  if (r.current.some((f) => f.scan === "quarantine"))
    return {
      ...assigned,
      stage: "scanning",
      title: "Replacement received",
      responsible: "Poros",
      detail: "Private checks are running. Nothing has been shared.",
    };
  if (issue.correction || r.draft.missing.length) {
    const what =
      issue.correction === "identity"
        ? "passport extract"
        : issue.correction === "invitation"
          ? "invitation"
          : "missing evidence";
    return {
      ...assigned,
      stage: "upload",
      title: issue.correction ? "Replace your " + what : "Check missing evidence",
      detail: "Add the " + what + " in your private application. You choose whether to share it.",
      action: "Check requested evidence",
    };
  }
  if (r.waiting || c.state.keptRevision === c.version)
    return {
      ...assigned,
      stage: "private",
      title: "Review on hold",
      detail: r.waiting
        ? "Finish your open review first."
        : "You kept this version private. The review cannot proceed until you approve sharing.",
    };
  if (a.shared_revision === c.version) {
    const approval = await one<{ at: Date }>(
      q,
      `
      select at from events where case_id=$1 and actor_id=$2 and refs->>'assignment'=$3 and refs->>'revision'=$4
      and refs ? 'docs' order by id desc limit 1`,
      c.id,
      c.account_id,
      a.id,
      String(c.version),
    );
    const opened = await one(
      q,
      `select 1 from events where case_id=$1 and actor_id=$2 and refs->>'assignment'=$3
      and refs->>'openedRevision'=$4`,
      c.id,
      a.specialist_id,
      a.id,
      String(c.version),
    );
    return {
      ...assigned,
      stage: opened ? "reviewing" : "shared",
      title: opened ? "Under review" : "Shared with your reviewer",
      detail: `${a.name} has access to your approved version ${c.version}. A finding is still pending.`,
      responsible: a.name,
      approved: approval?.at,
    };
  }
  const quote = r.fee > 0 && issue.quote?.amountMinor !== r.fee;
  return {
    ...assigned,
    stage: quote ? "quote" : "approval",
    title: quote ? "Review the separate quote" : "Waiting for your approval",
    detail: `Check version ${c.version} and the exact files for ${a.name}. Only you can approve sharing. The deadline is the reviewer’s response time.`,
    action: "Review sharing options",
  };
}

async function filingFacts(q: Q, c: Application): Promise<Fact[]> {
  const facts: Fact[] = [];
  const base = {
    account: c.account_id,
    caseId: c.id,
    path: "/cases/" + c.id + "/filing",
    action: "Check filing record",
  };
  const rows = await q.query<Pick<Filing, "id" | "revision" | "state" | "approved_at">>(
    "select id,revision,state,approved_at from filings where case_id=$1",
    [c.id],
  );
  for (const f of rows.rows) {
    const ended = ["cancelled", "not_sent", "decided"].includes(f.state);
    // An information request has its own task. Keep the submission record
    // stable while the response moves through upload, approval and receipt.
    const state = f.state === "info_requested" ? "filed" : f.state;
    facts.push({
      ...base,
      issue: "filing:" + f.id,
      stage: state,
      title: filingStates[state],
      detail: `Application version ${f.revision}. Check the private record for evidence and next steps.`,
      responsible: state === "awaiting_personal" ? "You" : "Poros",
      approved: f.approved_at,
      resolved: ended,
    });
    const responses = await q.query<
      Pick<FollowUp, "id" | "state" | "due_at" | "topic"> & {
        approved_at: Date | null;
        scan: string | null;
        version: number;
      }
    >(
      `
      select u.id,u.state,u.due_at,u.topic,u.approved_at,e.version,
        case when e.expires_at>now() then e.scan end scan
      from filing_followups u left join evidence e on e.id=u.evidence_id and e.case_id=$2 where u.filing_id=$1`,
      [f.id, c.id],
    );
    for (const u of responses.rows) {
      const done = u.state === "confirmed";
      const stage = done
        ? "received"
        : ended
          ? "closed"
          : u.state === "unconfirmed"
            ? "sent"
            : u.scan === "quarantine"
              ? "scanning"
              : u.scan === "clean"
                ? "approval"
                : "upload";
      const [title, detail] = {
        received: ["Response received", "Poros verified a receipt for this response."],
        closed: ["Request closed", "Check the current filing record."],
        sent: ["Checking receipt", "An approved response is awaiting confirmation."],
        scanning: ["Replacement received", "Private checks are running."],
        approval: [
          "Waiting for your approval",
          `Check replacement version ${u.version} and its recipient before you approve the response.`,
        ],
        upload: [
          "Update requested",
          `Review the request for your ${u.topic === "identity" ? "passport extract" : "invitation"} and add a replacement privately.`,
        ],
      }[stage];
      facts.push({
        ...base,
        issue: "response:" + u.id,
        stage,
        title,
        detail,
        action: "Check response",
        responsible: ["upload", "approval"].includes(stage) ? "You" : "Poros",
        due: u.due_at,
        approved: done || stage === "sent" ? u.approved_at : null,
        resolved: done || ended,
      });
    }
    const slot = await one<Pick<Appointment, "id" | "state"> & { approved_at: Date; starts_at: string }>(
      q,
      `
      select id,state,approved_at,slot->>'startsAt' starts_at from filing_appointments
      where filing_id=$1 order by approved_at desc limit 1`,
      f.id,
    );
    if (slot) {
      const confirmed = slot.state === "confirmed";
      const waiting = slot.state === "unconfirmed";
      facts.push({
        ...base,
        issue: "appointment:" + f.id,
        stage: slot.state,
        title: confirmed
          ? "Appointment confirmed"
          : waiting
            ? "Checking appointment"
            : "Appointment needs attention",
        detail: "Check the current times and preparation steps. A new reservation needs your approval.",
        responsible: waiting ? "Poros" : "You",
        approved: slot.approved_at,
        due: confirmed ? new Date(slot.starts_at) : null,
        resolved: ended || confirmed,
      });
    }
  }
  return facts;
}

export async function visaFacts(q: Q, s: Desk, e: WatchEvent, members: string[]) {
  const c = await lockCase(q, e.subject);
  if (!c || c.trip_id !== e.trip_id || c.version !== e.version || !members.includes(c.account_id)) return null;
  const facts = await filingFacts(q, c);
  if (c.state.issue) facts.push(await reviewFact(q, s, c));
  const closed = await q.query<{ issue: string; approved_at: Date | null }>(
    `
    select issue,approved_at from inbox_tasks where case_id=$1 and account_id=$2 and issue like 'review:%'
    and issue<>$3 and resolved_at is null`,
    [c.id, c.account_id, "review:" + c.state.issue?.id],
  );
  for (const row of closed.rows) {
    const result = await one(
      q,
      "select 1 from events where case_id=$1 and refs->>'issue'=$2 and refs ? 'revisionReviewed' and refs ? 'amountMinor'",
      c.id,
      row.issue.slice(7),
    );
    if (result)
      facts.push({
        account: c.account_id,
        caseId: c.id,
        issue: row.issue,
        stage: "resolved",
        title: "Review resolved",
        detail: "Your reviewer returned the application. Check the draft before any filing.",
        path: "/cases/" + c.id,
        responsible: "You",
        action: "Check application",
        approved: row.approved_at,
        resolved: true,
      });
  }
  if (
    c.state.stay ||
    (await one(q, "select 1 from inbox_tasks where case_id=$1 and issue=$2", c.id, "stay:" + c.id))
  ) {
    facts.push({
      account: c.account_id,
      caseId: c.id,
      issue: "stay:" + c.id,
      stage: c.state.stay ? "stay" : "checked",
      title: c.state.stay ? "Check your stay" : "Stay checked",
      detail: "Check how the stay affects your application. A filed copy stays unchanged.",
      path: "/cases/" + c.id,
      responsible: "You",
      action: "Check application",
      resolved: !c.state.stay,
    });
  }
  return facts;
}

export async function supplierFacts(q: Q, e: WatchEvent, members: string[]): Promise<Fact[] | null> {
  const b = await one<Pick<Order, "state" | "service" | "hold_until" | "attempt" | "payer_id" | "created_by">>(
    q,
    `
    select state,service,hold_until,attempt,payer_id,created_by from booking_orders where id=$1 and trip_id=$2`,
    e.subject,
    e.trip_id,
  );
  if (!b || b.attempt !== e.version) return null;
  const people = (
    await q.query<{ account_id: string }>("select account_id from booking_travelers where order_id=$1", [
      e.subject,
    ])
  ).rows;
  const entitled = new Set([b.payer_id, b.created_by, ...people.map((p) => p.account_id)]);
  const [title, detail] = {
    sold_out: ["Sold out", "Compare alternatives within your budget. A new purchase requires approval."],
    held: ["On hold", "Check the terms before approving a purchase. A hold is temporary."],
    paid: ["Payment recorded", "Wait for confirmation before making another purchase."],
    confirmed: ["Stay confirmed", "Check your saved reservation and updated routes."],
    ticketed: ["Ticket issued", "Check your flight times and saved day plan."],
    refunded: ["Supplier refund recorded", "Check the updated budget and any replacement plans."],
    cancelled: ["Booking request closed", "Check the booking record."],
    draft: ["Offer changed", "Review the new terms and price before approving anything."],
    redirected: ["Provider checkout open", "Only provider evidence can confirm a purchase."],
    unconfirmed: ["Checking with supplier", "Wait for verification before trying again."],
  }[b.state];
  return members
    .filter((id) => entitled.has(id))
    .map((account) => ({
      account,
      issue: "booking:" + e.subject,
      stage: b.state,
      title,
      detail,
      responsible: ["paid", "unconfirmed"].includes(b.state) ? "Poros" : "You",
      action: "Open bookings",
      path: "/trips/" + e.trip_id + "/bookings",
      due: b.state === "held" ? b.hold_until : null,
      resolved: ["confirmed", "ticketed", "refunded", "cancelled"].includes(b.state),
    }));
}

export async function itineraryFacts(q: Q, e: WatchEvent, members: string[]): Promise<Fact[] | null> {
  if (!(await one(q, "select 1 from itineraries where trip_id=$1 and rev=$2", e.trip_id, e.version))) return null;
  return members
    .filter((account) => account !== e.requested_by)
    .map((account) => ({
      account,
      issue: "plan",
      stage: "itinerary",
      title: "Shared day plan updated",
      detail: `A fellow traveler saved revision ${e.version}. Check recent changes for the revised times and costs.`,
      responsible: "You",
      action: "Check day plan",
      path: "/trips/" + e.trip_id + "/days",
      resolved: true,
    }));
}
