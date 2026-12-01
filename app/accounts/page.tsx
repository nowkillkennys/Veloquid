import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { readAccounts } from "@/lib/server/accounts";
import { AccountsScreen } from "@/components/accounts-screen";
export const dynamic = "force-dynamic";
export default async function Accounts() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <AccountsScreen user={user} initialAccounts={await readAccounts(user.id)} />
  );
}
