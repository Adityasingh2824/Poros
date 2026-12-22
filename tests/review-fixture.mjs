import assert from "node:assert/strict";
import { seed, people } from "../lib/server/seed.ts";
import { createTrip, invite, acceptInvite, saveDetails } from "../lib/server/trips.ts";
import { testTrip } from "../lib/visa/fixtures.ts";
import { passView } from "../lib/server/passes.ts";
import { agree, checkout, localCheckout, checkPayment } from "../lib/server/payments.ts";

export async function setupReview(s, issuer = "IN", purpose = "Visiting family or friends", plan = testTrip) {
  assert.ok(s.cfg.testMode && s.cfg.checkout === "local");
  const { ids } = await seed(s.db, s.cfg.secretKey);
  const actors = Object.fromEntries(
    Object.entries(people).map(([key, p]) => [
      key,
      {
        accountId: ids[key],
        email: p.email,
        displayName: p.name,
        level: p.staff ? 2 : 1,
        staffRole: p.staff ?? null,
      },
    ]),
  );
  const { lea, ines } = actors;
  const trip = await createTrip(s.db, lea, { ...plan, budget: 420000 });
  const token = await invite(s.db, lea, trip, ines.email, false, s.cfg.appUrl, true);
  assert.ok((await acceptInvite(s.db, ines, token)).ok);
  for (const [actor, code] of [
    [lea, "BR"],
    [ines, issuer],
  ])
    await saveDetails(s.db, actor, trip, {
      ...plan.travelers[0],
      documentType: "Ordinary passport",
      passportIssuer: code,
      nationality: code,
      purpose,
      transit: plan.stops.map(() => "airside"),
      existingPermission: "no",
    });
  const preview = await passView(s, ines, trip);
  assert.equal(preview.status, "preview");
  assert.equal(preview.total, 11730);
  await agree(s, ines, trip, preview.token, true);
  const url = await checkout(s, lea, trip, (await passView(s, lea, trip)).checkoutToken);
  await localCheckout(s, lea, url.split("/").at(-1), "paid");
  await checkPayment(s, lea, trip);
  return { ...actors, trip };
}
