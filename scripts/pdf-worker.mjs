// Isolated local PDF worker; adapted from the previous app's bounded MIT extraction.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, chmod, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const MAX_BYTES = 5 * 1024 * 1024;
let active = 0;
function run(binary, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "prlimit",
      ["--as=268435456", "--cpu=5", "--", binary, ...args],
      {
        shell: false,
        env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8", HOME: "/tmp" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const chunks = [];
    let size = 0,
      stderr = 0;
    let failure;
    const stop = (error) => {
      failure ??= error;
      child.kill("SIGKILL");
    };
    const timer = setTimeout(
      () => stop(new HttpError(504, "PDF extraction timed out")),
      5000,
    );
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024)
        stop(new HttpError(422, "PDF extraction output exceeds limit"));
      else chunks.push(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.length;
      if (stderr > 64 * 1024) stop(new HttpError(422, "PDF extraction failed"));
    });
    child.on("error", () => {
      clearTimeout(timer);
      reject(new HttpError(422, "PDF extraction unavailable"));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (failure) reject(failure);
      else if (code !== 0)
        reject(
          new HttpError(
            422,
            "PDF cannot be read; encrypted or malformed PDFs are unsupported",
          ),
        );
      else resolve(Buffer.concat(chunks).toString("utf8"));
    });
  });
}
async function inspectPdfBytes(bytes) {
  if (bytes.length > MAX_BYTES)
    throw new HttpError(413, "PDF must be at most 5 MiB");
  if (
    !/^%PDF-(?:1\.[0-7]|2\.0)(?:\s|$)/.test(
      bytes.subarray(0, 9).toString("ascii"),
    )
  )
    throw new HttpError(422, "A valid PDF is required");
  if (active >= 1)
    throw new HttpError(429, "PDF extraction busy; try again shortly");
  active++;
  let directory;
  try {
    directory = await mkdtemp(join(tmpdir(), "workspace-pdf-"));
    await chmod(directory, 0o700);
    const file = join(directory, "statement.pdf");
    await writeFile(file, bytes, { mode: 0o600 });
    const info = await run("pdfinfo", [file]);
    if (/^Encrypted:\s+yes/im.test(info))
      throw new HttpError(422, "Encrypted PDFs are unsupported");
    const count = Number(info.match(/^Pages:\s+(\d+)/m)?.[1]);
    if (!Number.isInteger(count) || count < 1 || count > 50)
      throw new HttpError(422, "PDF must contain at most 50 pages");
    const text = await run("pdftotext", [
      "-layout",
      "-enc",
      "UTF-8",
      file,
      "-",
    ]);
    if (!text.trim())
      throw new HttpError(
        422,
        "Scanned or image-only PDFs are unsupported; enter the statement manually",
      );
    // Poppler terminates its last page with form feed; it is not an extra page.
    const normalized = text.replace(/\f\s*$/, "");
    return { text: normalized };
  } finally {
    try {
      if (directory) await rm(directory, { recursive: true, force: true });
    } finally {
      active--;
    }
  }
}

createServer(async (request, response) => {
  try {
    if (request.method === "GET" && request.url === "/health") {
      response.end("ok");
      return;
    }
    if (request.method !== "POST" || request.url !== "/extract") {
      response.writeHead(404);
      response.end();
      return;
    }
    if (request.headers["content-type"] !== "application/pdf")
      throw new HttpError(415, "PDF required");
    const chunks = [];
    let total = 0;
    for await (const chunk of request) {
      total += chunk.length;
      if (total > MAX_BYTES)
        throw new HttpError(413, "PDF must be at most 5 MiB");
      chunks.push(chunk);
    }
    const result = await inspectPdfBytes(Buffer.concat(chunks));
    response.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    response.end(JSON.stringify(result));
  } catch (error) {
    response.writeHead(error.status || 422, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    response.end(
      JSON.stringify({
        error: error.status ? error.message : "PDF extraction failed",
      }),
    );
  }
}).listen(4040, "0.0.0.0");
