// Private, one-shot AI Studio check. No database, PDF or application config access.
import { constants } from 'node:fs';
import { mkdir, open, lstat, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { emitKeypressEvents } from 'node:readline';

export const modelId = 'gemini-3.5-flash-lite';
const MAX_KEY_BYTES = 4096;
// Credentials are opaque. Accept printable ASCII, including dots in auth keys;
// Google decides validity. Only local size/whitespace/control bounds apply here.
const keyValid = value => typeof value === 'string' && value.length >= 20 &&
  value.length <= MAX_KEY_BYTES && /^[\x21-\x7e]+$/.test(value);
const safeError = code => Object.assign(new Error(code), {safeCode:code});

export async function saveKey(file, value) {
  if (!keyValid(value)) throw safeError('KEY_INVALID');
  const folder = dirname(resolve(file));
  await mkdir(folder,{recursive:true,mode:0o700});
  const directory = await lstat(folder);
  if (!directory.isDirectory() || directory.isSymbolicLink() || directory.uid !== process.getuid() || (directory.mode & 0o077)) throw safeError('KEY_DIRECTORY_PRIVATE_REQUIRED');
  const handle = await open(file, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { await handle.writeFile(value,'utf8'); await handle.sync(); }
  catch { await handle.close(); await unlink(file).catch(()=>{}); throw safeError('KEY_SAVE_FAILED'); }
  await handle.close();
}

export async function readKey(file) {
  const handle = await open(file,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.uid !== process.getuid() || info.nlink !== 1 || (info.mode & 0o077) || info.size < 20 || info.size > MAX_KEY_BYTES) throw safeError('KEY_PRIVATE_FILE_REQUIRED');
    const bytes = Buffer.alloc(MAX_KEY_BYTES + 1);
    const {bytesRead} = await handle.read(bytes,0,bytes.length,0);
    const value = bytes.subarray(0,bytesRead).toString('utf8');
    bytes.fill(0);
    if (!keyValid(value)) throw safeError('KEY_INVALID');
    return value;
  } finally { await handle.close(); }
}

export async function runSyntheticCheck({consent}, invoke) {
  if (consent !== true) throw safeError('CONSENT_REQUIRED');
  const result = await invoke({
    model: modelId,
    maxRetries: 0,
    maxOutputTokens: 256,
    abortSignal: AbortSignal.timeout(15000),
    prompt: 'Connection test with fictional data only. Evidence synthetic-subscription: a fictional monthly subscription costs GBP 12.00. Select the action review_subscription and evidenceId synthetic-subscription. This is only a candidate for the user to review; do not cancel anything, assume it is unused or recommend a financial product.',
  });
  const output = result?.output;
  if (!output || typeof output !== 'object' || Array.isArray(output) ||
      Object.keys(output).length !== 2 || output.action !== 'review_subscription' ||
      output.evidenceId !== 'synthetic-subscription') throw safeError('INVALID_RESPONSE');
  return {status:'connected', synthetic:true, model:modelId,
    example:'Review the fictional £12 monthly subscription. If you choose to cancel and no fees apply, that would avoid £144 over 12 months. No cancellation was made.'};
}

export async function createSdkInvoker(key, fetchOverride) {
  if (!keyValid(key)) throw safeError('KEY_INVALID');
  const [{generateText,Output},{createGoogle},{z}] = await Promise.all([import('ai'),import('@ai-sdk/google'),import('zod')]);
  const google = createGoogle({apiKey:key,...(fetchOverride ? {fetch:fetchOverride} : {})});
  return input=>generateText({
    ...input,model:google(modelId),
    output:Output.object({schema:z.object({action:z.literal('review_subscription'),evidenceId:z.literal('synthetic-subscription')}).strict()}),
  });
}

export function connectionError(error) {
  const known = {
    KEY_INVALID:'Key format is invalid. Save the key locally without spaces or newlines.',
    KEY_DIRECTORY_PRIVATE_REQUIRED:'The key folder must be private (0700), owned by you and not a symlink.',
    KEY_PRIVATE_FILE_REQUIRED:'The key must be a regular private file (0600), owned by you, without links.',
    KEY_SAVE_FAILED:'The key could not be saved.',
    CONSENT_REQUIRED:'Explicit synthetic-test consent is required.',
    INVALID_RESPONSE:'Google responded, but its output failed the connection-test checks.',
    TTY_REQUIRED:'Run key setup in your own interactive terminal. Input will be hidden.',
    CANCELLED:'Key setup cancelled.',
  };
  if (known[error?.safeCode]) return known[error.safeCode];
  if (error?.code === 'EEXIST') return 'A key already exists. It was not overwritten.';
  if (error?.code === 'ENOENT') return 'The private key file was not found. Run key setup first.';
  if (error?.code === 'ELOOP') return 'Symlinks are not accepted for key files.';
  if (error?.statusCode === 429) return 'Google quota or rate limit reached. No retry was made.';
  if (error?.statusCode === 401 || error?.statusCode === 403) return 'Google rejected access. Check the key, API permissions and project access in AI Studio.';
  return 'The connection test did not complete. Check model access, quota and network connectivity. Provider diagnostics were withheld to protect credentials.';
}

async function hiddenKey() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw safeError('TTY_REQUIRED');
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((accept,reject)=>{
    let value = '';
    const finish = (error) => {
      process.stdin.off('keypress',onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) { value=''; reject(error); } else { accept(value); value=''; }
    };
    const onKey = (text,key) => {
      if (key?.ctrl && key.name === 'c') return finish(safeError('CANCELLED'));
      if (key?.name === 'return' || key?.name === 'enter') return finish();
      if (key?.name === 'backspace') { value=value.slice(0,-1); return; }
      if (text && !key?.ctrl && !key?.meta) {
        value += text;
        if (value.length > MAX_KEY_BYTES || /[\r\n\0]/.test(value)) finish(safeError('KEY_INVALID'));
      }
    };
    process.stdin.on('keypress',onKey);
    // Publish readiness only after echo is disabled and the handler is attached.
    process.stdout.write('Paste AI Studio key (hidden), then press Enter. Ctrl+C cancels: ');
  });
}

async function main(args) {
  const command = args[0];
  const defaultFile = resolve(dirname(fileURLToPath(import.meta.url)),'../.local/gemini.key');
  if (command === 'setup' && args.length === 1) {
    await saveKey(defaultFile,await hiddenKey());
    console.log('Private Gemini key saved. No API request was made.');
    return;
  }
  if (command === 'check' && args[1] === '--consent-synthetic' && (args.length === 2 || (args.length === 4 && args[2] === '--key-file'))) {
    const key = await readKey(args[3] ? resolve(args[3]) : defaultFile);
    const invoke = await createSdkInvoker(key);
    console.log('Sending one fictional subscription example to Google Gemini. No saved records or files are included.');
    const result = await runSyntheticCheck({consent:true},invoke);
    console.log(JSON.stringify(result,null,2));
    return;
  }
  console.log('Usage: node scripts/gemini-connection.mjs setup\n       node scripts/gemini-connection.mjs check --consent-synthetic [--key-file /private/path]');
  process.exitCode=2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(error=>{console.error(connectionError(error));process.exitCode=1;});
}
