import test from 'node:test';import assert from 'node:assert/strict';import {loadTs} from './helpers/load-ts.mjs';
const m=loadTs('lib/monzo/model.ts'),cl=loadTs('lib/client/monzo.ts');
const id='11111111-1111-4111-8111-111111111111',a='22222222-2222-4222-8222-222222222222',b='33333333-3333-4333-8333-333333333333';
const conn=(o={})=>({id,version:1,phase:'connected',updatedAt:'2026-12-02T00:00:00Z',...o});
test('cash is exact pennies, with sign and grouping',()=>{assert.equal(m.cash('12345'),'£123.45');assert.equal(m.cash('-5'),'-£0.05');assert.equal(m.cash('123456789'),'£1,234,567.89');assert.equal(m.cash('0'),'£0.00');});
test('relative times match the legacy wording',()=>{const now=Date.parse('2026-12-02T12:00:00Z');assert.equal(m.ago(null,now),'not yet');assert.equal(m.ago('2026-12-02T11:59:40Z',now),'just now');assert.equal(m.ago('2026-12-02T11:55:00Z',now),'5 min ago');assert.equal(m.ago('2026-12-02T09:00:00Z',now),'3 h ago');});
test('the shown connection is the selected, else connected, else awaiting approval, else latest',()=>{
 const s={ready:true,connections:[conn({id:'x',phase:'disconnected'}),conn({id:'y',phase:'awaiting_approval'}),conn({id:'z',phase:'connected'})]};
 assert.equal(m.pickConnection(s,'x').id,'x');assert.equal(m.pickConnection(s,'').id,'z');
 assert.equal(m.pickConnection({ready:true,connections:[conn({id:'x',phase:'disconnected'}),conn({id:'y',phase:'awaiting_approval'})]},'').id,'y');
 assert.equal(m.pickConnection({ready:true,connections:[conn({id:'x',phase:'disconnected'}),conn({id:'w',phase:'reconnect'})]},'').id,'w');assert.equal(m.pickConnection(null,''),undefined);
});
test('a refreshed server version replaces the stale one so an approval retry sends the safe version',()=>{
 let s={ready:true,connections:[conn({phase:'awaiting_approval',version:1})]};s=m.withConnection(s,conn({phase:'awaiting_approval',version:3}));
 assert.equal(s.connections.length,1);assert.equal(m.pickConnection(s,'').version,3);
 assert.equal(m.withConnection(null,conn()).ready,true);
});
test('authorise is offered only when there is nothing active, and sync errors keep the legacy re-approve text',()=>{
 for(const p of ['disconnected','reconnect','revocation_uncertain'])assert.equal(m.reauthorise(conn({phase:p})),true);
 assert.equal(m.reauthorise(undefined),true);assert.equal(m.reauthorise(conn()),false);assert.equal(m.reauthorise(conn({phase:'awaiting_approval'})),false);
 assert.match(m.syncErrorText('permission'),/re-approve access \(this happens roughly every 90 days\)/);assert.match(m.syncErrorText('rate_limit'),/slow down/);assert.match(m.syncErrorText('review_required'),/Review accounts & import/);assert.equal(m.syncErrorText('provider_unavailable'),'provider unavailable');
});
const discovery={connection:conn(),choices:[
 {choiceId:'c1',parentChoiceId:null,accountId:null,name:'Main',kind:'current',availableMinor:'10000'},
 {choiceId:'p1',parentChoiceId:'c1',accountId:b,name:'Holiday',kind:'pot',availableMinor:'2500'},
 {choiceId:'p2',parentChoiceId:'c1',accountId:null,name:'Gone',kind:'pot',availableMinor:'0',disabled:true},
 {choiceId:'p3',parentChoiceId:'c1',accountId:'lost',name:'Orphan',kind:'pot',availableMinor:'0'}],
 accounts:[{id:a,name:'My current',kind:'current',version:4},{id:b,name:'Holiday saved',kind:'savings',version:2},{id:'s',name:'Spare savings',kind:'savings',version:1}]};
