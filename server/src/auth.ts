import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { z } from "zod";
import type { Config } from "./config.ts";
import { hashSecret, humanCode, normaliseCode, randomToken } from "./crypto.ts";
import type { DB } from "./db.ts";

export const SESSION_COOKIE = "gr_session";
const CHALLENGE_TTL_MS = 5 * 60_000;
const INVITE_TTL_DAYS = 7;
const RECOVERY_CODE_COUNT = 10;

export interface Session {
  id: string;
  accountId: string;
  handle: string;
  isAdmin: boolean;
  mustAddPasskey: boolean;
  /** True for the automatic session used while no sign-in is set up. */
  open?: boolean;
}

declare module "fastify" {
  interface FastifyRequest {
    session: Session | null;
  }
}

const Handle = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters")
  .max(32, "Use at most 32 characters")
  .regex(/^[A-Za-z0-9_.-]+$/, "Use letters, numbers, dot, dash or underscore");

const nowIso = () => new Date().toISOString();

export class AuthStore {
  constructor(
    private readonly db: DB,
    private readonly config: Config,
  ) {}

  accountCount(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM accounts").get() as { n: number }).n;
  }

  /**
   * No-login mode. While there is exactly one account and it has no passkey, every
   * request acts as that account. The account is created on first use. As soon as
   * a passkey is added (or a second account exists) this returns null and sign-in
   * is required. Never active when REQUIRE_LOGIN=true.
   */
  openSession(): Session | null {
    if (this.config.requireLogin) return null;
    const count = this.accountCount();
    if (count === 0) {
      this.db
        .prepare("INSERT INTO accounts (id, handle, is_admin, created_at) VALUES (?, ?, 1, ?)")
        .run(randomUUID(), "me", nowIso());
    } else if (count !== 1) {
      return null;
    }
    const row = this.db
      .prepare("SELECT a.id, a.handle FROM accounts a WHERE NOT EXISTS (SELECT 1 FROM credentials c WHERE c.account_id = a.id)")
      .get() as { id: string; handle: string } | undefined;
    if (!row) return null;
    return { id: "open", accountId: row.id, handle: row.handle, isAdmin: true, mustAddPasskey: false, open: true };
  }

