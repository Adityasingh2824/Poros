// Exercise the built Next server on a random local port. Even a preview
// inheriting valid-looking development settings must expose no private services.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { destinations } from "../lib/travel.ts";

Object.assign(process.env, {
  NODE_ENV: "production",
  VERCEL_ENV: "preview",
  POROS_REHEARSAL: "0",
  POROS_APP_URL: "http://127.0.0.1:3199",
  DATABASE_URL: "postgres://127.0.0.1:1/fictional",
  POROS_SECRET_KEY: randomBytes(32).toString("base64"),
  POROS_TEST_MODE: "1",
  POROS_ALLOW_TEST_OUTBOX: "1",
  POROS_CHECKOUT: "local",
  POROS_BOOKINGS: "local",
  POROS_FILING: "local",
  POROS_MODEL_PROVIDER: "openai",
  POROS_MODEL: "fictional",
  OPENAI_API_KEY: "fixture",
});

const { default: next } = await import("next");
const app = next({ dev: false, hostname: "127.0.0.1" });
await app.prepare();
const server = createServer(app.getRequestHandler());
try {
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const request = (path, method = "GET") =>
    fetch("http://127.0.0.1:" + server.address().port + path, { method, redirect: "manual" });
  assert.equal((await request("/")).status, 200);
  const session = await (await request("/api/session")).json();
  assert.deepEqual(session, { available: false, sandbox: false, signedIn: false, name: "", staff: false });
  assert.deepEqual(await (await request("/api/visa-draft")).json(), { model: null, baseline: true });
  assert.equal((await request("/dev/outbox")).status, 404);
  assert.equal((await request("/api/checkout/webhook", "POST")).status, 404);
  for (const guide of destinations) assert.equal((await request("/audio/" + guide.id + ".mp3")).status, 404);
  const ambience = await request("/audio/tide.mp3");
  assert.equal(ambience.status, 200);
  await ambience.body.cancel();
  console.log("Built preview serves discovery with accounts, test outbox, payment webhook and model disabled.");
} finally {
  server.closeAllConnections();
  server.close();
  await app.close();
}
