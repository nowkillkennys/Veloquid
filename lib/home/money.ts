export function sumMinor(values: (bigint | string)[]): bigint {
  return values.reduce<bigint>((total, v) => total + BigInt(v), 0n);
}
export function formatMinor(minor: bigint | string): string {
  const value = BigInt(minor), abs = value < 0n ? -value : value;
  const pounds = (abs / 100n).toLocaleString("en-GB"), pence = String(abs % 100n).padStart(2, "0");
  return `${value < 0n ? "−" : ""}£${pounds}.${pence}`;
}
export function relativeTime(iso: string, now: Date): string {
  const then = new Date(iso), ms = now.getTime() - then.getTime();
  if (!Number.isFinite(ms)) return "";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return then.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
