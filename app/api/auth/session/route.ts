import { currentUser } from "@/lib/server/auth";
import { json, failure } from "@/lib/server/http";
export async function GET() {
  try {
    return json({ user: await currentUser() });
  } catch (e) {
    return failure(e);
  }
}
