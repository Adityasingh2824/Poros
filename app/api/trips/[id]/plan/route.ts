import { currentActor, server } from "@/lib/server/next";
import { changePlan, saveJournal, savePersonal } from "@/lib/server/itinerary";
import { Denied } from "@/lib/server/trips";

// A plain endpoint rather than a server action: the browser can stop waiting
// on a slow network and send the same request id again without doubling a change.
const headers = { "Cache-Control": "private, no-store" };
const reply = (body: object, status = 200) => Response.json(body, { status, headers });

export async function POST(req: Request, ctx: RouteContext<"/api/trips/[id]/plan">) {
  const s = server();
  const actor = s && (await currentActor());
  if (!s || !actor) return reply({ error: "Your session ended. Sign in again to continue." }, 401);
  // Only this site may send changes.
  const origin = req.headers.get("origin");
  if (!origin || URL.parse(origin)?.host !== req.headers.get("host") || !req.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "Request refused." }, 403);
  const { id } = await ctx.params;
  const text = await req.text();
  if (text.length > 20000 || !/^[0-9a-f-]{36}$/.test(id)) return reply({ error: "That change isn’t valid." }, 400);
  try {
    const body = JSON.parse(text) as Record<string, unknown>;
    if (body?.op) return reply(await changePlan(s, actor, id, body.rev, body.op));
    if (body?.personal) return reply({ personal: await savePersonal(s, actor, id, body.personal) });
    if (body?.entry) {
      await saveJournal(s, actor, id, body.day, body.entry);
      return reply({ ok: true });
    }
    return reply({ error: "That change isn’t valid." }, 400);
  } catch (e) {
    if (e instanceof Denied) return reply({ error: e.message }, 403);
    if (e instanceof SyntaxError) return reply({ error: "That change isn’t valid." }, 400);
    return reply({ error: "Something went wrong. Please try again." }, 500);
  }
}
