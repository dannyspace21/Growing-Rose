import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, utimesSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBackup, listBackups, pruneBackups, restoreBackup } from "../src/backup.ts";
import { MIGRATIONS, migrate, openDatabase, schemaVersion } from "../src/db.ts";
import { RecordStore } from "../src/records.ts";
import { harness, type Harness } from "./helpers.ts";

let h: Harness;
beforeEach(async () => {
  h = await harness();
});
afterEach(async () => {
  await h.close();
});

describe("encrypted backups", () => {
  it("round-trips through backup and restore", async () => {
    const a = h.account("alex");
    const store = new RecordStore(h.db, h.config.dataKey);
    const id = randomUUID();
    store.put(a.id, id, "period", { start: "2026-05-01", end: "2026-05-05" });

    const file = await createBackup(h.db, h.config);
    const raw = readFileSync(file);
    expect(raw.toString("latin1")).not.toContain("SQLite format 3");

    const target = path.join(h.dir, "restored.db");
    restoreBackup(h.config, file, target);
    const restored = openDatabase(target);
    expect(new RecordStore(restored, h.config.dataKey).get(a.id, id)?.data).toEqual({ start: "2026-05-01", end: "2026-05-05" });
    restored.close();
  });

  it("cannot be read with the wrong key, and will not overwrite without --force", async () => {
    h.account("alex");
    const file = await createBackup(h.db, h.config);
    const target = path.join(h.dir, "restored.db");
    expect(() => restoreBackup({ ...h.config, backupKey: randomBytes(32) }, file, target)).toThrow();
    expect(() => restoreBackup(h.config, file, path.join(h.dir, "growing-rose.db"))).toThrow(/--force/);
  });

  it("prunes backups older than the retention period", async () => {
    const old = await createBackup(h.db, h.config, new Date("2026-01-01T00:00:00Z"));
    const fresh = await createBackup(h.db, h.config, new Date("2026-02-01T00:00:00Z"));
    const fortyDaysAgo = (Date.now() - 40 * 86_400_000) / 1000;
    utimesSync(old, fortyDaysAgo, fortyDaysAgo);
    expect(pruneBackups(h.config)).toEqual([old]);
    expect(listBackups(h.config).map((b) => b.file)).toEqual([fresh]);
  });
});

describe("migrations", () => {
  it("are idempotent and reach the latest version", () => {
    const db = openDatabase(path.join(h.dir, "fresh.db"));
    expect(migrate(db)).toEqual(MIGRATIONS.map((m) => m.version));
    expect(migrate(db)).toEqual([]);
    expect(schemaVersion(db)).toBe(MIGRATIONS.at(-1)!.version);
    db.close();
  });
});
