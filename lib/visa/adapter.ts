import type { Doc } from "./fixtures.ts";
import { hosted } from "../server/config.ts";
import type { Run } from "./case.ts";
import { baseline, promptFor } from "./extract.ts";
import { providerSchema, validateProposal, type Proposal } from "./schema.ts";

// Server-side only. Reads credentials from the environment and never sends them
// to the browser. A model is used only when every setting below is present.
export function modelConfig(env: Record<string, string | undefined> = process.env) {
  if (hosted(env) || env.POROS_REHEARSAL === "1") return null;
  const provider = env.POROS_MODEL_PROVIDER;
  const key = env.OPENAI_API_KEY;
  const model = env.POROS_MODEL;
  if (provider !== "openai" || !key || !model) return null;
  const price = (v?: string) => (v && Number.isFinite(+v) && +v >= 0 ? +v : null);
  return {
    provider,
    key,
    model,
    inputPerMTok: price(env.POROS_MODEL_INPUT_USD_PER_MTOK),
    outputPerMTok: price(env.POROS_MODEL_OUTPUT_USD_PER_MTOK),
  };
}
export type Outcome = { proposal: Proposal | null; run: Run };
export const baselineLabel = "Deterministic test reader";

export function runBaseline(docs: Doc[]): Outcome {
  const t = performance.now();
  const checked = validateProposal(baseline(docs));
  return {
    proposal: checked.ok ? checked.value : null,
    run: {
      adapter: "baseline",
      label: baselineLabel,
      latencyMs: Math.round((performance.now() - t) * 100) / 100,
      costUsd: 0,
      errors: checked.ok ? [] : checked.errors,
    },
  };
}
type ResponsesOutput = {
  output?: { type: string; content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string };
};
// OpenAI Responses API with a strict JSON schema. Unevaluated until an
// approved model and key are configured.
export async function runModel(
  docs: Doc[],
  config = modelConfig(),
  fetcher: typeof fetch = fetch,
): Promise<Outcome> {
  const t = performance.now();
  const fail = (errors: string[], cost: number | null = null): Outcome => ({
    proposal: null,
    run: {
      adapter: "model",
      label: "Model " + (config?.model ?? "(not configured)"),
      model: config?.model,
      latencyMs: Math.round(performance.now() - t),
      costUsd: cost,
      errors,
    },
  });
  if (!config) return fail(["No approved model is configured"]);
  const { system, user } = promptFor(docs);
  let body: ResponsesOutput;
  try {
    const res = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + config.key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        store: false,
        input: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "poros_visa_draft",
            strict: true,
            schema: providerSchema(),
          },
        },
      }),
      signal: AbortSignal.timeout(60000),
    });
    body = (await res.json()) as ResponsesOutput;
    if (!res.ok) return fail(["Provider error " + res.status]);
  } catch {
    return fail(["Model request failed"]);
  }
  const usage = body.usage ?? {};
  const cost =
    config.inputPerMTok !== null && config.outputPerMTok !== null
      ? ((usage.input_tokens ?? 0) * config.inputPerMTok +
          (usage.output_tokens ?? 0) * config.outputPerMTok) /
        1e6
      : null;
  const text = body.output
    ?.flatMap((o) => (o.type === "message" ? (o.content ?? []) : []))
    .find((c) => c.type === "output_text")?.text;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text ?? "");
  } catch {
    return fail(["The model did not return JSON"], cost);
  }
  const checked = validateProposal(parsed);
  if (!checked.ok) return fail(["Model response failed validation"], cost);
  return {
    proposal: checked.value,
    run: {
      adapter: "model",
      label: "Model " + config.model,
      model: config.model,
      latencyMs: Math.round(performance.now() - t),
      costUsd: cost,
      errors: [],
    },
  };
}
