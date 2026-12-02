import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { readAccounts } from "@/lib/server/accounts";
import { CompleteUi } from "@/components/complete-ui";
export const dynamic = "force-dynamic";
export default async function Accounts({searchParams}:{searchParams:Promise<{monzo_return?:string|string[]}>}) {
  const monzoReturn=(await searchParams).monzo_return==='1';
  const user = await currentUser();
  if (!user) redirect(monzoReturn?"/login?monzo_return=1":"/login");
  return <CompleteUi user={user} accounts={await readAccounts(user.id)} />;
}
