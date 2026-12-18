import { server, currentActor } from "@/lib/server/next";
import { readEvidence } from "@/lib/server/cases";
import { reviewFile } from "@/lib/server/specialists";

// The only way to download a stored file. Access is checked on every
// request; a copied or guessed link returns the same 404 as a missing file.
export async function GET(_req: Request, ctx: RouteContext<"/api/evidence/[id]">) {
  const s = server();
  const actor = s && (await currentActor());
  const notFound = () =>
    new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" } });
  if (!s || !actor) return notFound();
  if (actor.staffRole && actor.level < 2) return notFound();
  const { id } = await ctx.params;
  const file = (await readEvidence(s, actor, id)) ?? (await reviewFile(s, actor, id));
  if (!file) return notFound();
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + file.name.replace(/[^\w.-]/g, "_") + '"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
