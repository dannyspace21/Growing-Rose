import { readFileSync } from "node:fs";
import path from "node:path";

export interface Config {
  /** Full origin users open, e.g. https://growing-rose.example-tailnet.ts.net */
  publicOrigin: string;
  /** WebAuthn relying-party ID: the origin's host name. */
  rpId: string;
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

/** Reads a 32-byte key, base64-encoded, from a file (Docker secret) or an env var. */
export function loadKey(name: string, file: string | undefined, inline: string | undefined): Buffer {
  const raw = file ? readFileSync(file, "utf8").trim() : inline?.trim();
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
  const publicOrigin = env.PUBLIC_ORIGIN;
  if (!publicOrigin) {
    throw new Error("PUBLIC_ORIGIN is not set, e.g. https://growing-rose.your-tailnet.ts.net");
  }
  const url = new URL(publicOrigin);
  if (url.protocol !== "https:" && url.hostname !== "localhost") {
    throw new Error("PUBLIC_ORIGIN must use https (http is only allowed for localhost testing).");
  }
  const dataKey = loadKey("DATA_KEY", env.DATA_KEY_FILE, env.DATA_KEY);
  const backupKey = loadKey("BACKUP_KEY", env.BACKUP_KEY_FILE, env.BACKUP_KEY);
  if (dataKey.equals(backupKey)) throw new Error("DATA_KEY and BACKUP_KEY must be different keys.");
  const dataDir = env.DATA_DIR ?? "/data";
  return {
    publicOrigin: url.origin,
    rpId: url.hostname,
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
