import { sessions, testEnvironment, type Session } from "./fixtures.ts";
import { runBaseline } from "./adapter.ts";
import * as v from "./case.ts";

// Replays the two test sessions with the same actions the page offers.
// Used to produce the walkthrough and filled sample in docs/visa-draft.
export type Step = { step: string; status: v.Status; case: v.Case };
export function walk(id: Session["id"], start = Date.UTC(2027, 3, 1, 9)): Step[] {
  const s = sessions.find((x) => x.id === id)!;
  let n = 0;
  const at = () => new Date(start + n++ * 60000).toISOString();
  const steps: Step[] = [];
  let c = v.openCase(s, at());
  const take = (step: string) => steps.push({ step, status: v.status(c), case: c });
  const run = (reason: string) => {
    const { proposal, run } = runBaseline(c.docs);
    c = v.applyRun(c, proposal, run, reason, at());
  };
  const ada = testEnvironment.reviewer.id;
  const inv = () => v.latest(c, "invitation")!.version;
  run("First draft");
  take("Prepare the draft from supplied files");
  if (id === "b") {
    c = v.assignReviewer(c, ada, at());
    take("Coordinator assigns the named specialist");
    for (const p of [...c.pending]) c = v.approveShare(c, p.document, p.version, at());
    take("Traveler approves the identity record v1 and invitation v1 separately");
    c = v.reviewerFinding(c, ada, inv(), at());
    take("Specialist asks for a corrected invitation");
    for (const label of ["v2", "v3"]) {
      c = v.addReplacement(c, s, at());
      run("Replacement invitation " + label);
      take("Upload invitation " + label + " and compare the draft");
      c = v.approveShare(c, "inv-b", inv(), at());
      take("Traveler approves sharing invitation " + label);
      c = v.reviewerFinding(c, ada, inv(), at());
      const changed = c.draft!.issues.find((i) => i.kind === "changed")!;
      if (label === "v2") {
        c = v.requestReplacement(c, changed.id, at());
        take("Traveler rejects the changed host address and asks for another invitation");
      } else {
        c = v.confirmChange(c, changed.id, at());
        c = v.reviewerFinding(c, ada, inv(), at());
        take("Traveler confirms the restored address and the specialist resolves the mismatch");
      }
    }
  }
  c = v.answer(c, "previousRefusal", "no", "conversation", at());
  take("Traveler answers the previous refusal question in the guided conversation");
  c = v.startFinalReview(c, at());
  take("Open final review. Filing stays off.");
  return steps;
}
