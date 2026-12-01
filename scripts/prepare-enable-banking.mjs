import { mkdir, chmod, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
process.umask(0o077);
const folder = ".local/enable-banking",
  key = folder + "/private.key",
  certificate = folder + "/public.crt";
await mkdir(folder, { recursive: true, mode: 0o700 });
await chmod(folder, 0o700);
const exists = async (path) => {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
};
if (!(await exists(key)))
  execFileSync("openssl", ["genrsa", "-out", key, "4096"], {
    stdio: ["ignore", "ignore", "pipe"],
  });
await chmod(key, 0o600);
if (!(await exists(certificate)))
  execFileSync(
    "openssl",
    [
      "req",
      "-new",
      "-x509",
      "-days",
      "365",
      "-key",
      key,
      "-out",
      certificate,
      "-subj",
      "/CN=Veloquid Sandbox",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
await chmod(certificate, 0o600);
console.log(
  "Sandbox signing material is ready. Upload only " +
    certificate +
    " when registering an application. The private key was retained locally and was not printed.",
);