test('match options exclude already-linked accounts and use the right kind; disabled/unavailable choices are not selectable',()=>{
 assert.deepEqual(m.matchOptions(discovery,discovery.choices[0]).map(x=>x.id),[a]);assert.deepEqual(m.matchOptions(discovery,discovery.choices[2]).map(x=>x.id),['s']);
 assert.equal(m.choiceState(discovery,discovery.choices[1]).linked.name,'Holiday saved');assert.equal(m.choiceState(discovery,discovery.choices[1]).parent.name,'Main');
 assert.equal(m.choiceState(discovery,discovery.choices[2]).disabled,true);assert.equal(m.choiceState(discovery,discovery.choices[3]).disabled,true);assert.equal(m.choiceState(discovery,discovery.choices[0]).disabled,false);
});
test('the combined selection body is exactly the legacy command',()=>{
 const body=m.buildCombinedBody(conn({version:7}),discovery,{days:30,picked:['c1','p1'],name:{c1:'Main',p1:'Holiday saved'},target:{c1:a,p1:b}});
 assert.deepEqual(body,{id,version:7,days:30,selections:[{choiceId:'c1',accountId:a,accountVersion:4,name:'Main'},{choiceId:'p1',accountId:b,accountVersion:2,name:'Holiday saved'}]});
 const fresh=m.buildCombinedBody(conn(),discovery,{days:90,picked:['c1'],name:{c1:'Main'},target:{c1:''}});assert.deepEqual(fresh.selections,[{choiceId:'c1',accountId:null,accountVersion:null,name:'Main'}]);
});
const bundle={connection:conn({version:9}),previewId:'44444444-4444-4444-8444-444444444444',digest:'a'.repeat(64),days:30,accounts:[],rows:[{rowId:'r1',date:'2026-12-01',description:'x',amountMinor:'-100',status:'booked',excludeFromReports:true},{rowId:'r2',date:'2026-12-01',description:'y',amountMinor:'-200',status:'pending'}]};
test('ONE combined confirmation: nothing is built until the review acknowledgement, then the exact command',()=>{
 const form={rows:['r1'],exclude:m.initialExclusions(bundle),automatic:true,categorise:false,reviewed:false};
 assert.equal(m.buildConfirmBody(bundle,form),null);
 assert.deepEqual(m.buildConfirmBody(bundle,{...form,reviewed:true}),{id,version:9,previewId:bundle.previewId,digest:bundle.digest,autoRefresh:true,acknowledgeCombined:true,rows:[{rowId:'r1',excludeFromReports:true}]});
 const c=m.buildConfirmBody(bundle,{...form,reviewed:true,categorise:true,automatic:false,exclude:{r1:false}});assert.equal(c.applyCategoriesToExisting,true);assert.equal(c.autoRefresh,false);assert.equal(c.rows[0].excludeFromReports,false);
 assert.deepEqual(m.initialExclusions(bundle),{r1:true,r2:false});
});
test('automatic refresh defaults on for a new import and keeps an existing connection setting',()=>{assert.equal(m.automaticDefault(conn()),true);assert.equal(m.automaticDefault(conn({sync:{enabled:false,lastSuccessAt:null,error:null}})),false);assert.equal(m.automaticDefault(conn({sync:{enabled:true,lastSuccessAt:null,error:null}})),true);});
test('only Monzo\'s own https origin may be opened for authorisation',()=>{
 assert.equal(m.monzoAuthorisationUrl('https://auth.monzo.com/?client_id=x'),'https://auth.monzo.com/?client_id=x');
 for(const bad of ['https://auth.monzo.com.evil.test/','http://auth.monzo.com/','https://evil.test/','javascript:alert(1)'])assert.throws(()=>m.monzoAuthorisationUrl(bad),bad);
});
test('result and confirmation wording is the legacy wording',()=>{
 assert.match(m.SYNC_RESULT({}),/refreshed\.$/);assert.match(m.SYNC_RESULT({skipped:true}),/not due yet/);assert.match(m.SYNC_RESULT({needsReview:true}),/need review/);
 assert.equal(m.CATEGORISE_RESULT({categorised:3,named:1}),'Categorised 3 existing entries and named 1 payees from Monzo.');
 assert.equal(m.INSTANT_RESULT({accounts:1,added:0}),'Instant updates are on for 1 Monzo account (0 newly registered).');assert.equal(m.INSTANT_RESULT({accounts:2,added:2}),'Instant updates are on for 2 Monzo accounts (2 newly registered).');
 assert.match(m.INSTANT_CONFIRM,/registers a webhook with Monzo\. A notification only triggers a normal sync; nothing in it is saved\./);assert.match(m.CATEGORISE_CONFIRM,/Take a backup first/);assert.match(m.DISCONNECT_CONFIRM,/Saved accounts and history remain/);
});
test('guided connect: approval checks up to 36 times, then discover, then stage once; never saves',()=>{
 const g=o=>m.guideStep({c:conn(),tries:0,discovered:false,bundled:false,autoStaged:false,...o});
 assert.equal(g({c:conn({phase:'awaiting_approval'})}),'approval');assert.equal(g({c:conn({phase:'awaiting_approval'}),tries:36}),null);
 assert.equal(g({}),'discover');assert.equal(g({tries:40}),null);assert.equal(g({discovered:true}),'stage');assert.equal(g({discovered:true,autoStaged:true}),null);assert.equal(g({discovered:true,bundled:true}),null);
 assert.equal(g({c:conn({sync:{enabled:true,lastSuccessAt:null,error:null}})}),null);assert.equal(g({c:undefined}),null);assert.equal(g({c:conn({phase:'disconnected'})}),null);
});
test('the return marker is consumed once and other query parts survive',()=>{
 assert.deepEqual(m.consumeReturnMarker('?monzo_return=1'),{isReturn:true,search:''});assert.deepEqual(m.consumeReturnMarker('?account=1&monzo_return=1'),{isReturn:true,search:'?account=1'});
 assert.deepEqual(m.consumeReturnMarker(''),{isReturn:false,search:''});
});

