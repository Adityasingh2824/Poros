import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Db } from "./db.ts";

// Applies db/migrations/*.sql in name order, once each, inside a transaction.
export async function migrate(db: Db, dir = join(process.cwd(), "db", "migrations")) {
  await db.exec(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set(
    (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name),
  );
  const applied: string[] = [];
  for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(name)) continue;
    const sql = await readFile(join(dir, name), "utf8");
    await db.exec("begin;\n" + sql + "\ninsert into schema_migrations (name) values ('" + name.replace(/'/g, "") + "');\ncommit;");
    applied.push(name);
  }
  return applied;
}
