import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { LoginForm } from "@/components/login-form";
export const dynamic = "force-dynamic";
export default async function Login({searchParams}:{searchParams:Promise<{monzo_return?:string|string[]}>}) {
  const monzoReturn=(await searchParams).monzo_return==='1';
  if (await currentUser()) redirect(monzoReturn?"/accounts?monzo_return=1#monzodirect":"/accounts");
  return (
    <main className="mx-auto my-[10vh] max-w-[400px] px-5 max-[500px]:my-10">
      <img src="/assets/veloquid.svg" width="58" height="58" alt="Veloquid" />
      <h1 className="mt-5 mb-1 text-[28px] font-semibold leading-tight tracking-[-0.02em]">Veloquid</h1>
      <p className="m-0 text-base text-muted-foreground">Sign in to your demo workspace.</p>
      {monzoReturn&&<p role="status" className="mt-3 text-sm">Your original Veloquid sign-in is not available in this browser. Open Veloquid and the Monzo email link in the same browser. Sign in below, then start a new Monzo authorisation.</p>}
      <LoginForm monzoReturn={monzoReturn} />
      <small className="mt-8 block text-sm text-muted-foreground">
        This is the new local foundation. Your original app remains separate.
      </small>
    </main>
  );
}
