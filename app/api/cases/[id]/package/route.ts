import { server, currentActor } from "@/lib/server/next";
import { privatePackage } from "@/lib/server/reviews";
import { Denied } from "@/lib/server/trips";

export async function GET(req: Request, ctx: RouteContext<"/api/cases/[id]/package">) {
  const s = server();
  const actor = s && (await currentActor());
  const { id } = await ctx.params;
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
  if (s && actor) {
    try {
      const body = await privatePackage(s, actor, id, Number(new URL(req.url).searchParams.get("revision")));
      return Response.json(body, {
        headers: { ...headers, "Content-Disposition": 'attachment; filename="practice-form.json"' },
      });
    } catch (e) {
      if (!(e instanceof Denied)) throw e;
    }
  }
  return new Response("Not found", { status: 404, headers });
}
