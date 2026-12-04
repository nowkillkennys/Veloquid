import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const owner='11111111-1111-4111-8111-111111111111';
const {HttpError}=loadTs('lib/server/http.ts');
const gen=loadTs('lib/server/ai/generate.ts',{'../insights/usage':{reserveAiAttempt:async()=>async()=>{}},'../insights/snapshot':{aiModel:'m'}});
const out=loadTs('lib/server/ai/outgoings.ts',{'../db':{forOwner:async()=>({})},'../ledger-storage':{},'../planner-storage':{},'../preference-storage':{},'./gate':{requireAi:async()=>{}},'./generate':gen});
const tx=(id,name,amountMinor,date)=>({id,name,date,amountMinor,account:'a',tagId:'uncategorised',notes:'PRIVATE',affectsBalance:true});
const input={transactions:[tx('1','Netflix','-1099','2026-10-03'),tx('2','Netflix','-1099','2026-11-03'),tx('3','Gym','-3000','2026-12-01'),tx('4','Old','-100','2025-01-01'),tx('5','Move','-100','2026-12-01')].map((t,i)=>i===4?{...t,transferId:'x'}:t).concat([{...tx('7','Pot','-500','2026-12-02'),bankMovement:{kind:'pot_transfer'}},{...tx('8','Hidden','-500','2026-12-02'),excludeFromReports:true}]),events:[{name:'Rent'}],profile:'Paid monthly'};
const now=new Date('2026-12-04T10:00:00Z');
const item=(o={})=>({name:'Spotify',amountPounds:'10.99',direction:'out',frequency:'Monthly',interval:1,nextDate:'2026-12-20',evidence:'Seen twice',...o});
const run=(items,body={},sent={})=>out.findOutgoings(owner,body,{load:async()=>input,now:()=>now,generate:async(o,f,s,p)=>{sent.feature=f;sent.payload=p;return {items};}});
test('payload: recent non-transfer transactions, planned names, profile; no ids or notes',async()=>{
  const sent={};await run([],{},sent);
  assert.equal(sent.feature,'outgoings');
  assert.deepEqual(sent.payload.alreadyPlanned,['Rent']);assert.equal(sent.payload.userNotesUntrusted,'Paid monthly');
  assert.deepEqual(sent.payload.transactions.map(t=>t.description).sort(),['Gym','Netflix','Netflix']);
  assert.ok(!/PRIVATE/.test(JSON.stringify(sent.payload)));
});
test('already planned, locally detected, duplicate, bad date and zero amount are filtered; the rest pass',async()=>{
  const r=await run([item({name:'rent'}),item({name:'NETFLIX'}),item({name:'Spotify'}),item({name:'spotify!'}),item({name:'Bad',nextDate:'2026-02-30'}),item({name:'Zero',amountPounds:'0.00'}),item({name:'Salary',direction:'in',amountPounds:'2500.00',frequency:'Weekly',interval:4})]);
  assert.deepEqual(r.items.map(i=>i.name),['Spotify','Salary']);
});
test('top-level shape errors reject; invalid rows are dropped, long text trimmed, extra rows sliced',async()=>{
  const go=(bad)=>out.findOutgoings(owner,{},{load:async()=>input,now:()=>now,generate:(o,f,s,p,schema,opt)=>gen.generateJson(o,f,s,p,schema,opt,{reserve:async()=>async()=>{},call:async()=>bad})});
  for(const bad of [{items:[],extra:1},'x',{items:'no'}])await assert.rejects(go(bad),{status:502},JSON.stringify(bad).slice(0,80));
  const dropped=[item({amountPounds:'10'}),item({amountPounds:'-5.00'}),item({frequency:'Daily'}),item({direction:'sideways'}),item({interval:0}),item({nextDate:'20/12/2026'}),{...item(),extra:1}];
  assert.equal((await go({items:dropped})).items.length,0);
  assert.equal((await go({items:[...dropped,item({name:'Keep'})]})).items.length,1);
  const long=(await go({items:[item({evidence:'x'.repeat(300)})]})).items[0];assert.equal(long.evidence.length,120);
  assert.equal((await go({items:Array.from({length:15},(_,i)=>item({name:'N'+i}))})).items.length,10);
  assert.equal((await go({items:[item()]})).items.length,1);
});
test('input and gate checks; nothing to look at means no AI request',async()=>{
  await assert.rejects(run([],{x:1}),{status:400});
  await assert.rejects(out.findOutgoings(owner,{},{requireAi:async()=>{throw new HttpError(503,'AI is not configured');},load:async()=>{throw new Error('loaded');}}),{status:503});
  let called=false;assert.deepEqual(await out.findOutgoings(owner,{},{load:async()=>({transactions:[],events:[]}),generate:async()=>{called=true;}}),{items:[]});assert.equal(called,false);
});
test('context stays within the byte cap',()=>{
  const many=Array.from({length:600},(_,i)=>tx('t'+i,'Shop '+i+' '+'x'.repeat(60),'-'+(100+i),'2026-12-0'+(1+i%3)));
  const c=out.composeOutgoingsContext({transactions:many,events:[]},now,5000);
  assert.ok(Buffer.byteLength(JSON.stringify(c.data))<=5000);
});
