import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { readAccounts } from "@/lib/server/accounts";
import { CompleteUi } from "@/components/complete-ui";
import { AppShell } from "@/components/shell/app-shell";
export const dynamic = "force-dynamic";
// Stage 6e-2: React owns every route. The compatibility renderer stays in the tree only until stage 6e-3 deletes it.
const LEGACY_RENDERER = false;
export default async function Accounts({searchParams}:{searchParams:Promise<{monzo_return?:string|string[]}>}) {
  const monzoReturn=(await searchParams).monzo_return==='1';
  const user = await currentUser();
  if (!user) redirect(monzoReturn?"/login?monzo_return=1":"/login");
  return (
    <AppShell userId={user.id}>
      {LEGACY_RENDERER && <CompleteUi user={user} accounts={await readAccounts(user.id)} />}
    </AppShell>
  );
}
