import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHmac,
} from "node:crypto";
// Versioned envelope and purpose/owner/resource-bound authenticated metadata.
export interface Envelope {
  v: 1;
  kid: "local-v1";
  iv: string;
  tag: string;
  data: string;
}
function dataKey() {
  const value = process.env.VELOQUID_DATA_KEY;
  if (!value || !/[A-Za-z0-9+/=]+/.test(value))
    throw new Error("Encryption is not configured");
  const key = Buffer.from(value, "base64");
  if (key.length !== 32 || key.toString("base64") !== value)
    throw new Error("Encryption key is invalid");
  return key;
}
export function seal(value: unknown, context: string): Envelope {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", dataKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return {
    v: 1,
    kid: "local-v1",
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
}
export function open<T>(envelope: Envelope, context: string): T {
  if (envelope?.v !== 1 || envelope.kid !== "local-v1")
    throw new Error("Unsupported encrypted data");
  const iv = Buffer.from(envelope.iv, "base64"),
    tag = Buffer.from(envelope.tag, "base64");
  if (iv.length !== 12 || tag.length !== 16)
    throw new Error("Invalid encrypted data");
  const cipher = createDecipheriv("aes-256-gcm", dataKey(), iv);
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([
      cipher.update(Buffer.from(envelope.data, "base64")),
      cipher.final(),
    ]).toString("utf8"),
  ) as T;
}
export function fingerprint(value: unknown) {
  const key = process.env.VELOQUID_COMMAND_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key))
    throw new Error("Command key is not configured");
  return createHmac("sha256", Buffer.from(key, "hex"))
    .update(JSON.stringify(value))
    .digest("hex");
}
