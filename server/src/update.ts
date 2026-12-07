import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { requireSession } from "./auth.ts";
import type { Config } from "./config.ts";

/**
 * "Updates" in Settings. The app container cannot rebuild itself (it is read-only and has no
 * Docker access), so it leaves a request file for the separate updater container and reads the
 * status file the updater writes. The app never talks to GitHub and runs no commands itself.
 */

const HEARTBEAT_MAX_AGE_MS = 20_000;
const BUSY = new Set(["checking", "updating"]);

interface UpdateStatus {
  state: string;
  detail?: string;
  at?: string;
  current?: string;
  latest?: string;
  behind?: number;
  commits?: string[];
}

export function registerUpdateRoutes(app: FastifyInstance, config: Config) {
  const file = (name: string) => path.join(config.updatesDir, name);

  const updaterAlive = () => {
    try {
      return Date.now() - statSync(file("heartbeat")).mtimeMs < HEARTBEAT_MAX_AGE_MS;
    } catch {
      return false;
    }
  };

  const readStatus = (): UpdateStatus | null => {
    try {
      const raw = JSON.parse(readFileSync(file("status.json"), "utf8")) as UpdateStatus;
      return typeof raw.state === "string" ? raw : null;
    } catch {
      return null;
    }
  };

  // Atomic write, so the updater never reads half a file.
  const writeAtomic = (name: string, content: string) => {
    const tmp = file(`.${name}.${process.pid}`);
    writeFileSync(tmp, content, { mode: 0o660 });
    renameSync(tmp, file(name));
  };

  app.get("/api/system", async (req, reply) => {
    if (!requireSession(req, reply)) return;
    return { updater: updaterAlive(), status: readStatus() };
  });

  for (const action of ["check", "update"] as const) {
    app.post(`/api/system/${action}`, { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
      const s = requireSession(req, reply);
      if (!s) return;
      if (!s.isAdmin) return reply.code(403).send({ error: "forbidden", message: "Only the admin can do this" });
      if (!updaterAlive()) {
        return reply.code(503).send({
          error: "updater_unavailable",
          message: "The updater is not running. Update by hand instead (see the setup guide).",
        });
      }
      const current = readStatus();
      if (current && BUSY.has(current.state)) {
        return reply.code(409).send({ error: "busy", message: "An update step is already running" });
      }
      mkdirSync(config.updatesDir, { recursive: true });
      // Show progress straight away; the updater overwrites this as soon as it picks the request up.
      writeAtomic(
        "status.json",
        JSON.stringify({ state: action === "check" ? "checking" : "updating", detail: "Waiting for the updater", at: new Date().toISOString() }),
      );
      writeAtomic("request", action);
      return reply.code(202).send({ ok: true });
    });
  }
}
