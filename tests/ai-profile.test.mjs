import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const owner='11111111-1111-4111-8111-111111111111';
let row,stored,queries=[],failStore=false;
const mod=()=>loadTs('lib/server/ai/profile.ts',{
  '../db':{forOwner:async(o,work)=>work({query:async(q,a)=>{queries.push([q,a]);return {rows:[]};}})},
  '../preference-storage':{loadPreferences:async()=>row,storePreferences:async(c,o,v,d)=>{if(failStore)throw new Error('version conflict');stored={v,d};return v+1;}},
});
const {saveAiProfile,cleanProfile}=mod();
const now=new Date('2026-12-04T10:00:00Z');
const prefs=(extra={})=>({version:3,data:{view:'auto',feedback:'draft',institutions:[],payday:{mode:'auto',next:'',frequency:'monthly'},...extra}});
test('cleanProfile bounds and trims',()=>{
  assert.equal(cleanProfile('  hi  '),'hi');assert.equal(cleanProfile(''),null);assert.equal(cleanProfile('x'.repeat(2001)),null);assert.equal(cleanProfile(5),null);assert.equal(cleanProfile('x'.repeat(2000)).length,2000);
});
test('writes the profile, preserving every other field and the version, under the planning lock',async()=>{
  row=prefs({automaticAi:true,moneyProfileLocked:false});stored=null;queries=[];
  assert.equal(await saveAiProfile(owner,' Paid on 28th ',now),true);
  assert.equal(stored.v,3);
  assert.deepEqual(stored.d,{...row.data,moneyProfile:{notes:'Paid on 28th',updatedAt:'2026-12-04T10:00:00.000Z',aiWritten:true}});
  assert.deepEqual(queries[0][1],['planning:'+owner]);
});
test('locked, automatic AI off, or no saved preferences: no write',async()=>{
  for(const r of [prefs({moneyProfileLocked:true}),prefs({automaticAi:false}),null]){row=r;stored=null;assert.equal(await saveAiProfile(owner,'notes',now),false);assert.equal(stored,null);}
});
test('invalid text is never written',async()=>{row=prefs();stored=null;assert.equal(await saveAiProfile(owner,'',now),false);assert.equal(await saveAiProfile(owner,'x'.repeat(2001),now),false);assert.equal(stored,null);});
test('a conflict or storage failure is skipped silently',async()=>{row=prefs();failStore=true;assert.equal(await saveAiProfile(owner,'notes',now),false);failStore=false;});

// Insight-card generation: only saves when the service says so, and never blocks the cards.
import {loadTs as load2} from './helpers/load-ts.mjs';
const gen=load2('lib/server/ai/generate.ts',{'../insights/usage':{reserveAiAttempt:async()=>async()=>{}},'../insights/snapshot':{aiModel:'m'}});
const service=load2('lib/server/ai/service.ts',{'../db':{forOwner:async()=>({})},'./gate':{aiConfigured:()=>true,aiDecision:async()=>'ok',requireAi:async()=>{}},'./generate':gen,'./context':{buildAiContext:async()=>({})},'../insights/usage':{AI_DAILY_LIMIT:10},'./profile':{saveAiProfile:async()=>false,PROFILE_MAX:2000}});
const cards=(extra={})=>({cards:[{title:'A',body:'one',route:'none'},{title:'B',body:'two',route:'none'}],...extra});
const via=(out)=>(o,f,s,p,schema,opt)=>gen.generateJson(o,f,s,p,schema,opt,{reserve:async()=>async()=>{},call:async()=>out});
test('profileUpdate from the model is handed to the save; absent means no save; cards still returned if save throws',async()=>{
  const saved=[];
  service.clearAiCards();
  let r=await service.aiInsights(owner,{},{generate:via(cards({profileUpdate:'Paid on 28th'})),saveProfile:async(o,n)=>{saved.push([o,n]);return true;},now:()=>now});
  assert.deepEqual(saved,[[owner,'Paid on 28th']]);assert.equal(r.cards.length,2);assert.ok(!('profileUpdate' in r));
  service.clearAiCards();saved.length=0;
  await service.aiInsights(owner,{},{generate:via(cards()),saveProfile:async()=>{saved.push(1);},now:()=>now});assert.equal(saved.length,0);
  service.clearAiCards();
  r=await service.aiInsights(owner,{},{generate:via(cards({profileUpdate:'x'})),saveProfile:async()=>{throw new Error('boom');},now:()=>now});assert.equal(r.cards.length,2);
  service.clearAiCards();
  await assert.rejects(service.aiInsights(owner,{},{generate:via(cards({profileUpdate:'x'.repeat(2001)})),saveProfile:async()=>{saved.push('bad');return true;},now:()=>now}),{status:502});
});
test('gate refusal (AI off or unconfigured) happens before any generation or save',async()=>{
  const s2=load2('lib/server/ai/service.ts',{'../db':{forOwner:async()=>({})},'./gate':{aiConfigured:()=>true,aiDecision:async()=>'off',requireAi:async()=>{const {HttpError}=load2('lib/server/http.ts');throw new HttpError(403,'off');}},'./generate':gen,'./context':{buildAiContext:async()=>({})},'../insights/usage':{AI_DAILY_LIMIT:10},'./profile':{saveAiProfile:async()=>true,PROFILE_MAX:2000}});
  let touched=false;
  await assert.rejects(s2.aiInsights(owner,{},{generate:async()=>{touched=true;return cards({profileUpdate:'x'});},saveProfile:async()=>{touched=true;}}),{status:403});
  assert.equal(touched,false);
});
