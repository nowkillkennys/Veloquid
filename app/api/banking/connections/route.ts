import { requireUser } from "@/lib/server/auth";
import { HttpError, json, failure, uuid } from "@/lib/server/http";
import { connections, connectionDetails, authorisationAttempts } from "@/lib/server/banking/service";
export const runtime="nodejs";
export async function GET(request:Request) {
  try {
    const user=await requireUser();
    if(request.headers.get("x-veloquid-owner")!==user.id) throw new HttpError(409,"Sign-in changed. Reload your workspace.");
    const id=new URL(request.url).searchParams.get("id");
    return json(id?await connectionDetails(user.id,uuid(id)):{connections:await connections(user.id),attempts:await authorisationAttempts(user.id)});
  }catch(error){return failure(error);}
}
