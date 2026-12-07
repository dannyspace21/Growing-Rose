import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";

export interface Config {
  /**
   * Full origin users open, e.g. https://growing-rose.example-tailnet.ts.net.
   * Null when not configured: the server then accepts requests from whatever
   * address it is opened at (same-origin only).
   */
  publicOrigin: string | null;
  /** WebAuthn relying-party ID: the origin's host name. Null when publicOrigin is not set. */
  rpId: string | null;
  /**
   * False (default): no sign-in is needed until the owner turns on passkey protection in Settings.
   * True: the first visit must create a passkey account (for servers reachable by others).
   */
  requireLogin: boolean;
  /** Where automatically generated keys are kept (a separate volume from the data and the backups). */
  keyDir: string;
  /** Shared folder where the app and the updater container leave each other requests and status. */
  updatesDir: string;
  rpName: string;
  port: number;
  host: string;
  dataDir: string;
  backupDir: string;
  dataKey: Buffer;
  backupKey: Buffer;
  backupRetentionDays: number;
  /** Hours between automatic backups; 0 turns them off. */
  backupIntervalHours: number;
  sessionDays: number;
  /** Directory with the built web app, or null to serve the API only. */
  webDir: string | null;
}

/**
 * Finds a 32-byte key, base64-encoded: from a file (Docker secret), an environment
 * variable, or, if neither is given, a key file in keyDir that is created on first
 * start. Keeping generated keys in their own folder means a copy of the data or
 * backups alone cannot be read.
 */
export function loadKey(
  name: string,
  file: string | undefined,
  inline: string | undefined,
  generated?: { dir: string; fileName: string },
): Buffer {
  let raw = file ? readFileSync(file, "utf8").trim() : inline?.trim();
  if (!raw && generated) {
    const target = path.join(generated.dir, generated.fileName);
    if (!existsSync(target)) {
      try {
        mkdirSync(generated.dir, { recursive: true });
        writeFileSync(target, randomBytes(32).toString("base64") + "\n", { mode: 0o600, flag: "wx" });
        chmodSync(target, 0o600);
        console.log(`Created a new ${name} in ${target}. Keep a copy of it somewhere safe (see the setup guide).`);
      } catch (err) {
        throw new Error(`Could not create ${name} in ${generated.dir}: ${(err as Error).message}`);
      }
    }
    raw = readFileSync(target, "utf8").trim();
  }
  if (!raw) {
    throw new Error(
      `${name} is not set. Provide ${name}_FILE (a Docker secret) or ${name}. ` +
        "Generate one with: node server/dist/cli.js gen-key",
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error(`${name} must be 32 bytes, base64-encoded.`);
  return key;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  let url: URL | null = null;
  if (env.PUBLIC_ORIGIN) {
    url = new URL(env.PUBLIC_ORIGIN);
    if (url.protocol !== "https:" && url.hostname !== "localhost") {
      throw new Error("PUBLIC_ORIGIN must use https (http is only allowed for localhost testing).");
    }
  }
  const keyDir = env.KEY_DIR ?? "/keys";
  const dataKey = loadKey("DATA_KEY", env.DATA_KEY_FILE, env.DATA_KEY, { dir: keyDir, fileName: "data_key" });
  const backupKey = loadKey("BACKUP_KEY", env.BACKUP_KEY_FILE, env.BACKUP_KEY, { dir: keyDir, fileName: "backup_key" });
  if (dataKey.equals(backupKey)) throw new Error("DATA_KEY and BACKUP_KEY must be different keys.");
  const dataDir = env.DATA_DIR ?? "/data";
  return {
    publicOrigin: url ? url.origin : null,
    rpId: url ? url.hostname : null,
    requireLogin: env.REQUIRE_LOGIN === "true",
    keyDir,
    updatesDir: env.UPDATES_DIR ?? "/updates",
    rpName: "Growing Rose",
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? "0.0.0.0",
    dataDir,
    backupDir: env.BACKUP_DIR ?? "/backups",
    dataKey,
    backupKey,
    backupRetentionDays: Number(env.BACKUP_RETENTION_DAYS ?? 30),
    backupIntervalHours: Number(env.BACKUP_INTERVAL_HOURS ?? 24),
    sessionDays: Number(env.SESSION_DAYS ?? 30),
    webDir: env.WEB_DIR === "" ? null : (env.WEB_DIR ?? path.resolve(import.meta.dirname, "../../web/dist")),
  };
}
