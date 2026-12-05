// Reproducible isolated verification. Only generated veloquid-check-* projects
// and their disposable volume are removed. Normal app/config/volume is untouched.
import {spawnSync} from 'node:child_process';
import {readFile,rm,access,mkdir} from 'node:fs/promises';
const folder='.local/verification';
await mkdir(folder,{recursive:true,mode:0o700});
function run(cmd,args){const result=spawnSync(cmd,args,{stdio:'inherit'});if(result.error||result.status!==0)throw new Error('Verification command failed; inspect its output.');}
try{await access(folder+'/state.json');throw new Error('An existing disposable verification run needs finishing first; no containers were changed.');}
catch(error){if(error.code!=='ENOENT')throw error;}
run(process.execPath,['scripts/prepare-verification.mjs']);
const state=JSON.parse(await readFile(folder+'/state.json','utf8'));
if(!/^veloquid-check-[a-f0-9]{8}$/.test(state.project)||state.config!==folder+'/compose.env'||state.compose!=='compose.verification.yml')throw new Error('Invalid disposable verification scope');
const compose=['compose','-p',state.project,'--env-file',state.config,'-f',state.compose];
let failure;
try{
 run('docker',['build','--target','app','-t','veloquid-app','.']);
 run('docker',['build','--target','extractor','-t','veloquid-extractor','.']);
 run('docker',[...compose,'up','-d','--wait','db','app','extractor','ingress']);
 run('docker',[...compose,'run','--rm','--no-deps','verify','--test','--test-concurrency=1','tests/auto-tags.test.mjs','tests/auto-tags-storage.test.mjs','tests/monzo-pot-labels.test.mjs','tests/monzo-scheduler.test.mjs','tests/monzo-screen-model.test.mjs','tests/bank-hub-model.test.mjs','tests/monzo-background-auth.test.mjs','tests/monzo-combined.test.mjs','tests/monzo-return-navigation.test.mjs','tests/monzo-feed-ownership.test.mjs','tests/monzo-setup.test.mjs','tests/monzo-imports.test.mjs','tests/monzo-oauth.test.mjs','tests/monzo-session.test.mjs','tests/monzo-client.test.mjs','tests/monzo-storage.test.mjs','tests/banking.test.mjs','tests/provider-adapters.test.mjs','tests/bank-storage.test.mjs','tests/planner-boundaries.test.mjs','tests/backup-format.test.mjs','tests/integration.test.mjs','tests/session-boundaries.test.mjs','tests/pdf-boundaries.test.mjs','tests/pdf-api.test.mjs','tests/pdf-worker-unit.test.mjs','tests/pdf-ocr.test.mjs','tests/statement-ui.test.mjs','tests/detail-navigation.test.mjs','tests/gemini-connection.test.mjs','tests/insight-calculations.test.mjs','tests/insight-api.test.mjs','tests/insight-ai.test.mjs','tests/insight-integration.test.mjs','tests/card-catalogue.test.mjs','tests/institution-logos.test.mjs','tests/account-command-client.test.mjs','tests/mixed-rates.test.mjs','tests/provider-access.test.mjs','tests/endute-client.test.mjs','tests/endute-sync.test.mjs','tests/endute-webhook.test.mjs','tests/endute-review-fixes.test.mjs','tests/endute-real-shape.test.mjs','tests/endute-setup.test.mjs','tests/push-events.test.mjs','tests/preferences-push.test.mjs','tests/security-status.test.mjs']);
 // Route-level unit tests load app/api source, which the app image doesn't contain, and the Home/theme unit tests: run them on the host.
 run(process.execPath,['--test','tests/push-routes.test.mjs','tests/endute-webhook-route.test.mjs','tests/return-path.test.mjs','tests/edge-swipe.test.mjs','tests/home-tidy.test.mjs','tests/display-name.test.mjs','tests/bills-tidy.test.mjs','tests/spending-tidy.test.mjs','tests/accounts-tidy.test.mjs','tests/ui-theme.test.mjs']);
 run(process.execPath,['scripts/verify-extractor-isolation.mjs']);
 run(process.execPath,['scripts/verify-backup-restore.mjs']);
}catch(error){failure=error;}
finally{
 // Fail closed: retain the generated scope file if Docker cleanup failed so it
 // can be inspected/resumed; never broaden cleanup to unrelated projects.
 try{
  run('docker',[...compose,'down','--volumes','--remove-orphans']);
  await rm(state.config);await rm(folder+'/state.json');
 }catch(error){failure??=error;}
}
if(failure)throw failure;
console.log('Verification passed; disposable containers, volume and configuration removed.');
