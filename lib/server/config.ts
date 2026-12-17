// Server settings. Example values are in .env.example. Nothing here is sent
// to the browser.
export type Config = {
  databaseUrl: string | null;
  secretKey: Buffer | null;
  testMode: boolean;
  storageDir: string;
  appUrl: string;
};
export function config(env: Record<string, string | undefined> = process.env): Config {
  let secretKey: Buffer | null = null;
  if (env.POROS_SECRET_KEY) {
    const k = Buffer.from(env.POROS_SECRET_KEY, "base64");
    if (k.length === 32) secretKey = k;
  }
  return {
    databaseUrl: env.DATABASE_URL || null,
    secretKey,
    testMode: env.POROS_TEST_MODE === "1",
    storageDir: env.POROS_STORAGE_DIR || ".data/objects",
    appUrl: (env.POROS_APP_URL || "http://127.0.0.1:3000").replace(/\/$/, ""),
  };
}
export function ready(c = config()) {
  return !!(c.databaseUrl && c.secretKey);
}
