import { randomBytes, createCipheriv } from "node:crypto";
import { mkdir, open, readFile, chmod, appendFile, rm } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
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
const header = Buffer.from("VELOQUID-BACKUP-v1\n"),
  iv = randomBytes(12),
  cipher = createCipheriv("aes-256-gcm", key, iv);
cipher.setAAD(header);
const file = await open(fileName, "wx", 0o600);
try {
  await file.writeFile(Buffer.concat([header, iv]));
} finally {
  await file.close();
}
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
try {
  await Promise.all([
    pipeline(
      child.stdout,
      cipher,
      createWriteStream(fileName, { flags: "a", mode: 0o600 }),
    ),
    done,
  ]);
  await appendFile(fileName, cipher.getAuthTag());
  console.log("Encrypted local backup created: " + fileName);
} catch {
  child.kill("SIGKILL");
  await rm(fileName, { force: true });
  throw new Error("Encrypted backup failed; do not apply migrations.");
}
