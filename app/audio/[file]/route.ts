import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { destinations } from "@/lib/travel";
import { config, ready } from "@/lib/server/config";

// Demo voices lack distribution clearance. Keep them out of public assets
// and limit requests to the same local test stack as the guide player.
export async function GET(_request: Request, context: RouteContext<"/audio/[file]">) {
  const cfg = config();
  if (!cfg.testMode || !ready(cfg)) return new Response(null, { status: 404 });
  const { file } = await context.params;
  const guide = destinations.find((item) => file === item.id + ".mp3");
  if (!guide) return new Response(null, { status: 404 });
  const bytes = await readFile(join(process.cwd(), "tests", "narration", guide.id + ".mp3"));
  return new Response(bytes, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" },
  });
}
