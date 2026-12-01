import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { BANKING_RELEASE_READY } from "@/lib/server/banking/configuration";
// Fail closed until registered application credentials and owner-bound consent orchestration exist.
// Never echo unsolicited OAuth codes/state or treat this setup endpoint as successful authorization.
export async function GET() {
  if (BANKING_RELEASE_READY) return completionPage();
  return new NextResponse(
    '<!doctype html><html lang="en-GB"><meta charset="utf-8"><title>Veloquid · Bank connection setup</title><h1>Bank connection is not configured</h1><p>No authorization code or bank data was saved. Complete the application setup before starting a connection from Veloquid.</p><a href="/accounts#accounts">Return to Veloquid</a></html>',
    {
      status: 400,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

function completionPage() {
  const nonce = randomBytes(24).toString("base64");
  // Static script reads its own query transiently, clears browser history immediately,
  // then posts same-origin with the current authenticated owner. No URL values are
  // interpolated into HTML, logs, storage or third-party scripts.
  const script = `(async()=>{
    const params=new URLSearchParams(location.search);
    history.replaceState(null,"",location.pathname);
    const output=document.getElementById("result");
    try {
      const session=await fetch("/api/auth/session",{cache:"no-store",credentials:"same-origin"}).then(r=>r.ok?r.json():Promise.reject());
      if(!session.user?.id) throw new Error();
      const state=params.get("state")||"", attemptId=params.get("attempt")||undefined;
      const provider=attemptId?"plaid":"enable-banking";
      if(params.has("error")) throw new Error();
      const response=await fetch("/api/banking/commands",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json","X-Veloquid-Owner":session.user.id},
        body:JSON.stringify({action:"finish",attemptId,state,provider,...(provider==="plaid"?{publicToken:""}:{code:params.get("code")||""})})});
      if(!response.ok) throw new Error();
      output.textContent="Authorisation saved. Continue to match your accounts.";
      location.replace("/accounts#bankconnections");
    } catch {output.textContent="Authorisation could not be completed. Sign in and review the connection before starting again. Check your provider account if consent was already granted.";}
  })();`;
  return new NextResponse(`<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Veloquid · Bank authorisation</title><h1>Bank authorisation</h1><p id="result" role="status">Completing authorisation…</p><a href="/accounts#bankconnections">Return to Veloquid</a><script nonce="${nonce}">${script}</script></html>`, {
    headers: {"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer",
      "Content-Security-Policy":`default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`}
  });
}
