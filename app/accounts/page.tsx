import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { AppShell } from "@/components/shell/app-shell";
import { PwaRegister } from "@/components/pwa-register";
export const dynamic = "force-dynamic";
export default async function Accounts({searchParams}:{searchParams:Promise<{monzo_return?:string|string[]}>}) {
  const monzoReturn=(await searchParams).monzo_return==='1';
  const user = await currentUser();
  if (!user) redirect(monzoReturn?"/login?monzo_return=1":"/login");
  return <><PwaRegister /><AppShell userId={user.id} /></>;
}
