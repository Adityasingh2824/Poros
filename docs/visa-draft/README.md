# Phase 1: a reviewable visa draft

**Poros can turn a planned trip and fictional evidence into a populated sample form that a traveler can inspect.** Every filled answer cites a document version, page and line, or the traveler's own answer. Disputed, unreadable and absent answers stay blank with a question. Filing, payments, bookings and messages stay off.

Open it from the trip preview with **See a sample visa draft (test environment)**, or go straight to `/visa-draft`. Everything on that page is labeled as a test. It uses two fictional travelers on one fixed trip, a fictional form, supplied synthetic files and simulated staff. The planner's own trip is not used.

[Filled sample forms and step-by-step timelines](./sample-and-walkthrough.md) / [Expected-versus-actual report](./report.md) / [Raw results](./results.json)

## What is being proven

| Requirement | Where it is enforced | Evidence |
| --- | --- | --- |
| Expected fields defined first: allowed sources, required fields, validation rules, traveler-only declarations | [Form definition](../../lib/visa/form.ts) | Unit test “The sample form defines sources…” |
| Each value carries its source document, version, page and line | [Reconciler](../../lib/visa/reconcile.ts) | Every filled value in the [report](./report.md) has a source. Zero unsourced values. |
| Disputed or absent answers stay blank. The previous refusal question comes only from the traveler. | Reconciler rejects traveler-only proposals and blanks conflicts | Unit tests on rejection and misleading instructions |
| Server-side adapter, structured output, schema validation | [Adapter](../../lib/visa/adapter.ts), [schema](../../lib/visa/schema.ts), [route handler](../../app/api/visa-draft/route.ts) | The server reads only supplied files by id and version. It refuses to mix travelers. |
| Uploaded text is untrusted data | Prompt wraps and escapes documents. Only `Label: value` lines count as evidence. | “Misleading document instructions” case |
| Only application logic changes case status | [Case state machine](../../lib/visa/case.ts). The proposal schema has no status field. | Validator rejects a `status` property |
| Answers collected in conversation are saved on the form | `answer()` stores the value with `via: "conversation"`. The chat is not stored. | Browser test reloads the page and resumes without the chat |
| Per-version consent, named reviewer, two replacements, isolated sessions | Case state machine | Unit test on the surname scenario and the browser test |

## Walkthrough

### Session A — Inês Carvalho, clean case

1. **Prepare my draft.** The deterministic test reader proposes answers. Poros checks each one against its cited line and fills 12 of 14 fields. The invitation spells her name “Ines”. That is the same name without the accent, so Poros raises no flag and keeps “INÊS” from her identity record.
2. **One question remains.** “Have you ever been refused a visa or entry to any country?” is traveler-only. She answers in the guided conversation. The answer goes into the form and shows as “Your answer in the guided conversation.” A reload resumes from the form.
3. **Final review.** She confirms the declaration. **Submit application** is disabled because filing is off in this test. Nothing was shared. No reviewer was assigned.

![Session A draft with sources](../previews/visa/a-draft-1440x900.png)

### Session B — Kabir Mehra, surname conflict

1. **Prepare my draft.** His identity record says “MEHRA” and the invitation says “Mehraa”. The family name stays blank and both spellings show with their sources. Poros pauses the application and opens a task for the simulated coordinator, Sam Rivera.
2. **Coordinator assigns the named specialist, Ada Fieldstone (simulated).** Poros asks permission for each exact version: identity record v1 and invitation v1. Ada can open nothing until Kabir approves. **Keep private** holds a file and shows “Your specialist is waiting for your permission.”
3. **Ada reviews v1** and asks for a corrected invitation.
4. **Replacement 1 (invitation v2).** The surname is now correct, but the host address changed from 14 to 41 Riverside Lane. The draft comparison shows both changes. The new version stays private until Kabir approves sharing it. Replaying the earlier v1 approval releases nothing. Approving v2 twice creates one handoff.
5. **Ada reviews v2.** The surname matches. She asks Kabir to confirm the address. He says it is wrong and asks the host for another invitation.
6. **Replacement 2 (invitation v3)** restores 14 Riverside Lane and needs a third invitation approval. A late finding on v2 cannot clear v3. Kabir confirms the address. Ada resolves the mismatch on v3.
7. **Kabir answers the refusal question and opens final review.** Filing remains off. Ada can open identity record v1 and invitation v1, v2 and v3, and nothing from Session A.

![Session B conflict paused for the coordinator](../previews/visa/b-conflict-1440x900.png)

![Session B after the first replacement: draft changes and a consent request for v2](../previews/visa/b-replacement-1440x900.png)

Phone views: [A draft](../previews/visa/a-draft-390x844.png), [B conflict](../previews/visa/b-conflict-390x844.png), [B replacement](../previews/visa/b-replacement-390x844.png), [B final](../previews/visa/b-final-390x844.png). Desktop final views: [A](../previews/visa/a-final-1440x900.png), [B](../previews/visa/b-final-1440x900.png).

## Evaluation

The [report](./report.md) separates deterministic fixture results from model results.

- **Deterministic fixtures, no model.** Seven fixed cases: clean, conflicting name, unclear scan, accents, missing dates, renewed passport and misleading instructions. All 84 scored fields matched the expected answers. Zero missed conflicts, unnecessary flags, unsourced values or guessed declarations. Latency is under 1 ms at no cost because no model runs.
- **Unseen synthetic cases, no model.** 21 generated cases. Zero incorrect values. On the three cases with reworded labels such as “Family name:”, the literal test reader left 9 values blank and raised 9 unnecessary “missing” flags. It never guessed. That gap is what a model should close.
- **Model: unevaluated.** No approved model or key was configured, so no model result is claimed. The OpenAI Responses adapter is implemented with a strict JSON schema and tested against simulated provider replies only. These covered a valid reply, a reply with an extra `status` property and a missing configuration.

To evaluate a model, set these variables and rerun `npm.cmd run eval:visa`:

```powershell
$env:POROS_MODEL_PROVIDER="openai"
$env:OPENAI_API_KEY="..."
$env:POROS_MODEL="<approved model id>"
$env:POROS_MODEL_INPUT_USD_PER_MTOK="<price>"
$env:POROS_MODEL_OUTPUT_USD_PER_MTOK="<price>"
```

The page uses the model automatically when these are set on the server. Use `--unseen 50 --seed 7` for a fresh unseen set.

## Reproduce

```powershell
npm.cmd test
npm.cmd run eval:visa
npm.cmd run dev -- --hostname 127.0.0.1
npm.cmd run test:visa
```

Set `$env:POROS_CAPTURE="1"` before `test:visa` to refresh the screenshots in `docs/previews/visa`.

## Boundaries

- Cases persist in this browser's local storage under one key per session, so a reload resumes. This is acceptable only because every value is synthetic. Phase 2 moves cases, grants and the reconciler's decisions to private server storage with real accounts. Until then the browser holds application state, so it is not a security boundary.
- The server already enforces the file boundary. It accepts only supplied test files and one traveler per request.
- The form, its rules and the passport-validity check are fictional. No country's requirements are represented. Verified services for the test route are shown as none.
- Staff, pass activation and reviewer findings are simulations driven by buttons on the page.
