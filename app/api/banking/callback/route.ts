import { NextResponse } from "next/server";
// Fail closed until registered application credentials and owner-bound consent orchestration exist.
// Never echo unsolicited OAuth codes/state or treat this setup endpoint as successful authorization.
export async function GET() {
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
