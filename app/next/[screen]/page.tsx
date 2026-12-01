import { redirect } from "next/navigation";
export default async function NextScreen({
  params,
}: {
  params: Promise<{ screen: string }>;
}) {
  const { screen } = await params;
  const routes: Record<string, string> = {
    overview: "dashboard",
    transactions: "transactions",
    budgets: "budgets",
    more: "more",
  };
  redirect("/accounts#" + (routes[screen] || "dashboard"));
}
