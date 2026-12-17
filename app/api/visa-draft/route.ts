import { findDoc, type Doc } from "@/lib/visa/fixtures";
import { modelConfig, runBaseline, runModel } from "@/lib/visa/adapter";

// Reports which adapter is available without exposing any credential.
export async function GET() {
  const config = modelConfig();
  return Response.json({
    model: config ? { name: config.model, evaluated: false } : null,
    baseline: true,
  });
}
// Accepts references to supplied test files only. Document text never comes
// from the browser, and one request cannot mix two travelers' files.
export async function POST(request: Request) {
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 4000) return error("Request too large", 413);
    body = JSON.parse(text);
  } catch {
    return error("Invalid JSON", 400);
  }
  const refs = (body as { documents?: unknown })?.documents;
  const want = (body as { adapter?: unknown })?.adapter;
  if (!Array.isArray(refs) || refs.length < 1 || refs.length > 12)
    return error("Send between 1 and 12 document references", 400);
  const docs: Doc[] = [];
  for (const r of refs) {
    const doc =
      typeof r?.id === "string" && Number.isInteger(r?.version)
        ? findDoc(r.id, r.version)
        : undefined;
    if (!doc) return error("Only supplied test files can be used", 400);
    docs.push(doc);
  }
  if (new Set(docs.map((d) => d.owner)).size > 1)
    return error("Documents belong to different test travelers", 403);
  const useModel = want === "model" || (want !== "baseline" && modelConfig());
  const outcome = useModel ? await runModel(docs) : runBaseline(docs);
  return Response.json(outcome, { headers: { "Cache-Control": "no-store" } });
}
function error(message: string, status: number) {
  return Response.json({ error: message }, { status });
}
