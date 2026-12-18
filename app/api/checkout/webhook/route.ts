import { server } from "@/lib/server/next";
import { webhook } from "@/lib/server/payments";

export async function POST(request: Request) {
  const s = server();
  if (!s?.cfg.testMode || s.cfg.checkout !== "stripe") return new Response(null, { status: 404 });
  try {
    await webhook(s, await request.text(), request.headers.get("stripe-signature") ?? "");
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 400 });
  }
}
