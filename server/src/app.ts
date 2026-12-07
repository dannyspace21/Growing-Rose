import { existsSync } from "node:fs";
import Fastify, { LogController, type FastifyInstance, type FastifyServerOptions } from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { z } from "zod";
import { AuthStore, registerAuthRoutes, requireSession, SESSION_COOKIE } from "./auth.ts";
import type { Config } from "./config.ts";
import { schemaVersion, type DB } from "./db.ts";
import { KINDS, RecordError, RecordId, RecordStore } from "./records.ts";
import { registerUpdateRoutes } from "./update.ts";

export const EXPORT_FORMAT = "growing-rose-export";
export const EXPORT_VERSION = 1;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
    "font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
};

/**
 * Cross-site request protection. With a configured address, the request must come from it.
 * Otherwise it must come from the same host the browser asked for.
 */
export function originAllowed(
  origin: string | undefined,
  host: string | undefined,
  publicOrigin: string | null,
  forwardedHost?: string,
): boolean {
  if (!origin) return false;
  if (publicOrigin) return origin === publicOrigin;
  try {
    // Behind a reverse proxy the address people type may arrive as X-Forwarded-Host.
    const h = new URL(origin).host;
    return (!!host && h === host) || (!!forwardedHost && h === forwardedHost.split(",")[0]!.trim());
  } catch {
    return false;
  }
}

export interface AppOptions {
  /** Pass a logger stream in tests; defaults to stdout JSON logs. */
  logger?: FastifyServerOptions["logger"];
}

/**
 * Builds the HTTP app. Logging is deliberately minimal: method, route pattern,
 * status and duration only. No URLs with parameters, no bodies, no health data.
 */
