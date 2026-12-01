import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { LoginForm } from "@/components/login-form";
export const dynamic = "force-dynamic";
export default async function Login() {
  if (await currentUser()) redirect("/accounts");
  return (
    <div className="sign-in-page">
      <img src="/assets/veloquid.svg" width="58" height="58" alt="Veloquid" />
      <h1>Veloquid</h1>
      <p>Sign in to your demo workspace.</p>
      <LoginForm />
      <small>
        This is the new local foundation. Your original app and reference UI
        remain separate.
      </small>
    </div>
  );
}
