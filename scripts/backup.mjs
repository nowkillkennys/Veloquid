import { randomBytes } from "node:crypto";
import { encryptBackup } from "./backup-format.mjs";
import { mkdir, open, readFile, chmod, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
await mkdir(".local/backups", { recursive: true, mode: 0o700 });
await chmod(".local/backups", 0o700);
const keyPath = ".local/backup.key";
let key;
try {
  const file = await open(keyPath, "wx", 0o600);
  key = randomBytes(32);
  try {
    await file.writeFile(key);
  } finally {
    await file.close();
  }
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  key = await readFile(keyPath);
  if (key.length !== 32) throw new Error("Backup key is invalid");
}
await chmod(keyPath, 0o600);
const fileName =
  ".local/backups/veloquid-" +
  new Date().toISOString().replace(/[:.]/g, "-") +
  ".pg.aesgcm";
const child = spawn(
  "docker",
  [
    "compose",
    "--env-file",
    ".local/compose.env",
    "-f",
    "compose.yml",
    "exec",
    "-T",
    "db",
    "pg_dump",
    "-U",
    "postgres",
    "-d",
    "veloquid",
    "-Fc",
  ],
  { shell: false, stdio: ["ignore", "pipe", "pipe"] },
);
child.stderr.on("data", () => {});
const done = new Promise((resolve, reject) => {
  child.on("error", () => reject(new Error("Backup process failed")));
  child.on("close", (code) =>
    code === 0 ? resolve() : reject(new Error("Backup process failed")),
  );
});
let backupWritten = false;
const writing = encryptBackup(child.stdout, fileName, key).then(() => { backupWritten = true; });
try {
  await Promise.all([
    writing,
    done,
  ]);
  console.log("Encrypted local backup created: " + fileName);
} catch {
  child.kill("SIGKILL");
  await writing.catch(() => {});
  if (backupWritten) await rm(fileName, { force: true });
  throw new Error("Encrypted backup failed; do not apply migrations.");
}
