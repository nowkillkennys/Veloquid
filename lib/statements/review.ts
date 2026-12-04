// Pure model for the Statements screen: CSV review parsing, import payloads, balance defaults and AI hand-offs.
// Nothing here saves anything; every saved change still goes through the review gates in the screen.
import type { AccountRate } from "../domain/account-rates";

export const CSV_HEADER = "Date,Description,Amount,Notes\n";
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const EXTRACT_TIMEOUT_MS = 80_000;
export const AI_LABEL = "✦ AI suggestion — check against your statement";
export const DEBT_KINDS = ["credit_card", "catalogue", "loan", "mortgage"];

export interface ReviewRow { name: string; date: string; amount: string; notes: string }

/** Parses the reviewed CSV (Date,Description,Amount[,Notes]) with quoted fields, CRLF and DD/MM/YYYY dates. Throws a user message. */
export function parseReviewCsv(text: string): ReviewRow[] {
  const lines: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted;
    } else if (ch === "," && !quoted) { row.push(field); field = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((v) => v.trim())) lines.push(row);
      row = []; field = "";
    } else field += ch;
    if (lines.length > 201) throw new Error("Review up to 200 rows at once.");
  }
  if (quoted) throw new Error("A CSV quotation is not closed.");
  row.push(field);
  if (row.some((v) => v.trim())) lines.push(row);
  if (lines.length < 2) throw new Error("Add at least one transaction row under Date,Description,Amount,Notes.");
  if (lines.length > 201) throw new Error("Review up to 200 rows at once.");
  const header = lines.shift()!.map((v) => v.trim().toLowerCase());
  if (header[0] !== "date" || !["description", "name"].includes(header[1]) || header[2] !== "amount" || header.length > 4)
    throw new Error("Use columns Date,Description,Amount and optional Notes.");
  return lines.map((r, i) => {
    if (r.length < 3 || r.length > 4) throw new Error(`Check CSV row ${i + 2}.`);
    let date = r[0].trim();
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(date)) date = date.slice(6) + "-" + date.slice(3, 5) + "-" + date.slice(0, 2);
    const amount = r[2].trim().replace(/^£/, "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T12:00:00Z")) ||
        new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date || !r[1].trim() || !/^-?(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(amount))
      throw new Error(`Check date, description and signed decimal amount on row ${i + 2}.`);
    return { name: r[1].trim(), date, amount, notes: r[3]?.trim() || "" };
  });
}

// ---- Extraction result (as returned by /api/statements/extract) ----
export interface Candidate { value: string | null; confidence: string; provenance?: { page: number }[] }
export interface AiSuggestions {
  closing: { date: string | null; balance: string | null; limit: string | null; minimumPayment: string | null; dueDate: string | null };
  transactions: { date: string; description: string; amount: string }[];
  rates: AccountRate[];
  purchaseApr: string | null;
}
export type StatementAi = { status: "ok"; mode: "pdf" | "text"; suggestions: AiSuggestions } | { status: "off" } | { status: "skipped"; reason: string } | { status: "failed" };
export interface Extracted {
  text: string;
  candidates?: Record<string, Candidate>;
  extraction?: { method: string; pages: number; ocrPages: number[]; warnings: string[] };
  ai?: StatementAi;
}

export const ocrPagesOf = (x: Extracted | null): number[] => x?.extraction?.ocrPages ?? [];
export const needsOcrReview = (x: Extracted | null): boolean => ocrPagesOf(x).length > 0;
/** Only high-confidence text matches prefill the balance form; OCR figures are never filled in. */
export function candidateValue(x: Extracted | null, name: string): string {
  const c = x?.candidates?.[name];
  return c?.confidence === "high" ? c.value || "" : "";
}
export const aiSuggestions = (x: Extracted | null): AiSuggestions | null => (x?.ai?.status === "ok" ? x.ai.suggestions : null);

/** The figure the Insights APR hook is offered after an extraction (text match first, then the AI reading). */
export function aprOffer(x: Extracted | null): { value: string; source: string; page?: number; date?: string } | null {
  if (!x) return null;
  const apr = x.candidates?.current_apr;
  if (apr?.value != null) return { value: apr.value, source: "User-reviewed imported statement", page: apr.provenance?.[0]?.page, date: x.candidates?.observed_on?.value || undefined };
  const ai = x.ai?.status === "ok" ? x.ai.suggestions : null;
  return ai?.purchaseApr ? { value: ai.purchaseApr, source: AI_LABEL, date: ai.closing.date || undefined } : null;
}

/** Balance-form defaults for a file: only high-confidence text matches; OCR figures and dates are left blank. */
export function balanceDefaults(x: Extracted | null, today: string) {
  return { asOf: candidateValue(x, "observed_on") || (needsOcrReview(x) ? "" : today), balance: candidateValue(x, "amount"), limit: candidateValue(x, "credit_limit"), payment: candidateValue(x, "minimum_payment"), due: candidateValue(x, "payment_due_date") };
}

