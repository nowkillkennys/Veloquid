import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { AppShell } from "@/components/shell/app-shell";
import { PwaRegister } from "@/components/pwa-register";
import { backQuery } from "@/lib/auth/return-path";
export const dynamic = "force-dynamic";
export default async function Accounts({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const params=await searchParams, monzoReturn=params.monzo_return==='1';
  const user = await currentUser();
  // The server can't see a SameSite=Strict cookie on a reload that began cross-site (e.g. via Cloudflare Access);
  // the sign-in page re-checks from the browser and returns here, so pass the page's query along.
  if (!user) { const back=backQuery(params); const q=new URLSearchParams(); if (monzoReturn) q.set("monzo_return","1"); if (back) q.set("back",back); const qs=q.toString(); redirect(qs?`/login?${qs}`:"/login"); }
  return <><PwaRegister /><AppShell userId={user.id} /></>;
}
