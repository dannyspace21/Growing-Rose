import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { buildApp } from "./app.ts";
import { createBackup, startBackupSchedule } from "./backup.ts";
import { loadConfig } from "./config.ts";
import { migrate, openDatabase, pendingMigrations } from "./db.ts";

const config = loadConfig();
mkdirSync(config.dataDir, { recursive: true });
const dbFile = path.join(config.dataDir, "growing-rose.db");
const existed = existsSync(dbFile);
const db = openDatabase(dbFile);

// Take an encrypted backup before changing the schema of an existing database.
if (existed && pendingMigrations(db).length > 0) {
  const file = await createBackup(db, config);
  console.log(`pre-migration backup written: ${path.basename(file)}`);
}
const applied = migrate(db);
if (applied.length) console.log(`migrations applied: ${applied.join(", ")}`);

const app = await buildApp(config, db);
const stopBackups = startBackupSchedule(db, config, (m) => app.log.info(m));

const shutdown = async () => {
  stopBackups();
  await app.close();
  db.close();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

await app.listen({ port: config.port, host: config.host });
app.log.info(`Growing Rose is running on port ${config.port}${config.requireLogin ? "" : " (sign-in is optional)"}`);
