import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Config } from "./config.ts";
import { decrypt, encrypt } from "./crypto.ts";
import type { DB } from "./db.ts";

/**
 * Encrypted backups: a consistent SQLite snapshot, encrypted with the backup key
 * (separate from the data key), written atomically, and pruned after the
 * retention period. File name: growing-rose-YYYYMMDDTHHMMSSZ.grbk
 */
const AAD = "growing-rose-backup-v1";
const EXT = ".grbk";

export function backupFileName(date = new Date()): string {
  return `growing-rose-${date.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}${EXT}`;
}

export async function createBackup(db: DB, config: Config, now = new Date()): Promise<string> {
  mkdirSync(config.backupDir, { recursive: true });
  const snapshot = path.join(config.backupDir, `.snapshot-${process.pid}-${now.getTime()}.tmp`);
  const target = path.join(config.backupDir, backupFileName(now));
  try {
    await db.backup(snapshot);
    const sealed = encrypt(config.backupKey, readFileSync(snapshot), AAD);
    writeFileSync(`${target}.tmp`, sealed, { mode: 0o600 });
    renameSync(`${target}.tmp`, target);
  } finally {
    rmSync(snapshot, { force: true });
    rmSync(`${target}.tmp`, { force: true });
  }
  return target;
}

export function listBackups(config: Config): { file: string; mtimeMs: number }[] {
  if (!existsSync(config.backupDir)) return [];
  return readdirSync(config.backupDir)
    .filter((f) => f.endsWith(EXT))
    .map((f) => ({ file: path.join(config.backupDir, f), mtimeMs: statSync(path.join(config.backupDir, f)).mtimeMs }))
    .sort((a, b) => a.mtimeMs - b.mtimeMs);
}

/** Deletes backups older than the retention period. Returns the files removed. */
export function pruneBackups(config: Config, now = Date.now(), retentionDays = config.backupRetentionDays): string[] {
  const cutoff = now - retentionDays * 86_400_000;
  const removed: string[] = [];
  for (const b of listBackups(config)) {
    if (b.mtimeMs < cutoff) {
      rmSync(b.file);
      removed.push(b.file);
    }
  }
  return removed;
}

/** Decrypts a backup into a database file. Refuses to overwrite unless force is set. */
export function restoreBackup(config: Config, backupFile: string, targetDb: string, force = false): void {
  if (existsSync(targetDb) && !force) {
    throw new Error(`${targetDb} exists. Stop the server and pass --force to replace it.`);
  }
  const plain = decrypt(config.backupKey, readFileSync(backupFile), AAD);
  if (plain.subarray(0, 16).toString("latin1") !== "SQLite format 3\u0000") {
    throw new Error("Decrypted backup is not a SQLite database");
  }
  for (const suffix of ["-wal", "-shm"]) rmSync(targetDb + suffix, { force: true });
  writeFileSync(`${targetDb}.restore.tmp`, plain, { mode: 0o600 });
  renameSync(`${targetDb}.restore.tmp`, targetDb);
}

export function startBackupSchedule(db: DB, config: Config, log: (msg: string) => void): () => void {
  if (config.backupIntervalHours <= 0) return () => {};
  const intervalMs = config.backupIntervalHours * 3_600_000;
  const run = async () => {
    try {
      const file = await createBackup(db, config);
      const removed = pruneBackups(config);
      log(`backup written (${path.basename(file)}); ${removed.length} expired backup(s) removed`);
    } catch (err) {
      log(`backup failed: ${(err as Error).message}`);
    }
  };
  const latest = listBackups(config).at(-1);
  if (!latest || Date.now() - latest.mtimeMs > intervalMs) void run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
