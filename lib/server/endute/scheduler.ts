import {enduteOwner} from './configuration';
import {runEnduteWorker} from './worker';
// In-process timer (no external cron), same pattern as the push scheduler. Does nothing unless Endute is configured.
// Every 10 minutes it drains the durable webhook queue and runs the 2-hour poll when due. Never touches sessions.
const state=globalThis as unknown as {__veloquidEndute?:ReturnType<typeof setInterval>};
export function startEnduteScheduler(){
 const owner=enduteOwner();if(!owner||state.__veloquidEndute)return;
 const tick=()=>{void runEnduteWorker(owner).catch(()=>{});};
 setTimeout(tick,90_000).unref();state.__veloquidEndute=setInterval(tick,600_000);state.__veloquidEndute.unref();
}