export async function buildApp(config: Config, db: DB, options: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? { level: "info" },
    logController: new LogController({ disableRequestLogging: true }),
    trustProxy: true,
    bodyLimit: 64 * 1024,
  });

  const auth = new AuthStore(db, config);
  const records = new RecordStore(db, config.dataKey);

  // Accept an empty body on JSON requests (e.g. a DELETE or POST with nothing to send).
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    if (body === "" || body === undefined) return done(null, undefined);
    try {
      done(null, JSON.parse(body as string));
    } catch {
      const err = new Error("Invalid JSON") as Error & { statusCode: number };
      err.statusCode = 400;
      done(err, undefined);
    }
  });

  await app.register(cookie);
  await app.register(rateLimit, { max: 300, timeWindow: "1 minute" });

  app.decorateRequest("session", null);

  app.addHook("onRequest", async (req, reply) => {
    // Cross-site request protection: unsafe API calls must come from our own origin.
    if (req.url.startsWith("/api/") && !SAFE_METHODS.has(req.method)) {
      if (!originAllowed(req.headers.origin, req.headers.host, config.publicOrigin, req.headers["x-forwarded-host"] as string | undefined)) {
        return reply.code(403).send({ error: "bad_origin", message: "Request blocked" });
      }
    }
    const token = req.cookies[SESSION_COOKIE];
    req.session = token ? auth.sessionFromToken(token) : null;
    // No-login mode: until a passkey is set up, the household's single account is used automatically.
    if (!req.session && req.url.startsWith("/api/")) req.session = auth.openSession();
  });

  app.addHook("onSend", async (req, reply, payload) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) reply.header(k, v);
    if (config.publicOrigin ? config.publicOrigin.startsWith("https:") : req.protocol === "https") {
      reply.header("Strict-Transport-Security", "max-age=31536000");
    }
    if (req.url.startsWith("/api/")) reply.header("Cache-Control", "no-store");
    return payload;
  });

  app.addHook("onResponse", async (req, reply) => {
    req.log.info(
      { method: req.method, route: req.routeOptions.url ?? "unmatched", status: reply.statusCode, ms: Math.round(reply.elapsedTime) },
      "request",
    );
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof RecordError) {
      return reply.code(err.status).send({ error: err.code, message: err.message, current: err.current });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error({ route: req.routeOptions.url, code: (err as { code?: string }).code }, "server error");
    return reply.code(status).send({ error: status >= 500 ? "server_error" : "bad_request", message: status >= 500 ? "Something went wrong" : "Bad request" });
  });

  app.get("/healthz", async () => ({ ok: true }));

  registerAuthRoutes(app, db, config, auth);
  registerUpdateRoutes(app, config);

  // ---- health data ----
  app.get<{ Querystring: { since?: string } }>("/api/records", async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const since = Number(req.query.since ?? 0);
    if (!Number.isInteger(since) || since < 0) return reply.code(400).send({ error: "invalid" });
    return records.changes(s.accountId, since);
  });

  const PutBody = z.object({
    kind: z.enum(KINDS as [string, ...string[]]),
    data: z.unknown(),
    baseUpdatedAt: z.string().nullable().optional(),
  });

  app.put<{ Params: { id: string } }>("/api/records/:id", async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const id = RecordId.safeParse(req.params.id);
    const body = PutBody.safeParse(req.body);
    if (!id.success || !body.success) return reply.code(400).send({ error: "invalid", message: "Invalid request" });
    return records.put(s.accountId, id.data, body.data.kind as (typeof KINDS)[number], body.data.data, body.data.baseUpdatedAt);
  });

  app.delete<{ Params: { id: string } }>("/api/records/:id", async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const id = RecordId.safeParse(req.params.id);
    const body = z.object({ baseUpdatedAt: z.string().nullable().optional() }).safeParse(req.body ?? {});
    if (!id.success || !body.success) return reply.code(400).send({ error: "invalid" });
    return records.remove(s.accountId, id.data, body.data.baseUpdatedAt);
  });

  // ---- export everything the account owns ----
  app.get("/api/export", async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const acct = db.prepare("SELECT handle, created_at FROM accounts WHERE id = ?").get(s.accountId) as {
      handle: string;
      created_at: string;
    };
    const live = records.changes(s.accountId, 0).records.filter((r) => !r.deletedAt);
    reply.header("Content-Disposition", 'attachment; filename="growing-rose-export.json"');
    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      schemaVersion: schemaVersion(db),
      exportedAt: new Date().toISOString(),
      account: { handle: acct.handle, createdAt: acct.created_at },
      records: live.map((r) => ({ id: r.id, kind: r.kind, updatedAt: r.updatedAt, data: r.data })),
    };
  });

  // ---- permanently delete the account and all of its data ----
  app.delete("/api/account", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const body = z.object({ confirmHandle: z.string() }).safeParse(req.body);
    // With no sign-in there is no account name to type, so the person types "delete".
    const expected = s.open ? "delete" : s.handle;
    if (!body.success || body.data.confirmHandle.trim().toLowerCase() !== expected.toLowerCase()) {
      return reply.code(400).send({
        error: "confirm_mismatch",
        message: s.open ? 'Type "delete" to confirm' : "Type your account name to confirm",
      });
    }
    db.transaction(() => {
      // Foreign keys cascade to credentials, sessions, recovery codes and records.
      db.prepare("DELETE FROM accounts WHERE id = ?").run(s.accountId);
    })();
    // secure_delete zeroes freed pages; checkpointing moves that into the main file and
    // truncates the write-ahead log, so the deleted rows do not linger on disk.
    db.pragma("wal_checkpoint(TRUNCATE)");
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return {
      ok: true,
      backupNotice: `Your data is removed now. Encrypted backups that contain it expire within ${config.backupRetentionDays} days.`,
    };
  });

  // ---- the web app ----
  if (config.webDir && existsSync(config.webDir)) {
    await app.register(fastifyStatic, { root: config.webDir, wildcard: false, index: ["index.html"] });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === "GET" && !req.url.startsWith("/api/")) return reply.sendFile("index.html");
      return reply.code(404).send({ error: "not_found" });
    });
  }

  return app;
}
