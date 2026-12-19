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
export function config(env: Record<string, string | undefined> = process.env): Config {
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
    filing:
      env.POROS_TEST_MODE === "1" && (!env.POROS_FILING || env.POROS_FILING === "local") ? "local" : "off",
    bookings:
      env.POROS_TEST_MODE === "1" && (!env.POROS_BOOKINGS || env.POROS_BOOKINGS === "local") ? "local" : "off",
    stripeKey: env.STRIPE_TEST_SECRET_KEY,
    webhookSecret: env.STRIPE_TEST_WEBHOOK_SECRET,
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
