import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.ts";
import { AuthStore, SESSION_COOKIE } from "../src/auth.ts";
import type { Config } from "../src/config.ts";
import { migrate, openDatabase, type DB } from "../src/db.ts";

export const ORIGIN = "https://rose.test.example";

export interface Harness {
  app: FastifyInstance;
  db: DB;
  config: Config;
  logs: string[];
  dir: string;
  /** Creates an account directly (bypassing passkey ceremony) and returns a session cookie header. */
  account(handle: string, isAdmin?: boolean): { id: string; cookie: string; handle: string };
  close(): Promise<void>;
}

export async function harness(overrides: Partial<Config> = {}): Promise<Harness> {
  const dir = mkdtempSync(path.join(tmpdir(), "gr-test-"));
  const config: Config = {
    publicOrigin: ORIGIN,
    rpId: new URL(ORIGIN).hostname,
    rpName: "Growing Rose",
    requireLogin: true,
    keyDir: dir,
    updatesDir: path.join(dir, "updates"),
    port: 0,
    host: "127.0.0.1",
    dataDir: dir,
    backupDir: path.join(dir, "backups"),
    dataKey: randomBytes(32),
    backupKey: randomBytes(32),
    backupRetentionDays: 30,
    backupIntervalHours: 0,
    sessionDays: 30,
    webDir: null,
    ...overrides,
  };
  const db = openDatabase(path.join(dir, "growing-rose.db"));
  migrate(db);
  const logs: string[] = [];
  const app = await buildApp(config, db, {
    logger: { level: "info", stream: { write: (m: string) => void logs.push(m) } },
  });
  const store = new AuthStore(db, config);
  return {
    app,
    db,
    config,
    logs,
    dir,
    account(handle, isAdmin = false) {
      const id = randomUUID();
      db.prepare("INSERT INTO accounts (id, handle, is_admin, created_at) VALUES (?, ?, ?, ?)").run(
        id,
        handle,
        isAdmin ? 1 : 0,
        new Date().toISOString(),
      );
      return { id, handle, cookie: `${SESSION_COOKIE}=${store.createSession(id)}` };
    },
    async close() {
      await app.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Headers for a same-origin, signed-in browser request. */
export function as(cookie: string) {
  return { cookie, origin: ORIGIN, "content-type": "application/json" };
}
