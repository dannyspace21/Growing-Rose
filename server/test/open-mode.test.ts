import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AuthStore, SESSION_COOKIE } from "../src/auth.ts";
import { loadConfig } from "../src/config.ts";
import { harness, type Harness } from "./helpers.ts";

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

const HOST = "nas.local:8080";
const sameHost = { host: HOST, origin: `http://${HOST}`, "content-type": "application/json" };

async function openHarness() {
  h = await harness({ requireLogin: false, publicOrigin: null, rpId: null });
  return h;
}

function day(over: Record<string, unknown> = {}) {
  return { date: "2026-12-01", ...over };
}

describe("no-login mode (sign-in is optional)", () => {
  it("works without signing in and creates the household account on first use", async () => {
    const x = await openHarness();
    const state = await x.app.inject({ method: "GET", url: "/api/auth/state", headers: { host: HOST } });
    expect(state.json()).toMatchObject({ signedIn: true, open: true, canProtect: false });

    const id = randomUUID();
    const res = await x.app.inject({
      method: "PUT",
      url: `/api/records/${id}`,
      headers: sameHost,
      payload: { kind: "period", data: { start: "2026-12-01", end: null } },
    });
    expect(res.statusCode).toBe(200);
    const list = await x.app.inject({ method: "GET", url: "/api/records", headers: { host: HOST } });
    expect(list.json().records).toHaveLength(1);
    expect(x.db.prepare("SELECT COUNT(*) AS n FROM accounts").get()).toEqual({ n: 1 });
  });

  it("still blocks requests from another website or without an origin", async () => {
    const x = await openHarness();
    const url = `/api/records/${randomUUID()}`;
    const payload = { kind: "settings", data: { context: "none" } };
    for (const origin of ["https://evil.example", "http://nas.local:9999", undefined]) {
      const res = await x.app.inject({
        method: "PUT",
        url,
        headers: { host: HOST, "content-type": "application/json", ...(origin ? { origin } : {}) },
        payload,
      });
      expect(res.statusCode, String(origin)).toBe(403);
    }
  });

  it("does not allow inviting people until sign-in is on", async () => {
    const x = await openHarness();
    const res = await x.app.inject({ method: "POST", url: "/api/admin/invites", headers: sameHost });
    expect(res.statusCode).toBe(403);
    expect(x.db.prepare("SELECT COUNT(*) AS n FROM invites").get()).toEqual({ n: 0 });
  });

  it("explains that passkeys need HTTPS when opened over plain http", async () => {
    const x = await openHarness();
    const res = await x.app.inject({ method: "POST", url: "/api/account/passkeys/options", headers: sameHost });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("https_required");
  });

  it("requires sign-in as soon as a passkey exists, and can be turned off again", async () => {
    const x = await openHarness();
    await x.app.inject({ method: "GET", url: "/api/records", headers: { host: HOST } });
    const acct = x.db.prepare("SELECT id FROM accounts").get() as { id: string };
    const store = new AuthStore(x.db, x.config);
    store.addCredential(acct.id, { id: "cred-1", publicKey: new Uint8Array([1, 2, 3]), counter: 0 });

    const anon = await x.app.inject({ method: "GET", url: "/api/records", headers: { host: HOST } });
    expect(anon.statusCode).toBe(401);

    const cookie = `${SESSION_COOKIE}=${store.createSession(acct.id)}`;
    const off = await x.app.inject({
      method: "DELETE",
      url: "/api/account/protection",
      headers: { ...sameHost, cookie },
    });
    expect(off.statusCode).toBe(200);
    expect(x.db.prepare("SELECT COUNT(*) AS n FROM credentials").get()).toEqual({ n: 0 });
    const again = await x.app.inject({ method: "GET", url: "/api/records", headers: { host: HOST } });
    expect(again.statusCode).toBe(200);
  });

  it("is never active when sign-in is required by configuration", async () => {
    h = await harness({ requireLogin: true, publicOrigin: null, rpId: null });
    const res = await h.app.inject({ method: "GET", url: "/api/records", headers: { host: HOST } });
    expect(res.statusCode).toBe(401);
  });

  it("deleting everything starts a fresh empty account", async () => {
    const x = await openHarness();
    await x.app.inject({
      method: "PUT",
      url: `/api/records/${randomUUID()}`,
      headers: sameHost,
      payload: { kind: "period", data: { start: "2026-12-01", end: null } },
    });
    const del = await x.app.inject({
      method: "DELETE",
      url: "/api/account",
      headers: sameHost,
      payload: { confirmHandle: "delete" },
    });
    expect(del.statusCode).toBe(200);
    const list = await x.app.inject({ method: "GET", url: "/api/records", headers: { host: HOST } });
    expect(list.json().records).toHaveLength(0);
  });
});