export interface BalancePrefill { date: string; balance: string; limit: string; payment: string; due: string }
/** AI figures only land in the balance form after the explicit "Use these figures" choice. */
export function balancePrefillFromAi(s: AiSuggestions): BalancePrefill {
  const c = s.closing;
  return { date: c.date || "", balance: c.balance ?? "", limit: c.limit ?? "", payment: c.minimumPayment ?? "", due: c.dueDate || "" };
}

const csvCell = (v: string) => '"' + String(v).replace(/"/g, '""') + '"';
/** Puts AI rows in the CSV draft: appended below anything the user typed, never overwriting it. */
export function appendAiRows(csv: string, rows: AiSuggestions["transactions"]): { csv: string; appended: boolean } {
  const typed = csv.trim() !== CSV_HEADER.trim() && csv.trim() !== "";
  const ai = rows.map((t) => [t.date, csvCell(t.description), t.amount, ""].join(",")).join("\n") + "\n";
  return { csv: typed ? csv.replace(/\s*$/, "\n") + ai : CSV_HEADER + ai, appended: typed };
}

/** Rows for transaction.import: only the ticked ones, each flagged if marked as an internal movement; balances are never affected. */
export function buildImportRows(review: ReviewRow[], picked: ReadonlySet<number>, excluded: ReadonlySet<number>, account: string, tagId: string) {
  return [...picked].sort((a, b) => a - b).filter((i) => review[i]).map((i) => ({ ...review[i], excludeFromReports: excluded.has(i), account, tagId, affectsBalance: false as const }));
}
export function buildImportCommand(rows: ReturnType<typeof buildImportRows>, source: string, ledgerVersion: number) {
  return { action: "transaction.import" as const, transactions: rows, source: source.slice(0, 64), version: ledgerVersion };
}

export interface BalanceForm { account: string; asOf: string; balance: string; limit: string; payment: string; due: string; applyCurrent: boolean }
export function buildStatementBody(form: BalanceForm, versions: { statements: number; account: number; ledger: number }, source: string) {
  return {
    version: versions.statements, account: form.account, accountVersion: versions.account, ledgerVersion: versions.ledger,
    asOf: form.asOf, balance: form.balance, limit: form.limit || "", payment: form.payment || "", due: form.due || "",
    source: source.slice(0, 120), applyCurrent: form.applyCurrent,
  };
}

/** Why a save must not proceed yet, or null. Mirrors the legacy gates exactly: confirm tick first, then the OCR confirmation. */
export function saveGate(confirmed: boolean, ocrConfirmed: boolean, ocr: boolean): string | null {
  if (!confirmed) return "Review and confirm the details before saving.";
  if (ocr && !ocrConfirmed) return "Check every OCR-derived figure against the original PDF and confirm before saving.";
  return null;
}

export const FIGURE_LABELS: Record<string, string> = {
  amount: "Closing balance (£)", observed_on: "Statement date", minimum_payment: "Minimum payment (£)", credit_limit: "Credit limit (£)",
  payment_due_date: "Payment due date", fees: "Fees (£)", current_apr: "APR (%)",
};

export const BUSY_MESSAGE = "Wait for the selected file to finish loading before reviewing or saving.";
/** While a file is still loading, previewing, importing and saving are all blocked. Returns the message, or null. */
export const busyBlock = (busy: boolean): string | null => (busy ? BUSY_MESSAGE : null);

/** Generation guard: a read may publish its result only if no newer file was chosen and the screen is still current. */
export function createReadGuard() {
  let n = 0;
  return { begin: () => ++n, isCurrent: (token: number) => token === n, invalidate: () => { n++; } };
}

export type FileRead = { ok: true; csv: string; review: ReviewRow[]; extracted: Extracted | null } | { ok: false; message: string };
/** Reads a chosen file into the CSV draft/preview (CSV) or asks `extract` for a PDF. Any failure (size, parse, extraction, timeout) yields a message and no state. */
export async function readStatementFile(
  file: { name: string; size: number; text: () => Promise<string> },
  extract: () => Promise<{ ok: true; data: Extracted } | { ok: false; message: string }>,
): Promise<FileRead> {
  try {
    if (file.size > MAX_FILE_BYTES) return { ok: false, message: "Use a file up to 5 MiB." };
    if (/\.csv$/i.test(file.name)) { const csv = await file.text(); return { ok: true, csv, review: parseReviewCsv(csv), extracted: null }; }
    const res = await extract();
    return res.ok ? { ok: true, csv: CSV_HEADER, review: [], extracted: res.data } : { ok: false, message: res.message };
  } catch (err) { return { ok: false, message: err instanceof Error && err.message ? err.message : "Unable to read this file. Choose it again to retry." }; }
}
/** Editing the CSV draft discards any preview; the message tells the user to preview again. */
export function afterCsvEdit(hadPreview: boolean): { review: ReviewRow[]; message: string | null } {
  return { review: [], message: hadPreview ? "CSV changed. Preview the edited rows again before importing." : null };
}
