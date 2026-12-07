import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AuthStore } from "../src/auth.ts";
import { RecordStore } from "../src/records.ts";
import { as, harness, ORIGIN, type Harness } from "./helpers.ts";

let h: Harness;
beforeEach(async () => {
  h = await harness();
});
afterEach(async () => {
  await h.close();
});

async function put(cookie: string, id: string, kind: string, data: unknown, baseUpdatedAt?: string | null) {
  return h.app.inject({
    method: "PUT",
    url: `/api/records/${id}`,
    headers: as(cookie),
    payload: { kind, data, baseUpdatedAt },
  });
}

describe("basics", () => {
  it("serves a health check with security headers", async () => {
    const res = await h.app.inject({ method: "GET", url: "/healthz" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["strict-transport-security"]).toBeDefined();
  });

  it("requires sign-in for health data", async () => {
    for (const url of ["/api/records", "/api/export", "/api/account/sessions"]) {
      const res = await h.app.inject({ method: "GET", url });
      expect(res.statusCode, url).toBe(401);
    }
  });

  it("rejects a forged or expired session token", async () => {
    const res = await h.app.inject({ method: "GET", url: "/api/records", headers: { cookie: "gr_session=not-a-real-token" } });
    expect(res.statusCode).toBe(401);
  });

  it("blocks state-changing requests from another origin or with no origin", async () => {
    const a = h.account("alex");
    const id = randomUUID();
    const payload = { kind: "period", data: { start: "2026-01-01", end: null } };
    const noOrigin = await h.app.inject({ method: "PUT", url: `/api/records/${id}`, headers: { cookie: a.cookie }, payload });
    expect(noOrigin.statusCode).toBe(403);
    const evil = await h.app.inject({
      method: "PUT",
      url: `/api/records/${id}`,
      headers: { cookie: a.cookie, origin: "https://evil.example" },
      payload,
    });
    expect(evil.statusCode).toBe(403);
    const ok = await h.app.inject({ method: "PUT", url: `/api/records/${id}`, headers: as(a.cookie), payload });
    expect(ok.statusCode).toBe(200);
  });
});

describe("records", () => {
  it("creates, updates with the last-seen version, and deletes with a tombstone", async () => {
    const a = h.account("alex");
    const id = randomUUID();
    const created = await put(a.cookie, id, "period", { start: "2026-01-01", end: null });
    expect(created.statusCode).toBe(200);
    const v1 = created.json().updatedAt as string;

    // Updating without the version we last saw is a conflict, never a silent overwrite.
    const blind = await put(a.cookie, id, "period", { start: "2026-01-01", end: "2026-01-05" });
    expect(blind.statusCode).toBe(409);
    expect(blind.json().current.data).toEqual({ start: "2026-01-01", end: null });

    await new Promise((r) => setTimeout(r, 2));
    const updated = await put(a.cookie, id, "period", { start: "2026-01-01", end: "2026-01-05" }, v1);
    expect(updated.statusCode).toBe(200);

    const del = await h.app.inject({
      method: "DELETE",
      url: `/api/records/${id}`,
      headers: as(a.cookie),
      payload: { baseUpdatedAt: updated.json().updatedAt },
    });
    expect(del.statusCode).toBe(200);

    const changes = (await h.app.inject({ method: "GET", url: "/api/records?since=0", headers: { cookie: a.cookie } })).json();
    expect(changes.records).toHaveLength(1);
    expect(changes.records[0]).toMatchObject({ id, deletedAt: expect.any(String), data: null });

    const later = (await h.app.inject({ method: "GET", url: `/api/records?since=${changes.cursor}`, headers: { cookie: a.cookie } })).json();
    expect(later.records).toHaveLength(0);
  });

  it("validates input", async () => {
    const a = h.account("alex");
    const bad = [
      ["period", { start: "2026-02-30", end: null }],
      ["period", { start: "2026-01-10", end: "2026-01-05" }],
      ["period", { start: "2026-01-01", end: null, extra: "not allowed" }],
      ["daylog", { date: "2026-01-01", flow: "torrential" }],
      ["daylog", { date: "2026-01-01", note: "x".repeat(2001) }],
      ["settings", { context: "pregnant" }],
    ] as const;
    for (const [kind, data] of bad) {
      const res = await put(a.cookie, kind === "settings" ? "settings" : randomUUID(), kind, data);
      expect(res.statusCode, JSON.stringify(data)).toBe(400);
    }
    const badId = await put(a.cookie, "not-a-uuid", "period", { start: "2026-01-01", end: null });
    expect(badId.statusCode).toBe(400);
  });

  it("rejects overlapping periods and duplicate day logs", async () => {
    const a = h.account("alex");
    expect((await put(a.cookie, randomUUID(), "period", { start: "2026-01-01", end: "2026-01-05" })).statusCode).toBe(200);
    const overlap = await put(a.cookie, randomUUID(), "period", { start: "2026-01-04", end: "2026-01-08" });
    expect(overlap.statusCode).toBe(400);
    expect(overlap.json().error).toBe("overlap");
    expect((await put(a.cookie, randomUUID(), "period", { start: "2026-01-06", end: null })).statusCode).toBe(200);

    expect((await put(a.cookie, randomUUID(), "daylog", { date: "2026-01-02", flow: "light" })).statusCode).toBe(200);
    expect((await put(a.cookie, randomUUID(), "daylog", { date: "2026-01-02", flow: "heavy" })).statusCode).toBe(400);
  });
});

describe("account isolation", () => {
  it("never shows, changes or deletes another account's records", async () => {
    const a = h.account("alex");
    const b = h.account("blair");
    const id = randomUUID();
    const created = await put(a.cookie, id, "daylog", { date: "2026-03-01", note: "private to alex" });
    expect(created.statusCode).toBe(200);

    const bView = (await h.app.inject({ method: "GET", url: "/api/records", headers: { cookie: b.cookie } })).json();
    expect(bView.records).toEqual([]);

    // Same id from B creates B's own record; A's record is untouched.
    expect((await put(b.cookie, id, "daylog", { date: "2026-03-01", note: "blair" })).statusCode).toBe(200);
    const bDel = await h.app.inject({
      method: "DELETE",
      url: `/api/records/${id}`,
      headers: as(b.cookie),
      payload: { baseUpdatedAt: created.json().updatedAt },
    });
    expect(bDel.statusCode).toBe(409); // B's own copy has a different version; A's is unaffected either way
    const aView = (await h.app.inject({ method: "GET", url: "/api/records", headers: { cookie: a.cookie } })).json();
    expect(aView.records).toHaveLength(1);
    expect(aView.records[0].data).toEqual({ date: "2026-03-01", note: "private to alex" });

    const bExport = (await h.app.inject({ method: "GET", url: "/api/export", headers: { cookie: b.cookie } })).json();
    expect(JSON.stringify(bExport)).not.toContain("private to alex");
  });

  it("does not let one account revoke another's session", async () => {
    const a = h.account("alex");
    const b = h.account("blair");
    const aSessions = (await h.app.inject({ method: "GET", url: "/api/account/sessions", headers: { cookie: a.cookie } })).json();
    const res = await h.app.inject({
      method: "DELETE",
      url: `/api/account/sessions/${aSessions.sessions[0].id}`,
      headers: as(b.cookie),
    });
    expect(res.statusCode).toBe(404);
    expect((await h.app.inject({ method: "GET", url: "/api/records", headers: { cookie: a.cookie } })).statusCode).toBe(200);
  });
});

describe("data protection", () => {
  it("stores health data encrypted, bound to its row", async () => {
    const a = h.account("alex");
    const b = h.account("blair");
    const id = randomUUID();
    await put(a.cookie, id, "daylog", { date: "2026-03-01", flow: "heavy", note: "PLAINTEXT-MARKER" });
    const raw = h.db.prepare("SELECT payload FROM records WHERE account_id = ?").get(a.id) as { payload: Buffer };
    expect(raw.payload.toString("latin1")).not.toContain("PLAINTEXT-MARKER");
    expect(raw.payload.toString("latin1")).not.toContain("2026-03-01");

    // Moving the ciphertext into another account's row must not decrypt.
    h.db
      .prepare("INSERT INTO records (account_id, id, kind, seq, updated_at, payload) VALUES (?, ?, 'daylog', 999, ?, ?)")
      .run(b.id, id, new Date().toISOString(), raw.payload);
    const store = new RecordStore(h.db, h.config.dataKey);
    expect(() => store.get(b.id, id)).toThrow();
  });

  it("keeps health data and identifiers out of logs", async () => {
    const a = h.account("alex");
    await put(a.cookie, randomUUID(), "daylog", { date: "2031-07-19", note: "LOG-LEAK-MARKER" });
    await h.app.inject({ method: "GET", url: "/api/records?since=0", headers: { cookie: a.cookie } });
    const all = h.logs.join("\n");
    expect(h.logs.length).toBeGreaterThan(0);
    expect(all).not.toContain("LOG-LEAK-MARKER");
    expect(all).not.toContain("2031-07-19");
    expect(all).not.toContain("gr_session");
    expect(all).not.toContain("since=0");
  });
});

describe("export and deletion", () => {
  it("exports every live record and nothing deleted", async () => {
    const a = h.account("alex");
    const keep = randomUUID();
    const gone = randomUUID();
    await put(a.cookie, keep, "period", { start: "2026-01-01", end: "2026-01-04" });
    const g = await put(a.cookie, gone, "daylog", { date: "2026-01-02", note: "deleted" });
    await h.app.inject({ method: "DELETE", url: `/api/records/${gone}`, headers: as(a.cookie), payload: { baseUpdatedAt: g.json().updatedAt } });
    await put(a.cookie, "settings", "settings", { context: "none" });

    const res = await h.app.inject({ method: "GET", url: "/api/export", headers: { cookie: a.cookie } });
    expect(res.headers["content-disposition"]).toContain("attachment");
    const body = res.json();
    expect(body).toMatchObject({ format: "growing-rose-export", version: 1, account: { handle: "alex" } });
    expect(body.records.map((r: { id: string }) => r.id).sort()).toEqual([keep, "settings"].sort());
  });

  it("deletes the account and everything it owns, and nothing else", async () => {
    const a = h.account("alex");
    const b = h.account("blair");
    await put(a.cookie, randomUUID(), "period", { start: "2026-01-01", end: null });
    await put(b.cookie, randomUUID(), "period", { start: "2026-01-01", end: null });

    const wrong = await h.app.inject({ method: "DELETE", url: "/api/account", headers: as(a.cookie), payload: { confirmHandle: "nope" } });
    expect(wrong.statusCode).toBe(400);

    const res = await h.app.inject({ method: "DELETE", url: "/api/account", headers: as(a.cookie), payload: { confirmHandle: "ALEX" } });
    expect(res.statusCode).toBe(200);
    expect(res.json().backupNotice).toContain("30 days");

    for (const table of ["records", "sessions", "credentials", "recovery_codes"]) {
      const n = h.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE account_id = ?`).get(a.id) as { n: number };
      expect(n.n, table).toBe(0);
    }
    expect((await h.app.inject({ method: "GET", url: "/api/records", headers: { cookie: a.cookie } })).statusCode).toBe(401);
    const bRecords = (await h.app.inject({ method: "GET", url: "/api/records", headers: { cookie: b.cookie } })).json();
    expect(bRecords.records).toHaveLength(1);
  });

  it("leaves no trace of a deleted account in the database files", async () => {
    const a = h.account("forget-me-handle");
    const b = h.account("someone-else");
    await put(a.cookie, randomUUID(), "daylog", { date: "2026-01-02", note: "n" });
    await put(b.cookie, randomUUID(), "daylog", { date: "2026-01-02", note: "n" });
    const res = await h.app.inject({
      method: "DELETE",
      url: "/api/account",
      headers: as(a.cookie),
      payload: { confirmHandle: "forget-me-handle" },
    });
    expect(res.statusCode).toBe(200);
    for (const f of readdirSync(h.dir).filter((f) => f.startsWith("growing-rose.db"))) {
      const bytes = readFileSync(path.join(h.dir, f));
      expect(bytes.includes("forget-me-handle"), f).toBe(false);
      expect(bytes.includes(a.id), f).toBe(false);
    }
  });
});

describe("sign-up and sign-in plumbing", () => {
  it("lets only the first person set up without an invite", async () => {
    const state = (await h.app.inject({ method: "GET", url: "/api/auth/state" })).json();
    expect(state).toMatchObject({ setupRequired: true, signedIn: false });

    const first = await h.app.inject({
      method: "POST",
      url: "/api/auth/register/options",
      headers: { origin: ORIGIN },
      payload: { handle: "owner" },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().options.rp.id).toBe("rose.test.example");
    expect(first.json().options.authenticatorSelection.userVerification).toBe("required");

    h.account("owner", true);
    const second = await h.app.inject({
      method: "POST",
      url: "/api/auth/register/options",
      headers: { origin: ORIGIN },
      payload: { handle: "guest" },
    });
    expect(second.statusCode).toBe(403);
    const fake = await h.app.inject({
      method: "POST",
      url: "/api/auth/register/options",
      headers: { origin: ORIGIN },
      payload: { handle: "guest", invite: "AAAA-BBBB-CCCC" },
    });
    expect(fake.statusCode).toBe(403);
  });

  it("only admins create invites, and an invite admits a new account", async () => {
    const admin = h.account("owner", true);
    const member = h.account("member");
    expect((await h.app.inject({ method: "POST", url: "/api/admin/invites", headers: as(member.cookie) })).statusCode).toBe(403);
    const inv = await h.app.inject({ method: "POST", url: "/api/admin/invites", headers: as(admin.cookie) });
    expect(inv.statusCode).toBe(200);
    const res = await h.app.inject({
      method: "POST",
      url: "/api/auth/register/options",
      headers: { origin: ORIGIN },
      payload: { handle: "guest", invite: inv.json().code.toLowerCase() },
    });
    expect(res.statusCode).toBe(200);
    const taken = await h.app.inject({
      method: "POST",
      url: "/api/auth/register/options",
      headers: { origin: ORIGIN },
      payload: { handle: "MEMBER", invite: inv.json().code },
    });
    expect(taken.statusCode).toBe(409);
  });

  it("accepts each recovery code once and asks for a new passkey", async () => {
    const a = h.account("alex");
    const store = new AuthStore(h.db, h.config);
    const [code] = store.replaceRecoveryCodes(a.id);
    const first = await h.app.inject({
      method: "POST",
      url: "/api/auth/recover",
      headers: { origin: ORIGIN },
      payload: { handle: "alex", code: code!.toLowerCase().replace(/-/g, " ") },
    });
    expect(first.statusCode).toBe(200);
    const cookie = String(first.headers["set-cookie"]).split(";")[0]!;
    const state = (await h.app.inject({ method: "GET", url: "/api/auth/state", headers: { cookie } })).json();
    expect(state.account.mustAddPasskey).toBe(true);
    const again = await h.app.inject({ method: "POST", url: "/api/auth/recover", headers: { origin: ORIGIN }, payload: { handle: "alex", code } });
    expect(again.statusCode).toBe(401);
  });

  it("sets a strict, http-only, secure session cookie", async () => {
    const a = h.account("alex");
    const store = new AuthStore(h.db, h.config);
    const [code] = store.replaceRecoveryCodes(a.id);
    const res = await h.app.inject({ method: "POST", url: "/api/auth/recover", headers: { origin: ORIGIN }, payload: { handle: "alex", code } });
    const set = String(res.headers["set-cookie"]);
    expect(set).toContain("HttpOnly");
    expect(set).toContain("Secure");
    expect(set).toContain("SameSite=Strict");
  });

  it("revokes sessions on sign-out and from the session list", async () => {
    const a = h.account("alex");
    const store = new AuthStore(h.db, h.config);
    const other = `gr_session=${store.createSession(a.id)}`;
    const list = (await h.app.inject({ method: "GET", url: "/api/account/sessions", headers: { cookie: a.cookie } })).json();
    expect(list.sessions).toHaveLength(2);
    const target = list.sessions.find((s: { current: boolean }) => !s.current);
    expect((await h.app.inject({ method: "DELETE", url: `/api/account/sessions/${target.id}`, headers: as(a.cookie) })).statusCode).toBe(200);
    expect((await h.app.inject({ method: "GET", url: "/api/records", headers: { cookie: other } })).statusCode).toBe(401);

    await h.app.inject({ method: "POST", url: "/api/auth/logout", headers: as(a.cookie) });
    expect((await h.app.inject({ method: "GET", url: "/api/records", headers: { cookie: a.cookie } })).statusCode).toBe(401);
  });

  it("will not remove the last passkey", async () => {
    const a = h.account("alex");
    new AuthStore(h.db, h.config).addCredential(a.id, { id: "cred-1", publicKey: new Uint8Array([1, 2, 3]), counter: 0 });
    const res = await h.app.inject({ method: "DELETE", url: "/api/account/passkeys/cred-1", headers: as(a.cookie) });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("last_passkey");
  });
});
