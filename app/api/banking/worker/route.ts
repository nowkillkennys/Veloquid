// Internal-only scheduled dispatcher. Nginx blocks this path; no browser owner IDs.
import { timingSafeEqual } from "node:crypto";
import { HttpError, json, failure, uuid } from "@/lib/server/http";
import { requireBankingRelease } from "@/lib/server/banking/configuration";
import { forOwner } from "@/lib/server/db";
import { listConnectionViews } from "@/lib/server/banking/storage";
import { loadRuntime } from "@/lib/server/banking/runtime-storage";
import { queueWork, runWork } from "@/lib/server/banking/service";
export const runtime="nodejs";
export const maxDuration=60;
export async function POST(request:Request) {
  try {
    requireBankingRelease();
    const expected=process.env.VELOQUID_BANKING_WORKER_KEY||"",actual=request.headers.get("x-veloquid-worker-key")||"";
    if(!/^[a-f0-9]{64}$/.test(expected)||!/^[a-f0-9]{64}$/.test(actual)||
      !timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(actual,"hex"))) throw new HttpError(403,"Worker is not authorised");
    const owners=[...new Set((process.env.VELOQUID_BANKING_WORKER_OWNERS||"").split(",").filter(Boolean))];
    if(!owners.length||owners.length>10) throw new HttpError(503,"Worker owner scope is not configured");
    owners.forEach(uuid);
    const candidates:{owner:string;id:string;kind:"sync"|"revoke";due:number;queue:boolean}[]=[];
    for(const owner of owners)await forOwner(owner,async c=>{
      for(const conn of await listConnectionViews(c,owner)) {
        const r=await loadRuntime(c,owner,conn.id,"connection");if(!r)continue;
        const j=r.data.job;
        if(j&&j.state!=="review") {
          const due=j.state==="running"?Date.parse(j.leaseUntil||""):Date.parse(j.runAfter);
          if(Number.isFinite(due)&&due<=Date.now())candidates.push({owner,id:conn.id,kind:j.kind,due,queue:false});
        } else if(!j&&conn.state==="connected") {
          const due=conn.lastSuccessfulSyncAt?Date.parse(conn.lastSuccessfulSyncAt)+86400000:0;
          if(due<=Date.now())candidates.push({owner,id:conn.id,kind:"sync",due,queue:true});
        }
      }
    });
    // One bounded job per call; stable fairness follows persisted last-success/due time.
    const next=candidates.sort((a,b)=>a.due-b.due||a.id.localeCompare(b.id))[0];
    if(!next)return json({worked:false});
    if(next.queue)await queueWork(next.owner,next.id,next.kind);
    return json(await runWork(next.owner,next.id));
  }catch(error){return failure(error);}
}
