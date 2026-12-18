import { server, currentActor } from "@/lib/server/next";

// Lets the public planner show the right account link. Returns only a
// display name and whether the account is staff.
export async function GET() {
  const available = !!server();
  const actor = available ? await currentActor() : null;
  return Response.json(
    {
      available,
      sandbox: !!server()?.cfg.testMode,
      signedIn: !!actor,
      name: actor?.displayName ?? "",
      staff: !!actor?.staffRole,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
