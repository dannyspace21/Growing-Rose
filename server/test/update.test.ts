import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { as, harness, type Harness } from "./helpers.ts";

let h: Harness;
let dir: string;
beforeEach(async () => {
  h = await harness();
  dir = h.config.updatesDir;
});
afterEach(async () => {
  await h.close();
});

const updaterRunning = () => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "heartbeat"), "1");
};
const post = (cookie: string, action: string) =>
  h.app.inject({ method: "POST", url: `/api/system/${action}`, headers: as(cookie) });

describe("updates from Settings", () => {
  it("needs sign-in", async () => {
    expect((await h.app.inject({ method: "GET", url: "/api/system" })).statusCode).toBe(401);
  });

  it("says the updater is missing when it is not running, and refuses requests", async () => {
    const a = h.account("owner", true);
    const info = await h.app.inject({ method: "GET", url: "/api/system", headers: as(a.cookie) });
    expect(info.json()).toEqual({ updater: false, status: null });
    expect((await post(a.cookie, "check")).statusCode).toBe(503);
    expect((await post(a.cookie, "update")).statusCode).toBe(503);
  });

  it("treats an old heartbeat as not running", async () => {
    updaterRunning();
    const old = new Date(Date.now() - 120_000);
    utimesSync(path.join(dir, "heartbeat"), old, old);
    const a = h.account("owner", true);
    expect((await h.app.inject({ method: "GET", url: "/api/system", headers: as(a.cookie) })).json().updater).toBe(false);
  });

  it("passes a check request to the updater and shows progress", async () => {
    updaterRunning();
    const a = h.account("owner", true);
    expect((await post(a.cookie, "check")).statusCode).toBe(202);
    expect(readFileSync(path.join(dir, "request"), "utf8")).toBe("check");
    const info = await h.app.inject({ method: "GET", url: "/api/system", headers: as(a.cookie) });
    expect(info.json()).toMatchObject({ updater: true, status: { state: "checking" } });
  });

  it("passes an update request, and refuses a second step while one is running", async () => {
    updaterRunning();
    const a = h.account("owner", true);
    expect((await post(a.cookie, "update")).statusCode).toBe(202);
    expect(readFileSync(path.join(dir, "request"), "utf8")).toBe("update");
    expect((await post(a.cookie, "check")).statusCode).toBe(409);
  });

  it("only lets the admin start an update, and shows what the updater reports", async () => {
    updaterRunning();
    const admin = h.account("owner", true);
    const member = h.account("guest", false);
    expect((await post(member.cookie, "update")).statusCode).toBe(403);
    expect((await post(member.cookie, "check")).statusCode).toBe(403);
    writeFileSync(
      path.join(dir, "status.json"),
      JSON.stringify({ state: "checked", at: "2026-12-07T00:00:00Z", current: "abc1234", latest: "def5678", behind: 2, commits: ["Fix a bug"] }),
    );
    const info = await h.app.inject({ method: "GET", url: "/api/system", headers: as(member.cookie) });
    expect(info.json().status).toMatchObject({ behind: 2, commits: ["Fix a bug"] });
    expect((await post(admin.cookie, "check")).statusCode).toBe(202);
  });

  it("ignores a damaged status file", async () => {
    updaterRunning();
    writeFileSync(path.join(dir, "status.json"), "{not json");
    const a = h.account("owner", true);
    expect((await h.app.inject({ method: "GET", url: "/api/system", headers: as(a.cookie) })).json().status).toBeNull();
  });
});