  // ---- challenges (single use, short-lived) ----
  saveChallenge(kind: string, challenge: string, data: unknown): string {
    const id = randomToken(16);
    this.db.prepare("DELETE FROM challenges WHERE expires_at < ?").run(nowIso());
    this.db
      .prepare("INSERT INTO challenges (id, kind, challenge, data, expires_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, kind, challenge, JSON.stringify(data ?? null), new Date(Date.now() + CHALLENGE_TTL_MS).toISOString());
    return id;
  }

  takeChallenge<T>(id: string, kind: string): { challenge: string; data: T } | null {
    const row = this.db
      .prepare("DELETE FROM challenges WHERE id = ? AND kind = ? AND expires_at >= ? RETURNING challenge, data")
      .get(id, kind, nowIso()) as { challenge: string; data: string } | undefined;
    return row ? { challenge: row.challenge, data: JSON.parse(row.data) as T } : null;
  }

  // ---- sessions ----
  createSession(accountId: string, mustAddPasskey = false): string {
    const token = randomToken(32);
    const now = new Date();
    const expires = new Date(now.getTime() + this.config.sessionDays * 86_400_000);
    this.db
      .prepare(
        "INSERT INTO sessions (id, token_hash, account_id, created_at, last_seen_at, expires_at, must_add_passkey) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(randomUUID(), hashSecret(token), accountId, now.toISOString(), now.toISOString(), expires.toISOString(), mustAddPasskey ? 1 : 0);
    return token;
  }

  sessionFromToken(token: string): Session | null {
    const row = this.db
      .prepare(
        `SELECT s.id, s.account_id, s.last_seen_at, s.must_add_passkey, a.handle, a.is_admin
         FROM sessions s JOIN accounts a ON a.id = s.account_id
         WHERE s.token_hash = ? AND s.expires_at > ?`,
      )
      .get(hashSecret(token), nowIso()) as
      | { id: string; account_id: string; last_seen_at: string; must_add_passkey: number; handle: string; is_admin: number }
      | undefined;
    if (!row) return null;
    if (Date.now() - Date.parse(row.last_seen_at) > 3_600_000) {
      this.db.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?").run(nowIso(), row.id);
    }
    return {
      id: row.id,
      accountId: row.account_id,
      handle: row.handle,
      isAdmin: row.is_admin === 1,
      mustAddPasskey: row.must_add_passkey === 1,
    };
  }

  // ---- recovery codes ----
  replaceRecoveryCodes(accountId: string): string[] {
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => humanCode(3));
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM recovery_codes WHERE account_id = ?").run(accountId);
      const ins = this.db.prepare("INSERT INTO recovery_codes (account_id, code_hash) VALUES (?, ?)");
      for (const c of codes) ins.run(accountId, hashSecret(c));
    })();
    return codes;
  }

  useRecoveryCode(handle: string, code: string): string | null {
    return this.db.transaction(() => {
      const acct = this.db.prepare("SELECT id FROM accounts WHERE handle = ?").get(handle) as { id: string } | undefined;
      if (!acct) return null;
      const res = this.db
        .prepare("UPDATE recovery_codes SET used_at = ? WHERE account_id = ? AND code_hash = ? AND used_at IS NULL")
        .run(nowIso(), acct.id, hashSecret(normaliseCode(code)));
      return res.changes === 1 ? acct.id : null;
    })();
  }

  // ---- invites ----
  createInvite(createdBy: string): { code: string; expiresAt: string } {
    const code = humanCode(3);
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000).toISOString();
    this.db
      .prepare("INSERT INTO invites (code_hash, created_by, created_at, expires_at) VALUES (?, ?, ?, ?)")
      .run(hashSecret(code), createdBy, nowIso(), expiresAt);
    return { code, expiresAt };
  }

  inviteValid(codeHash: string): boolean {
    return !!this.db
      .prepare("SELECT 1 FROM invites WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?")
      .get(codeHash, nowIso());
  }

  // ---- credentials ----
  credentialsFor(accountId: string) {
    return this.db
      .prepare("SELECT id, transports, created_at, last_used_at FROM credentials WHERE account_id = ? ORDER BY created_at")
      .all(accountId) as { id: string; transports: string | null; created_at: string; last_used_at: string | null }[];
  }

  addCredential(accountId: string, cred: { id: string; publicKey: Uint8Array; counter: number; transports?: string[] }) {
    this.db
      .prepare("INSERT INTO credentials (id, account_id, public_key, counter, transports, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(cred.id, accountId, Buffer.from(cred.publicKey), cred.counter, JSON.stringify(cred.transports ?? []), nowIso());
  }
}

function isSecureRequest(req: FastifyRequest, config: Config): boolean {
  return config.publicOrigin ? config.publicOrigin.startsWith("https:") : req.protocol === "https";
}

/** Passkeys need HTTPS (or localhost). Without a configured address, use the address the browser used. */
function relyingParty(req: FastifyRequest, reply: FastifyReply, config: Config) {
  if (config.publicOrigin && config.rpId) return { rpID: config.rpId, expectedOrigin: config.publicOrigin };
  const raw = req.headers.origin;
  try {
    const u = new URL(raw ?? "");
    if (u.protocol === "https:" || u.hostname === "localhost") return { rpID: u.hostname, expectedOrigin: u.origin };
  } catch {
    // fall through
  }
  void reply.code(400).send({
    error: "https_required",
    message: "Passkeys need a secure (HTTPS) address. See the setup guide for the Tailscale option.",
  });
  return null;
}

function setSessionCookie(reply: FastifyReply, req: FastifyRequest, config: Config, token: string) {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isSecureRequest(req, config),
    sameSite: "strict",
    path: "/",
    maxAge: config.sessionDays * 86_400,
  });
}

export function requireSession(req: FastifyRequest, reply: FastifyReply): Session | null {
  if (!req.session) {
    void reply.code(401).send({ error: "unauthenticated", message: "Please sign in" });
    return null;
  }
  return req.session;
}

