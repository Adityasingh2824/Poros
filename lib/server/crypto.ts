import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const token = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

// AES-256-GCM for small secrets such as staff authenticator keys.
export function seal(plain: string, key: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}
export function open(sealed: string, key: Buffer) {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1") throw new Error("Unknown secret format");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}

// RFC 6238 time-based codes (SHA-1, 30 seconds, 6 digits), as used by
// standard authenticator apps.
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Decode(s: string) {
  let bits = "";
  for (const ch of s.replace(/=+$/, "").toUpperCase()) {
    const i = alphabet.indexOf(ch);
    if (i < 0) throw new Error("Invalid base32");
    bits += i.toString(2).padStart(5, "0");
  }
  const out: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
export function base32Secret() {
  const bytes = randomBytes(20);
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  return bits.match(/.{1,5}/g)!.map((x) => alphabet[parseInt(x.padEnd(5, "0"), 2)]).join("");
}
export function hotp(secret: string, counter: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return n.toString().padStart(6, "0");
}
export const step = (ms = Date.now()) => Math.floor(ms / 30000);
export function totp(secret: string, ms = Date.now()) {
  return hotp(secret, step(ms));
}
// Returns the matching time step, allowing one step of clock drift.
export function checkTotp(secret: string, code: string, ms = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  for (const d of [0, -1, 1]) {
    const s = step(ms) + d;
    const a = Buffer.from(hotp(secret, s));
    if (timingSafeEqual(a, Buffer.from(code))) return s;
  }
  return null;
}