// ---- client: idempotent saves, definitive rejections release the draft ----
function install(handlers){
 const calls=[],store=new Map();
 globalThis.location={replace:u=>calls.push(['replace',u])};
 globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 globalThis.fetch=async(url,init={})=>{calls.push([init.method||'GET',url,init.headers,init.body]);const h=handlers.shift();if(h instanceof Error)throw h;return {ok:h.status<300,status:h.status,json:async()=>h.body??{}};};
 return {calls,store};
}
test('a save sends one idempotency key and the owner header, keeps only the UUID in storage, and clears it on success',async()=>{
 const {calls,store}=install([{status:200,body:{connection:{id}}}]);const attempt={current:null};
 const r=await cl.saveMonzo('u1',attempt,'confirm',{id,x:1});assert.deepEqual(r,{connection:{id}});
 assert.equal(calls[0][1],'/api/monzo/confirm');assert.equal(calls[0][2]['X-Veloquid-Owner'],'u1');assert.match(calls[0][2]['Idempotency-Key'],/^[0-9a-f-]{36}$/);assert.equal(store.size,0);assert.equal(attempt.current,null);
});
test('definitively rejected saves release the draft so corrected choices can submit; uncertain ones keep it',async()=>{
 const {calls,store}=install([{status:400,body:{error:'Invalid reviewed draft'},},{status:200,body:{ok:1}}]);const attempt={current:null};
 await assert.rejects(cl.saveMonzo('u1',attempt,'confirm',{v:1}),e=>e.status===400&&/Invalid reviewed draft/.test(e.message));assert.equal(attempt.current,null);assert.equal(store.size,0);
 await cl.saveMonzo('u1',attempt,'confirm',{v:2});assert.equal(calls.length,2);assert.notEqual(calls[0][2]['Idempotency-Key'],undefined);
 const second=install([{status:500,body:{error:'boom'}},{status:200,body:{}}]);const a2={current:null};
 await assert.rejects(cl.saveMonzo('u1',a2,'confirm',{v:1}));assert.ok(a2.current);assert.equal(second.store.size,1);const key=a2.current.key;
 await assert.rejects(cl.saveMonzo('u1',a2,'confirm',{v:2}),/Retry the pending save/);
 await cl.saveMonzo('u1',a2,'confirm',{v:1});assert.equal(second.calls[1][2]['Idempotency-Key'],key);assert.equal(second.store.size,0);
});
test('an interrupted save is resolved from its receipt and the stored key cleared',async()=>{
 const {calls,store}=install([{status:200,body:{receipt:{ok:true}}}]);store.set('veloquid-monzo-command:u1',a);
 assert.equal(cl.storedPendingKey('u1'),a);assert.equal(await cl.resolveStored('u1',a),true);assert.match(calls[0][1],/\/api\/accounts\?command=/);assert.equal(store.size,0);
 store.set('veloquid-monzo-command:u1','not-a-uuid');assert.equal(cl.storedPendingKey('u1'),'');assert.equal(store.size,0);
});
test('a changed sign-in sends the user to login and background status reads use the non-touching header',async()=>{
 const {calls}=install([{status:200,body:{ready:true,connections:[]}},{status:409,body:{error:'Sign-in changed. Reload your workspace.'}}]);
 await cl.readStatus('u1',true);assert.equal(calls[0][2]['X-Veloquid-Background'],'true');
 await assert.rejects(cl.postMonzo('u1','refresh',{}),e=>cl.isSignedOut(e));assert.deepEqual(calls.at(-1),['replace','/login']);
});