export function registerAuthRoutes(app: FastifyInstance, db: DB, config: Config, store: AuthStore) {
  const authLimit = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };

  app.get("/api/auth/state", async (req) => {
    let canProtect = false;
    if (config.publicOrigin) canProtect = true;
    else {
      const host = (req.headers.host ?? "").split(":")[0];
      canProtect = req.protocol === "https" || host === "localhost";
    }
    return {
      setupRequired: store.accountCount() === 0,
      signedIn: !!req.session,
      /** No sign-in is set up: anyone who can reach this address can use the app. */
      open: !!req.session?.open,
      /** Whether this address is secure enough for passkeys (HTTPS, or localhost). */
      canProtect,
      account: req.session
        ? { handle: req.session.handle, isAdmin: req.session.isAdmin, mustAddPasskey: req.session.mustAddPasskey }
        : null,
    };
  });

  // --- registration: first account (becomes admin), or with an invite code ---
  app.post("/api/auth/register/options", authLimit, async (req, reply) => {
    const body = z.object({ handle: Handle, invite: z.string().optional() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid", message: body.error.issues[0]?.message });
    const rp = relyingParty(req, reply, config);
    if (!rp) return;
    const { handle } = body.data;
    const setup = store.accountCount() === 0;
    let inviteHash: string | null = null;
    if (!setup) {
      if (!body.data.invite) return reply.code(403).send({ error: "invite_required", message: "An invite code is needed" });
      inviteHash = hashSecret(normaliseCode(body.data.invite));
      if (!store.inviteValid(inviteHash)) {
        return reply.code(403).send({ error: "invite_invalid", message: "That invite code is not valid" });
      }
    }
    if (db.prepare("SELECT 1 FROM accounts WHERE handle = ?").get(handle)) {
      return reply.code(409).send({ error: "handle_taken", message: "That name is taken" });
    }
    const accountId = randomUUID();
    const options = await generateRegistrationOptions({
      rpName: config.rpName,
      rpID: rp.rpID,
      userName: handle,
      userID: new TextEncoder().encode(accountId),
      attestationType: "none",
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    const challengeId = store.saveChallenge("register", options.challenge, { handle, accountId, inviteHash, setup });
    return { challengeId, options };
  });

  app.post("/api/auth/register/verify", authLimit, async (req, reply) => {
    const body = z.object({ challengeId: z.string(), response: z.any() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    const rp = relyingParty(req, reply, config);
    if (!rp) return;
    const ch = store.takeChallenge<{ handle: string; accountId: string; inviteHash: string | null; setup: boolean }>(
      body.data.challengeId,
      "register",
    );
    if (!ch) return reply.code(400).send({ error: "expired", message: "Please try again" });
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body.data.response as RegistrationResponseJSON,
        expectedChallenge: ch.challenge,
        expectedOrigin: rp.expectedOrigin,
        expectedRPID: rp.rpID,
        requireUserVerification: true,
      });
    } catch {
      return reply.code(400).send({ error: "verification_failed", message: "The passkey could not be verified" });
    }
    if (!verification.verified) return reply.code(400).send({ error: "verification_failed" });
    const { credential } = verification.registrationInfo;
    const { handle, accountId, inviteHash, setup } = ch.data;

    const result = db.transaction(() => {
      if (setup && store.accountCount() !== 0) return { error: "setup_done" as const };
      if (!setup && inviteHash) {
        const used = db
          .prepare("UPDATE invites SET used_at = ? WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?")
          .run(nowIso(), inviteHash, nowIso());
        if (used.changes !== 1) return { error: "invite_invalid" as const };
      }
      if (db.prepare("SELECT 1 FROM accounts WHERE handle = ?").get(handle)) return { error: "handle_taken" as const };
      db.prepare("INSERT INTO accounts (id, handle, is_admin, created_at) VALUES (?, ?, ?, ?)").run(
        accountId,
        handle,
        setup ? 1 : 0,
        nowIso(),
      );
      store.addCredential(accountId, credential);
      return { ok: true as const };
    })();
    if ("error" in result) return reply.code(409).send({ error: result.error });

    const recoveryCodes = store.replaceRecoveryCodes(accountId);
    setSessionCookie(reply, req, config, store.createSession(accountId));
    return { recoveryCodes };
  });

  // --- sign in with a passkey (discoverable credential, no user name needed) ---
  app.post("/api/auth/login/options", authLimit, async (req, reply) => {
    const rp = relyingParty(req, reply, config);
    if (!rp) return;
    const options = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: "required" });
    const challengeId = store.saveChallenge("login", options.challenge, null);
    return { challengeId, options };
  });

  app.post("/api/auth/login/verify", authLimit, async (req, reply) => {
    const body = z.object({ challengeId: z.string(), response: z.any() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    const rp = relyingParty(req, reply, config);
    if (!rp) return;
    const ch = store.takeChallenge(body.data.challengeId, "login");
    if (!ch) return reply.code(400).send({ error: "expired", message: "Please try again" });
    const response = body.data.response as AuthenticationResponseJSON;
    const cred = db
      .prepare("SELECT id, account_id, public_key, counter, transports FROM credentials WHERE id = ?")
      .get(String(response?.id ?? "")) as
      | { id: string; account_id: string; public_key: Buffer; counter: number; transports: string | null }
      | undefined;
    if (!cred) return reply.code(401).send({ error: "unknown_passkey", message: "This passkey is not registered here" });
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: ch.challenge,
        expectedOrigin: rp.expectedOrigin,
        expectedRPID: rp.rpID,
        requireUserVerification: true,
        credential: {
          id: cred.id,
          publicKey: new Uint8Array(cred.public_key),
          counter: cred.counter,
          transports: JSON.parse(cred.transports ?? "[]") as AuthenticatorTransportFuture[],
        },
      });
    } catch {
      return reply.code(401).send({ error: "verification_failed", message: "Sign-in could not be verified" });
    }
    if (!verification.verified) return reply.code(401).send({ error: "verification_failed" });
    db.prepare("UPDATE credentials SET counter = ?, last_used_at = ? WHERE id = ?").run(
      verification.authenticationInfo.newCounter,
      nowIso(),
      cred.id,
    );
    setSessionCookie(reply, req, config, store.createSession(cred.account_id));
    return { ok: true };
  });

  // --- recovery code: signs in, then the app asks the user to add a new passkey ---
  app.post("/api/auth/recover", { config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } }, async (req, reply) => {
    const body = z.object({ handle: z.string().max(64), code: z.string().max(64) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    const accountId = store.useRecoveryCode(body.data.handle.trim(), body.data.code);
    if (!accountId) return reply.code(401).send({ error: "invalid_code", message: "Name or recovery code not recognised" });
    setSessionCookie(reply, req, config, store.createSession(accountId, true));
    return { ok: true, mustAddPasskey: true };
  });

  app.post("/api/auth/logout", async (req, reply) => {
    if (req.session) db.prepare("DELETE FROM sessions WHERE id = ?").run(req.session.id);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  // --- passkeys for the signed-in account ---
  app.get("/api/account/passkeys", async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    return {
      passkeys: store.credentialsFor(s.accountId).map((c, i) => ({
        id: c.id,
        label: `Passkey ${i + 1}`,
        createdAt: c.created_at,
        lastUsedAt: c.last_used_at,
      })),
    };
  });

  app.post("/api/account/passkeys/options", authLimit, async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const rp = relyingParty(req, reply, config);
    if (!rp) return;
    const options = await generateRegistrationOptions({
      rpName: config.rpName,
      rpID: rp.rpID,
      userName: s.handle,
      userID: new TextEncoder().encode(s.accountId),
      attestationType: "none",
      excludeCredentials: store.credentialsFor(s.accountId).map((c) => ({
        id: c.id,
        transports: JSON.parse(c.transports ?? "[]") as AuthenticatorTransportFuture[],
      })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    const challengeId = store.saveChallenge("add_passkey", options.challenge, { accountId: s.accountId });
    return { challengeId, options };
  });

  app.post("/api/account/passkeys/verify", authLimit, async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const body = z.object({ challengeId: z.string(), response: z.any() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid" });
    const rp = relyingParty(req, reply, config);
    if (!rp) return;
    const ch = store.takeChallenge<{ accountId: string }>(body.data.challengeId, "add_passkey");
    if (!ch || ch.data.accountId !== s.accountId) return reply.code(400).send({ error: "expired" });
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body.data.response as RegistrationResponseJSON,
        expectedChallenge: ch.challenge,
        expectedOrigin: rp.expectedOrigin,
        expectedRPID: rp.rpID,
        requireUserVerification: true,
      });
    } catch {
      return reply.code(400).send({ error: "verification_failed" });
    }
    if (!verification.verified) return reply.code(400).send({ error: "verification_failed" });
    store.addCredential(s.accountId, verification.registrationInfo.credential);
    db.prepare("UPDATE sessions SET must_add_passkey = 0 WHERE account_id = ?").run(s.accountId);
    if (s.open) {
      // The first passkey ends no-login mode. Keep this device signed in and hand out recovery codes.
      setSessionCookie(reply, req, config, store.createSession(s.accountId));
      return { ok: true, recoveryCodes: store.replaceRecoveryCodes(s.accountId) };
    }
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/api/account/passkeys/:id", async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const creds = store.credentialsFor(s.accountId);
    if (!creds.some((c) => c.id === req.params.id)) return reply.code(404).send({ error: "not_found" });
    if (creds.length <= 1) {
      return reply.code(400).send({ error: "last_passkey", message: "Add another passkey before removing this one" });
    }
    db.prepare("DELETE FROM credentials WHERE id = ? AND account_id = ?").run(req.params.id, s.accountId);
    return { ok: true };
  });

  app.post("/api/account/recovery-codes", authLimit, async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    return { recoveryCodes: store.replaceRecoveryCodes(s.accountId) };
  });

  // --- sessions ---
  app.get("/api/account/sessions", async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const rows = db
      .prepare("SELECT id, created_at, last_seen_at FROM sessions WHERE account_id = ? AND expires_at > ? ORDER BY last_seen_at DESC")
      .all(s.accountId, nowIso()) as { id: string; created_at: string; last_seen_at: string }[];
    return {
      sessions: rows.map((r) => ({ id: r.id, createdAt: r.created_at, lastSeenAt: r.last_seen_at, current: r.id === s.id })),
    };
  });

  app.delete<{ Params: { id: string } }>("/api/account/sessions/:id", async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    const res = db.prepare("DELETE FROM sessions WHERE id = ? AND account_id = ?").run(req.params.id, s.accountId);
    if (res.changes === 0) return reply.code(404).send({ error: "not_found" });
    if (req.params.id === s.id) reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  // --- invites (admin only) ---
  app.post("/api/admin/invites", authLimit, async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    if (!s.isAdmin) return reply.code(403).send({ error: "forbidden" });
    if (s.open) {
      return reply.code(403).send({ error: "sign_in_needed", message: "Turn on sign-in before inviting other people" });
    }
    return store.createInvite(s.accountId);
  });

  // --- turn sign-in off again (back to no-login mode). Only when this is the only account. ---
  app.delete("/api/account/protection", authLimit, async (req, reply) => {
    const s = requireSession(req, reply);
    if (!s) return;
    if (s.open) return { ok: true };
    if (store.accountCount() !== 1) {
      return reply.code(400).send({ error: "other_accounts", message: "Other accounts exist, so sign-in cannot be turned off" });
    }
    if (config.requireLogin) {
      return reply.code(400).send({ error: "login_required", message: "This server is set to always require sign-in" });
    }
    db.transaction(() => {
      db.prepare("DELETE FROM credentials WHERE account_id = ?").run(s.accountId);
      db.prepare("DELETE FROM recovery_codes WHERE account_id = ?").run(s.accountId);
      db.prepare("DELETE FROM sessions WHERE account_id = ?").run(s.accountId);
    })();
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });
}
