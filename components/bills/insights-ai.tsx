"use client";
import { Card, CardTitle } from "@/components/ui/card";
import { primaryBtn, checkCls } from "./insights-ui";

export interface AiResult { provider?: string; recommendations: { text: string; evidenceIds: string[] }[]; message?: string }

/** The existing, unchanged AI Studio (Gemini) flow: the exact summary is shown, per-request consent is required, and
 * the server enforces enablement, quota and size limits. Nothing is sent unless the user ticks consent and asks. */
export function InsightsAi({ enabled, payload, consent, onConsent, busy, ai, onAsk }: {
  enabled: boolean; payload: unknown; consent: boolean; onConsent: (v: boolean) => void; busy: boolean; ai: AiResult | null; onAsk: () => void;
}) {
  return (
    <Card aria-label="Ask Gemini">
      <CardTitle>Ask Gemini</CardTitle>
      <p className="text-sm">Google Gemini can select useful suggestions from these checked local facts and scenarios. No account names, merchant text, raw statements or passwords are sent. Suggestions do not move money or change your accounts.</p>
      <details className="mt-2">
        <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-medium">Review the data summary sent to Google</summary>
        <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-xl bg-muted p-3 text-xs">{JSON.stringify(payload, null, 2)}</pre>
      </details>
      {enabled ? (
        <>
          <label className={checkCls}><input type="checkbox" className="mt-0.5 h-5 w-5" checked={consent} onChange={(e) => onConsent(e.target.checked)} />I agree to send this displayed summary to Google Gemini for this request.</label>
          <button type="button" className={primaryBtn} disabled={busy} onClick={onAsk}>Ask Gemini</button>
          <p className="mt-1 text-xs text-muted-foreground">Up to 10 requests per day. Provider charges may apply; no automatic retry.</p>
        </>
      ) : <p className="mt-2 text-sm text-muted-foreground">Gemini is disabled in this deployment. Local calculations still work.</p>}
      {ai && (
        <div aria-label="Gemini suggestions" className="mt-3">
          <h3 className="text-sm font-semibold">Suggestions selected by Gemini</h3>
          {ai.recommendations.length === 0 && <p className="text-sm">{ai.message ?? "No supported suggestions were selected."}</p>}
          {ai.recommendations.map((r, i) => <p key={i} className="mt-2 text-sm">{r.text}<br /><small className="text-muted-foreground">Evidence: {r.evidenceIds.join(", ")}</small></p>)}
          <p className="mt-2 text-xs text-muted-foreground">Wording and financial figures come from checked local calculations.</p>
        </div>
      )}
    </Card>
  );
}
