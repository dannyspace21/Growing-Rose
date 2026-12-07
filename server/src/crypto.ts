import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * AES-256-GCM envelope: [version 1 byte][iv 12][tag 16][ciphertext].
 * Associated data binds a ciphertext to its row (account, kind, id), so an
 * encrypted payload copied into another account's row fails to decrypt.
 */
const VERSION = 1;

export function encrypt(key: Buffer, plaintext: Buffer, aad: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const body = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}

export function decrypt(key: Buffer, envelope: Buffer, aad: string): Buffer {
  if (envelope.length < 29 || envelope[0] !== VERSION) throw new Error("Unsupported ciphertext");
  const iv = envelope.subarray(1, 13);
  const tag = envelope.subarray(13, 29);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(envelope.subarray(29)), decipher.final()]);
}

export function encryptJson(key: Buffer, value: unknown, aad: string): Buffer {
  return encrypt(key, Buffer.from(JSON.stringify(value), "utf8"), aad);
}

export function decryptJson<T>(key: Buffer, envelope: Buffer, aad: string): T {
  return JSON.parse(decrypt(key, envelope, aad).toString("utf8")) as T;
}

/** Random token, URL-safe. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** SHA-256 for high-entropy secrets (session tokens, recovery codes, invites). */
export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Human-friendly one-time code, e.g. "7KQ3-MZ8P-W2RD". No ambiguous characters. */
export function humanCode(groups = 3): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const out: string[] = [];
  for (let g = 0; g < groups; g++) {
    let s = "";
    for (const b of randomBytes(4)) s += alphabet[b % alphabet.length];
    out.push(s);
  }
  return out.join("-");
}

/** Normalises user-typed codes: upper case, no spaces, dashes kept between groups. */
export function normaliseCode(input: string): string {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return compact.match(/.{1,4}/g)?.join("-") ?? "";
}
