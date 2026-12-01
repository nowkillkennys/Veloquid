// Optional internal dispatcher. Not started by the default compose profile.
const key=process.env.VELOQUID_BANKING_WORKER_KEY||"";
if(process.env.VELOQUID_BANKING_ENABLED!=="true"||!/^[a-f0-9]{64}$/.test(key)) {
  throw new Error("Bank worker remains disabled or unconfigured");
}
let stopped=false,controller;
for(const name of ["SIGINT","SIGTERM"])process.on(name,()=>{stopped=true;controller?.abort();});
while(!stopped) {
  controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),55000);
  try {
    // Fixed internal app destination; no financial bodies or keys in logs.
    const response=await fetch("http://app:3000/api/banking/worker",{method:"POST",headers:{"X-Veloquid-Worker-Key":key},signal:controller.signal,redirect:"error"});
    if(!response.ok)process.stderr.write("Bank worker dispatcher unavailable; connection state retained.\n");
    await response.body?.cancel();
  } catch {if(!stopped)process.stderr.write("Bank worker dispatcher interrupted; queued work retained.\n");}
  finally {clearTimeout(timeout);}
  if(!stopped)await new Promise(resolve=>{const timer=setTimeout(resolve,30000);const done=()=>{clearTimeout(timer);resolve();};controller.signal.addEventListener("abort",done,{once:true});});
}
