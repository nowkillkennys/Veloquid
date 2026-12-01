import { requireUser } from "@/lib/server/auth";
import { HttpError, json, failure, readWrite, onlyFields, uuid } from "@/lib/server/http";
import { requireBankingRelease } from "@/lib/server/banking/configuration";
import { beginConnection, finishConnection, discover, mapAccounts, queueWork, runWork, applyObservedBalance, findAttemptForState } from "@/lib/server/banking/service";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request:Request) {
  try {
    const user=await requireUser();
    if(request.headers.get("x-veloquid-owner")!==user.id) throw new HttpError(409,"Sign-in changed. Reload your workspace.");
    requireBankingRelease();
    const body=await readWrite(request,65536),owner=user.id;
    const positive=(v:unknown)=>{if(typeof v!=="number"||!Number.isSafeInteger(v)||v<1) throw new HttpError(400,"Current version required");return v;};
    switch(body.action) {
      case "start": {
        onlyFields(body,["action","provider","environment"]);
        if(!["plaid","enable-banking"].includes(String(body.provider))||!["sandbox","production"].includes(String(body.environment))) throw new HttpError(400,"Choose a provider and environment");
        return json(await beginConnection(owner,body.provider as "plaid"|"enable-banking",body.environment as "sandbox"|"production"));
      }
      case "finish": {
        onlyFields(body,["action","attemptId","state","provider","publicToken","code"]);
        if(typeof body.state!=="string"||!/^[-_A-Za-z0-9]{43}$/.test(body.state)) throw new HttpError(400,"Invalid authorisation state");
        const attemptId=body.attemptId?uuid(body.attemptId):await findAttemptForState(owner,body.state);
        if(body.provider==="plaid"&&typeof body.publicToken==="string"&&body.publicToken.length<=2048)
          return json(await finishConnection(owner,attemptId,body.state,{provider:"plaid",publicToken:body.publicToken}));
        if(body.provider==="enable-banking"&&typeof body.code==="string"&&body.code.length>0&&body.code.length<=4096)
          return json(await finishConnection(owner,attemptId,body.state,{provider:"enable-banking",code:body.code}));
        throw new HttpError(400,"Invalid provider authorisation result");
      }
      case "discover": onlyFields(body,["action","id"]);return json(await discover(owner,uuid(body.id)));
      case "map": {
        onlyFields(body,["action","id","runtimeVersion","choices"]);
        if(!Array.isArray(body.choices)||body.choices.length>100) throw new HttpError(400,"Choose accounts to match");
        const choices=body.choices.map(v=>{
          if(!v||typeof v!=="object"||Array.isArray(v)) throw new HttpError(400,"Invalid account choice");
          const row=v as Record<string,unknown>;onlyFields(row,["choiceId","accountId","accountVersion"]);
          if(typeof row.choiceId!=="string"||!/^[a-f0-9]{64}$/.test(row.choiceId)) throw new HttpError(400,"Invalid account choice");
          return {choiceId:row.choiceId,accountId:uuid(row.accountId),accountVersion:positive(row.accountVersion)};
        });
        return json(await mapAccounts(owner,uuid(body.id),positive(body.runtimeVersion),choices));
      }
      case "sync": case "disconnect":
        onlyFields(body,["action","id"]);await queueWork(owner,uuid(body.id),body.action==="sync"?"sync":"revoke");return json({queued:true});
      case "work": onlyFields(body,["action","id"]);return json(await runWork(owner,uuid(body.id)));
      case "balance":
        onlyFields(body,["action","id","choiceId","accountVersion","runtimeVersion"]);
        if(typeof body.choiceId!=="string"||!/^[a-f0-9]{64}$/.test(body.choiceId)) throw new HttpError(400,"Invalid account choice");
        await applyObservedBalance(owner,uuid(body.id),body.choiceId,positive(body.accountVersion),positive(body.runtimeVersion));return json({applied:true});
      default: throw new HttpError(400,"Unknown bank connection command");
    }
  } catch(error) {return failure(error);}
}
