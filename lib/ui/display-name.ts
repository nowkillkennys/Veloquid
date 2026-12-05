// Banks often send merchant names in capitals ("HARLOW DISTRICT COUNCIL"). For display only, an all-capitals
// name becomes Title Case; anything with lower-case letters is left exactly as the person or bank wrote it.
const KEEP_UPPER = new Set(["UK", "HMRC", "DVLA", "DWP", "ESA", "NHS", "BT", "EE", "O2", "TV", "DD", "SO", "ATM", "ISA", "PLC", "LTD", "AA", "RAC", "BP", "KFC", "IKEA", "TSB", "HSBC", "NS&I", "TFL", "EDF", "SSE", "M&S", "JD", "B&Q", "H&M", "UPS", "DPD", "USA", "EU", "ID", "PIN", "API", "VAT", "MOT", "ESSO"]);
const SMALL = new Set(["of", "and", "the", "for", "to", "in", "on", "at", "by", "a", "an", "&"]);
export function displayName(name: string | null | undefined): string {
  const text = String(name ?? "");
  if (!/[A-Z]/.test(text) || /[a-z]/.test(text)) return text;
  return text.split(/(\s+)/).map((word, i) => {
    if (/^\s+$/.test(word) || word === "") return word;
    const bare = word.replace(/[^A-Za-z0-9&]/g, "");
    if (KEEP_UPPER.has(bare) || /\d/.test(bare) || bare.length <= 1 && word !== "A") return word;
    const lower = word.toLowerCase();
    if (i > 0 && SMALL.has(lower)) return lower;
    return lower.replace(/(^|[-/.(])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
  }).join("");
}
