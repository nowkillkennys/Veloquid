import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { LoginForm } from "@/components/login-form";
export const dynamic = "force-dynamic";
export default async function Login({searchParams}:{searchParams:Promise<{monzo_return?:string|string[]}>}) {
  const monzoReturn=(await searchParams).monzo_return==='1';
  if (await currentUser()) redirect(monzoReturn?"/accounts?monzo_return=1#monzodirect":"/accounts");
  return (
    <div className="sign-in-page">
      <img src="/assets/veloquid.svg" width="58" height="58" alt="Veloquid" />
      <h1>Veloquid</h1>
      <p>Sign in to your demo workspace.</p>
      {monzoReturn&&<p role="status">Your original Veloquid sign-in is not available in this browser. Open Veloquid and the Monzo email link in the same browser. Sign in below, then start a new Monzo authorisation.</p>}
      <LoginForm monzoReturn={monzoReturn} />
      <small>
        This is the new local foundation. Your original app and reference UI
        remain separate.
      </small>
    </div>
  );
}
