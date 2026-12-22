// Server settings. Example values are in .env.example. Nothing here is sent
// to the browser.
export type Config = {
  databaseUrl: string | null;
  secretKey: Buffer | null;
  testMode: boolean;
  storageDir: string;
  appUrl: string;
  checkout: "local" | "stripe" | "off";
  // Test filing provider or nothing. A live value does not exist.
  filing: "local" | "off";
  // Simulated travel suppliers or nothing. A live value does not exist.
  bookings: "local" | "off";
  stripeKey?: string;
  webhookSecret?: string;
};
type Settings = Record<string, string | undefined>;
export function hosted(env: Settings) {
  return !!(env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL || env.VERCEL_TARGET_ENV);
}
function loopback(raw: string, database = false) {
  try {
    const url = new URL(raw);
    return (
      ["localhost", "127.0.0.1"].includes(url.hostname) &&
      (database
        ? ["postgres:", "postgresql:"].includes(url.protocol) &&
          [...url.searchParams.keys()].every((k) => k === "sslmode")
        : url.protocol === "http:" &&
          !url.username &&
          !url.password &&
          url.pathname === "/" &&
          !url.search &&
          !url.hash)
    );
  } catch {
    return false;
  }
}
export function config(env: Settings = process.env): Config {
  // This release has no authorized hosted backend. Ignore even accidentally
  // inherited credentials before any pool, store or provider is constructed.
  if (
    hosted(env) ||
    env.POROS_TEST_MODE !== "1" ||
    !loopback(env.POROS_APP_URL || "http://127.0.0.1:3000") ||
    (env.DATABASE_URL && !loopback(env.DATABASE_URL, true)) ||
    (env.POROS_REHEARSAL === "1" &&
      env.DATABASE_URL &&
      (!/^tmp\/phase9-[a-zA-Z0-9-]+$/.test(env.POROS_STORAGE_DIR ?? "") ||
        !env.POROS_TEMP_DB_PORT ||
        new URL(env.DATABASE_URL).port !== env.POROS_TEMP_DB_PORT ||
        env.POROS_TEMP_DB_PORT === "54329"))
  )
    env = {};
  if (env.POROS_REHEARSAL === "1")
    env = {
      ...env,
      POROS_CHECKOUT: env.POROS_CHECKOUT === "stripe" ? "off" : env.POROS_CHECKOUT,
      STRIPE_TEST_SECRET_KEY: undefined,
      STRIPE_TEST_WEBHOOK_SECRET: undefined,
    };
  let secretKey: Buffer | null = null;
  if (env.POROS_SECRET_KEY) {
    const k = Buffer.from(env.POROS_SECRET_KEY, "base64");
    if (k.length === 32) secretKey = k;
  }
  return {
    checkout:
      env.POROS_TEST_MODE !== "1"
        ? "off"
        : env.POROS_CHECKOUT === "stripe" &&
            env.STRIPE_TEST_SECRET_KEY?.startsWith("sk_test_") &&
            env.STRIPE_TEST_WEBHOOK_SECRET?.startsWith("whsec_")
          ? "stripe"
          : !env.POROS_CHECKOUT || env.POROS_CHECKOUT === "local"
            ? "local"
            : "off",
    filing: env.POROS_TEST_MODE === "1" && (!env.POROS_FILING || env.POROS_FILING === "local") ? "local" : "off",
    bookings:
      env.POROS_TEST_MODE === "1" && (!env.POROS_BOOKINGS || env.POROS_BOOKINGS === "local") ? "local" : "off",
    stripeKey:
      env.POROS_CHECKOUT === "stripe" && env.STRIPE_TEST_SECRET_KEY?.startsWith("sk_test_")
        ? env.STRIPE_TEST_SECRET_KEY
        : undefined,
    webhookSecret: env.POROS_CHECKOUT === "stripe" ? env.STRIPE_TEST_WEBHOOK_SECRET : undefined,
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
