// Operational logs carry record references, counts and timings only. Document
// text, answers, emails, tokens and prompts are never accepted here.
type Safe = string | number | boolean | null;
const allowed = /^(job|kind|case|account|trip|evidence|status|attempt|ms|count|worker|adapter)$/;
export function logEvent(name: string, fields: Record<string, Safe> = {}) {
  const out: Record<string, Safe> = { at: new Date().toISOString(), event: name };
  for (const [k, v] of Object.entries(fields))
    if (allowed.test(k) && (typeof v !== "string" || /^[a-z0-9._-]{1,80}$/i.test(v))) out[k] = v;
  if (process.env.POROS_QUIET !== "1") console.log(JSON.stringify(out));
  return out;
}
