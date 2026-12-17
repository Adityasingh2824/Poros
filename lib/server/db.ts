import pg from "pg";

// A small database interface shared by the website, the worker and the tests.
// The website and worker use PostgreSQL over the network; tests can pass an
// in-process PGlite instance that implements the same calls.
export type Row = Record<string, unknown>;
export interface Q {
  query<T = Row>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}
export interface Db extends Q {
  exec(sql: string): Promise<void>;
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export type Actor = {
  accountId: string;
  email: string;
  displayName: string;
  level: 1 | 2;
  staffRole: "coordinator" | "specialist" | null;
};

export function pgDb(url: string, max = 4): Db {
  const pool = new pg.Pool({ connectionString: url, max, idleTimeoutMillis: 10000 });
  return {
    query: (text, params) => pool.query(text, params as unknown[]) as never,
    exec: async (sql) => {
      await pool.query(sql);
    },
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const out = await fn({ query: (t, p) => client.query(t, p as unknown[]) as never });
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
type PGliteLike = {
  query<T>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<unknown>;
  transaction<T>(fn: (tx: { query<R>(t: string, p?: unknown[]): Promise<{ rows: R[] }> }) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};
export function pgliteDb(db: PGliteLike): Db {
  return {
    query: (text, params) => db.query(text, params),
    exec: async (sql) => {
      await db.exec(sql);
    },
    tx: (fn) => db.transaction((tx) => fn({ query: (t, p) => tx.query(t, p) })),
    close: () => db.close(),
  };
}

// Runs fn as the restricted application role with the actor's identity, so
// the row access policies apply on top of the data layer's own checks.
export function asActor<T>(db: Db, actor: Actor, fn: (q: Q) => Promise<T>) {
  return db.tx(async (q) => {
    await q.query("set local role poros_app");
    await q.query(
      "select set_config('poros.account_id', $1, true), set_config('poros.level', $2, true)",
      [actor.accountId, String(actor.level)],
    );
    return fn(q);
  });
}
// Privileged work: sign-in, invitation acceptance after token checks, the
// worker and migrations. Callers must check authorization themselves.
export function asSystem<T>(db: Db, fn: (q: Q) => Promise<T>) {
  return db.tx(fn);
}
// Leaves the restricted role for one step inside an actor transaction, after
// the caller has checked access with the policies applied.
export async function elevate(q: Q) {
  await q.query("reset role");
}
export async function restrict(q: Q) {
  await q.query("set local role poros_app");
}