describe("keys are created on first start, in their own folder", () => {
  it("generates two different keys, keeps them private, and reuses them", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gr-keys-"));
    try {
      const env = { KEY_DIR: path.join(dir, "keys"), DATA_DIR: dir } as NodeJS.ProcessEnv;
      const first = loadConfig(env);
      expect(first.dataKey.equals(first.backupKey)).toBe(false);
      expect(first.publicOrigin).toBeNull();
      expect(first.requireLogin).toBe(false);
      for (const f of ["data_key", "backup_key"]) {
        expect(statSync(path.join(dir, "keys", f)).mode & 0o777).toBe(0o600);
        expect(Buffer.from(readFileSync(path.join(dir, "keys", f), "utf8").trim(), "base64")).toHaveLength(32);
      }
      const second = loadConfig(env);
      expect(second.dataKey.equals(first.dataKey)).toBe(true);
      expect(second.backupKey.equals(first.backupKey)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("daily log fields", () => {
  const send = async (x: Harness, data: unknown, kind = "daylog") =>
    x.app.inject({
      method: "PUT",
      url: `/api/records/${kind === "settings" ? "settings" : randomUUID()}`,
      headers: sameHost,
      payload: { kind, data },
    });

  it("accepts every optional observation", async () => {
    const x = await openHarness();
    const res = await send(
      x,
      day({
        flow: "light",
        symptoms: ["cramps", "fatigue"],
        pain: 4,
        mood: ["calm"],
        cervicalFluid: "creamy",
        bbt: { value: 36.5, unit: "C", time: "06:45", context: "slept well" },
        ovulationTest: "negative",
        pregnancyTest: "negative",
        medication: ["Ibuprofen 200 mg"],
        intimacy: "protected",
        weight: { value: 61.5, unit: "kg" },
        note: "ok",
      }),
    );
    expect(res.statusCode).toBe(200);
  });

  it("rejects values that are not real observations", async () => {
    const x = await openHarness();
    const bad: Record<string, unknown>[] = [
      { pain: 11 },
      { pain: 2.5 },
      { symptoms: ["cramps", "cramps"] },
      { symptoms: ["not-a-symptom"] },
      { bbt: { value: 98.6, unit: "C" } },
      { bbt: { value: 36.5, unit: "F" } },
      { bbt: { value: 36.5, unit: "C", time: "25:00" } },
      { cervicalFluid: "fertile" },
      { ovulationTest: "yes" },
      { weight: { value: 5, unit: "kg" } },
      { medication: [""] },
      { unknownField: true },
    ];
    for (const extra of bad) {
      const res = await send(x, day(extra));
      expect(res.statusCode, JSON.stringify(extra)).toBe(400);
    }
  });

  it("stores customisation settings and rejects unknown ones", async () => {
    const x = await openHarness();
    const ok = await send(
      x,
      { context: "none", tracking: { bbt: true, symptoms: true }, showFertility: false, weekStart: 1, bbtUnit: "F" },
      "settings",
    );
    expect(ok.statusCode).toBe(200);
    expect((await send(x, { context: "none", tracking: { mystery: true } }, "settings")).statusCode).toBe(400);
    expect((await send(x, { context: "none", weekStart: 3 }, "settings")).statusCode).toBe(400);
  });
});
