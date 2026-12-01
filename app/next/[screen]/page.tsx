import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
const labels: Record<string, string> = {
  overview: "Dashboard",
  transactions: "Transactions",
  budgets: "Budgets",
  more: "More",
};
export default async function NextSlice({
  params,
}: {
  params: Promise<{ screen: string }>;
}) {
  if (!(await currentUser())) redirect("/login");
  const { screen } = await params;
  return (
    <div className="sign-in-page">
      <img src="/assets/veloquid.svg" width="50" height="50" alt="Veloquid" />
      <h1>{labels[screen] || "Veloquid"}</h1>
      <p>
        This selected UI screen is preserved in the reference and will be
        connected in the next implementation slices.
      </p>
      <p>
        <a
          href={`http://127.0.0.1:13031/?view=desktop#${screen === "overview" ? "dashboard" : screen}`}
          target="_blank"
          rel="noreferrer"
        >
          Open the chosen UI reference
        </a>
      </p>
      <Link href="/accounts">Back to persistent accounts</Link>
      <p className="offline-info">
        No sample charts or balances are being presented here as connected
        functionality.
      </p>
    </div>
  );
}
