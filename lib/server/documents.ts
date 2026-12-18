import { examples, sampleText, extractClaims, type Claims, type Example, type Kind } from "../visa/maps.ts";
import { sha256 } from "./crypto.ts";
import type { Q } from "./db.ts";
import type { ObjectStore } from "./storage.ts";
import { Denied } from "./trips.ts";
import { enqueue } from "./queue.ts";

export const maxBytes = 4096;
const catalog = new Map<string, Example>();
for (const key of Object.keys(examples) as Example[]) {
  const sample = sampleText(key);
  for (const text of [sample, sample.replaceAll("\n", "\r\n")]) catalog.set(sha256(text), key);
}
export type Scan = "quarantine" | "clean" | "removed" | "rejected";
export type EvidenceRow = {
  id: string;
  case_id: string;
  kind: Kind;
  version: number;
  object_key: string;
  sha256: string;
  scan: Scan;
  expires_at: Date;
  expired: boolean;
};
export async function intake(file: File) {
  if (!file.size || file.size > maxBytes || !/^[\w-]+\.txt$/i.test(file.name) || file.type !== "text/plain")
    throw new Denied("Choose a supplied .txt example up to 4 KB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const key = catalog.get(sha256(bytes));
  // Do not persist unknown or potentially real inputs, even in quarantine.
  if (!key || bytes.length !== file.size)
    throw new Denied("This sandbox accepts only the supplied fictional files.");
  return { bytes, kind: examples[key][0] };
}
export function sampleUpload(key: string) {
  if (!Object.hasOwn(examples, key)) throw new Denied("Choose a fictional example.");
  return new File([sampleText(key as Example)], "example.txt", { type: "text/plain" });
}
export async function quarantine(q: Q, id: string, kind: Kind, obj: Awaited<ReturnType<ObjectStore["put"]>>) {
  const file = (
    await q.query<{ id: string; version: number }>(
      `insert into evidence(case_id,doc_key,kind,version,title,file_name,object_key,sha256,size,scan,expires_at)
     select $1,$2,$2,coalesce(max(version),0)+1,$2,$2||'.txt',$3,$4,$5,'quarantine',now()+interval '30 days'
     from evidence where case_id=$1 and kind=$2 returning id,version`,
      [id, kind, obj.key, obj.sha256, obj.size],
    )
  ).rows[0];
  await enqueue(q, "document.scan", { case: id, evidence: file.id }, "scan:" + file.id);
  return file;
}
export async function filesFor(q: Q, id: string) {
  return (
    await q.query<EvidenceRow>(
      "select *, expires_at<=now() expired from evidence where case_id=$1 and scan is not null order by created_at desc,version desc",
      [id],
    )
  ).rows;
}
export function latest(files: EvidenceRow[], host: boolean) {
  const kinds: Kind[] = host ? ["identity", "invitation"] : ["identity"];
  return kinds.map((kind) => files.find((f) => f.kind === kind)).filter((f): f is EvidenceRow => !!f);
}
// Simulation only. No decoding, parser or model call before this positive verdict.
export async function scan(q: Q, store: ObjectStore, file: EvidenceRow) {
  const bytes = await store.get(file.object_key);
  // A storage outage has no scan verdict. Leave the file quarantined so the
  // worker can retry without losing the retention record.
  if (!bytes) throw new Error("Private object unavailable for scanning");
  const key = bytes.length <= maxBytes && sha256(bytes) === file.sha256 && catalog.get(file.sha256);
  const clean = key && key !== "blocked" && examples[key][0] === file.kind && !file.expired;
  await q.query("update evidence set scan=$2 where id=$1", [file.id, clean ? "clean" : "rejected"]);
  if (!clean) await enqueue(q, "document.erase", { evidence: file.id }, "erase:" + file.id);
  return !!clean;
}
export async function checkedBytes(store: ObjectStore, file: EvidenceRow) {
  if (file.scan !== "clean" || file.expired || new Date(file.expires_at).getTime() <= Date.now()) return null;
  const bytes = await store.get(file.object_key);
  return bytes && sha256(bytes) === file.sha256 ? bytes : null;
}
export async function claimsFor(store: ObjectStore, files: EvidenceRow[]) {
  const claims: Claims = {};
  for (const file of files) {
    const bytes = await checkedBytes(store, file);
    if (bytes)
      Object.assign(
        claims,
        extractClaims(file.kind, file.version, bytes.toString("utf8").replaceAll("\r\n", "\n")),
      );
  }
  return claims;
}
// Revoke first, then erase with retryable jobs. Account deletion also includes
// quarantined and retired objects via the existing evidence inventory.
export async function removeFiles(q: Q, id: string, kind: Kind) {
  const retired = (
    await q.query<{ id: string }>(
      `update evidence set scan='removed' where case_id=$1 and kind=$2
    and scan in ('quarantine','clean','rejected') returning id`,
      [id, kind],
    )
  ).rows;
  for (const f of retired) await enqueue(q, "document.erase", { evidence: f.id }, "erase:" + f.id);
}
export async function erase(q: Q, store: ObjectStore, id: string) {
  const file = (
    await q.query<{ object_key: string }>(
      "select object_key from evidence where id=$1 and scan in ('removed','rejected')",
      [id],
    )
  ).rows[0];
  if (file) await store.delete(file.object_key);
  return "removal checked";
}
