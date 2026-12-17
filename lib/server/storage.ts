import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { sha256 } from "./crypto.ts";
import type { Doc } from "../visa/fixtures.ts";

// Private object storage. Keys are random and unrelated to content or owner.
// Objects are only served through a route that rechecks access.
export interface ObjectStore {
  put(bytes: Buffer): Promise<{ key: string; sha256: string; size: number }>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}
const valid = (key: string) => /^[a-f0-9]{48}$/.test(key);

export function localStore(dir: string): ObjectStore {
  const root = resolve(dir);
  const path = (key: string) => {
    if (!valid(key)) throw new Error("Invalid object key");
    return join(root, key.slice(0, 2), key);
  };
  return {
    async put(bytes) {
      const key = randomBytes(24).toString("hex");
      await mkdir(join(root, key.slice(0, 2)), { recursive: true });
      await writeFile(path(key), bytes, { mode: 0o600, flag: "wx" });
      return { key, sha256: sha256(bytes), size: bytes.length };
    },
    async get(key) {
      if (!valid(key)) return null;
      try {
        return await readFile(path(key));
      } catch {
        return null;
      }
    },
    async delete(key) {
      if (valid(key)) await rm(path(key), { force: true });
    },
  };
}
export function memoryStore(): ObjectStore & { size(): number } {
  const m = new Map<string, Buffer>();
  return {
    async put(bytes) {
      const key = randomBytes(24).toString("hex");
      m.set(key, Buffer.from(bytes));
      return { key, sha256: sha256(bytes), size: bytes.length };
    },
    get: async (key) => m.get(key) ?? null,
    delete: async (key) => {
      m.delete(key);
    },
    size: () => m.size,
  };
}
// Synthetic files are stored as plain text, one form feed between pages.
export const fileText = (d: Pick<Doc, "pages">) => d.pages.map((p) => p.join("\n")).join("\n\f\n");
export const filePages = (text: string) => text.split("\n\f\n").map((p) => p.split("\n"));
