import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { createBackup, listBackups, pruneBackups, restoreBackup } from "./backup.ts";
import { loadConfig } from "./config.ts";
import { migrate, openDatabase } from "./db.ts";

const usage = `Growing Rose admin commands

  show-keys                   Print the encryption keys in use (store a copy somewhere safe)
  gen-key                     Print a new random 32-byte key (base64) for DATA_KEY or BACKUP_KEY
  backup-now                  Write an encrypted backup now
  list-backups                List backups, oldest first
  prune-backups [--days N]    Delete backups older than N days (default: BACKUP_RETENTION_DAYS)
  restore <file> [--force]    Restore a backup into the data directory (stop the server first)
`;

process.on("uncaughtException", (err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});

const [cmd, ...args] = process.argv.slice(2);

switch (cmd) {
  case "gen-key":
    console.log(randomBytes(32).toString("base64"));
    break;
  case "show-keys": {
    const config = loadConfig();
    console.log(`DATA_KEY=${config.dataKey.toString("base64")}`);
    console.log(`BACKUP_KEY=${config.backupKey.toString("base64")}`);
    console.log("\nKeep these somewhere safe, away from this device. Backups cannot be restored without BACKUP_KEY.");
    break;
  }
  case "backup-now": {
    const config = loadConfig();
    const db = openDatabase(path.join(config.dataDir, "growing-rose.db"));
    migrate(db);
    console.log(await createBackup(db, config));
    db.close();
    break;
  }
  case "list-backups":
    for (const b of listBackups(loadConfig())) console.log(`${new Date(b.mtimeMs).toISOString()}  ${b.file}`);
    break;
  case "prune-backups": {
    const i = args.indexOf("--days");
    const config = loadConfig();
    const days = i >= 0 ? Number(args[i + 1]) : config.backupRetentionDays;
    if (!Number.isFinite(days) || days < 0) throw new Error("--days must be a number of days");
    for (const f of pruneBackups(config, Date.now(), days)) console.log(`removed ${f}`);
    break;
  }
  case "restore": {
    const file = args.find((a) => !a.startsWith("--"));
    if (!file) throw new Error("restore needs a backup file");
    const config = loadConfig();
    const target = path.join(config.dataDir, "growing-rose.db");
    const force = args.includes("--force");
    if (force && existsSync(target)) {
      // Keep the database being replaced, so a restore of the wrong file can be undone.
      const current = openDatabase(target);
      console.log(`Saved the current database first: ${await createBackup(current, config)}`);
      current.close();
    }
    restoreBackup(config, file, target, force);
    console.log("Restored. Start the server again.");
    break;
  }
  default:
    console.log(usage);
    process.exit(cmd ? 1 : 0);
}
