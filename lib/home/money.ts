export function sumMinor(values: (bigint | string)[]): bigint {
  return values.reduce<bigint>((total, v) => total + BigInt(v), 0n);
}
export function formatMinor(minor: bigint | string): string {
  const value = BigInt(minor), abs = value < 0n ? -value : value;
  const pounds = (abs / 100n).toLocaleString("en-GB"), pence = String(abs % 100n).padStart(2, "0");
  return `${value < 0n ? "−" : ""}£${pounds}.${pence}`;
}
