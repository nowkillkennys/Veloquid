import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const owner='11111111-1111-4111-8111-111111111111',other='33333333-3333-4333-8333-333333333333';
let gateError=null;const seen=[];
const {HttpError}=loadTs('lib/server/http.ts');
let released=0;
const reserve=async()=>()=>{released++;};
const gen=loadTs('lib/server/ai/generate.ts',{'../insights/usage':{reserveAiAttempt:reserve},'../insights/snapshot':{aiModel:'test-model'}});
const service=loadTs('lib/server/ai/service.ts',{
  '../db':{forOwner:async()=>({})},
  './gate':{aiConfigured:()=>true,aiDecision:async()=>'ok',requireAi:async()=>{seen.push('gate');if(gateError)throw gateError;}},
  './generate':gen,
  './context':{buildAiContext:async(o)=>{seen.push('context:'+o);return {today:'2026-12-04'};}},
  './profile':{saveAiProfile:async()=>false,PROFILE_MAX:2000},
  '../insights/usage':{AI_DAILY_LIMIT:10},
});
const viaModel=(call)=>(o,f,s,p,schema,opt)=>gen.generateJson(o,f,s,p,schema,opt,{reserve,call:async(...a)=>{seen.push('model');return call(...a);}});
const good=(out)=>viaModel(async()=>out);
test('gate is checked first and refusal stops everything',async()=>{
  seen.length=0;gateError=new HttpError(403,'Automatic AI is off');
  await assert.rejects(service.askAi(owner,{question:'hi',screen:'#dashboard'},{generate:good({})}),{status:403});
  await assert.rejects(service.aiInsights(owner,{},{generate:good({})}),{status:403});
  assert.deepEqual(seen,['gate','gate']);
  gateError=new HttpError(503,'AI is not configured');
  await assert.rejects(service.askAi(owner,{question:'hi',screen:'#dashboard'},{generate:good({})}),{status:503});
  gateError=null;
});
test('ask validates input',async()=>{
  const deps={generate:good({answer:'ok',suggestions:[]})};
  for(const bad of [{},{question:'',screen:'#dashboard'},{question:' ',screen:'#dashboard'},{question:'x'.repeat(501),screen:'#dashboard'},{question:'hi',screen:'#evil'},{question:'hi',screen:'#dashboard',extra:1},{question:5,screen:'#dashboard'}])
    await assert.rejects(service.askAi(owner,bad,deps),{status:400},JSON.stringify(bad));
  const r=await service.askAi(owner,{question:' hello ',screen:'#budgets'},{generate:good({answer:'Fine',suggestions:[{label:'Budgets',route:'#budgets'}]})});
  assert.deepEqual(r,{answer:'Fine',suggestions:[{label:'Budgets',route:'#budgets'}]});
});
test('ask sends the question, screen and server-built context only',async()=>{
  let sent;
  await service.askAi(owner,{question:'q',screen:'#dashboard'},{generate:async(o,f,s,p,schema)=>{sent=p;return {answer:'a',suggestions:[]};}});
  assert.deepEqual(Object.keys(sent).sort(),['allowedRoutes','context','question','screen']);
  assert.deepEqual(sent.context,{today:'2026-12-04'});
  await assert.rejects(service.askAi(owner,{question:'q',screen:'#dashboard',context:{balance:'1'}},{generate:good({})}),{status:400}); // client-sent data refused
});
test('schema-invalid or non-whitelisted model output is rejected without leaking',async()=>{
  // Over-long text is trimmed, extra suggestions/fields dropped and missing suggestions default to []; unsafe routes and non-objects are rejected.
  const lenient=await service.askAi(owner,{question:'q',screen:'#dashboard'},{generate:good({answer:'x'.repeat(1500),suggestions:[{label:'a',route:'#dashboard'},{label:'b',route:'#accounts'},{label:'c',route:'#budgets'},{label:'d',route:'#planner'}],extra:1})});
  assert.equal(lenient.answer.length,1200);assert.equal(lenient.suggestions.length,3);assert.equal('extra' in lenient,false);
  assert.deepEqual((await service.askAi(owner,{question:'q',screen:'#dashboard'},{generate:good({answer:'ok'})})).suggestions,[]);
  const bads=[{answer:'ok',suggestions:[{label:'x',route:'https://evil.example'}]},{answer:'',suggestions:[]},'text',null,{suggestions:[]}];
  for(const bad of bads){released=0;await assert.rejects(service.askAi(owner,{question:'q',screen:'#dashboard'},{generate:good(bad)}),e=>e.status===502&&!/evil/.test(e.message));assert.equal(released,1);}
  const rec=gen.recentAiRequests(owner);assert.ok(rec.length>0&&rec.every(r=>Object.keys(r).sort().join()==='at,feature,ok'));
});
test('payload over 32000 bytes is refused before any attempt is reserved',async()=>{
  released=0;await assert.rejects(gen.generateJson(owner,'ask','s',{big:'x'.repeat(32001)},{safeParse:()=>({success:true})},{maxOutputTokens:10},{reserve:async()=>{throw new Error('reserved');},call:async()=>({})}),{status:413});
});
test('recent request metadata is per owner, newest first, capped at 20',()=>{
  for(let i=0;i<25;i++)gen.recordAiRequest(other,'ask',i%2===0,new Date(Date.UTC(2026,11,4,10,i)));
  const r=gen.recentAiRequests(other);assert.equal(r.length,20);assert.equal(r[0].at,'2026-12-04T10:24:00.000Z');
  assert.equal(gen.recentAiRequests('44444444-4444-4444-8444-444444444444').length,0);
});
const cards={cards:[{title:'A',body:'one',route:'#budgets'},{title:'B',body:'two',route:'none'}]};
test('insight cards: generated once per UTC day, one refresh, route none removed',async()=>{
  (service.clearAiCards(),gen.clearAiFeatureUse());let n=0;const generate=async(...a)=>{n++;return good(cards)(...a);};
  const day1=()=>new Date('2026-12-04T09:00:00Z'),day2=()=>new Date('2026-12-05T00:00:01Z');
  const a=await service.aiInsights(owner,{},{generate,now:day1});
  assert.equal(n,1);assert.deepEqual(a.cards,[{title:'A',body:'one',route:'#budgets'},{title:'B',body:'two'}]);assert.equal(a.canRefresh,true);
  await service.aiInsights(owner,{},{generate,now:day1});assert.equal(n,1);
  const r=await service.aiInsights(owner,{refresh:true},{generate,now:day1});assert.equal(n,2);assert.equal(r.canRefresh,false);
  await service.aiInsights(owner,{refresh:true},{generate,now:day1});assert.equal(n,2);
  await service.aiInsights(other,{},{generate,now:day1});assert.equal(n,3); // owner-scoped cache
  await service.aiInsights(owner,{},{generate,now:day2});assert.equal(n,4);
});
test('insight cards: invalid output rejected, failure cools down, switch off drops the cache',async()=>{
  (service.clearAiCards(),gen.clearAiFeatureUse());let n=0;const t=new Date('2026-12-04T09:00:00Z');
  const bad=async(...a)=>{n++;return good({cards:[{title:'only one',body:'x',route:'none'}]})(...a);};
  await assert.rejects(service.aiInsights(owner,{},{generate:bad,now:()=>t}),{status:502});
  await assert.rejects(service.aiInsights(owner,{},{generate:bad,now:()=>t}),{status:502});assert.equal(n,1); // cooldown: no repeat spend
  (service.clearAiCards(),gen.clearAiFeatureUse());n=0;
  const ok=async(...a)=>{n++;return good(cards)(...a);};
  await service.aiInsights(owner,{},{generate:ok,now:()=>t});
  gateError=new HttpError(403,'Automatic AI is off');
  await assert.rejects(service.aiInsights(owner,{},{generate:ok,now:()=>t}),{status:403});
  gateError=null;await service.aiInsights(owner,{},{generate:ok,now:()=>t});assert.equal(n,2); // cache was dropped while off
});
test('route whitelist is app hashes only',()=>{
  const {AI_ROUTES,isAiRoute}=loadTs('lib/ai/routes.ts');
  assert.ok(AI_ROUTES.every(r=>/^#[a-z]+$/.test(r)));assert.ok(isAiRoute('#aisettings'));
  for(const bad of ['dashboard','#evil','javascript:alert(1)','//evil.example',undefined])assert.equal(isAiRoute(bad),false);
});
test('provider overload is reported as busy without provider text',async()=>{
  const busy=Object.assign(new Error('provider says: high demand detail'),{statusCode:503});
  await assert.rejects(gen.generateJson('00000000-0000-4000-8000-000000000001','ask','s',{},{safeParse:v=>({success:true,data:v})},{maxOutputTokens:10},{reserve:async()=>async()=>{},call:async()=>{throw busy;}}),e=>e.status===503&&/busy/.test(e.message)&&!/high demand detail/.test(e.message));
});
test('automatic features have daily sub-caps; Ask is not capped; lease-busy 429 does not start the insights cooldown',async()=>{
  gen.clearAiFeatureUse();const o='22222222-2222-4222-8222-222222222222',day=()=>new Date('2026-12-04T09:00:00Z');
  const sch=(await import('zod')).z.object({a:(await import('zod')).z.string()});
  const go=(feature,reserve=async()=>async()=>{})=>gen.generateJson(o,feature,'s',{},sch,{maxOutputTokens:10},{reserve,call:async()=>({a:'x'}),now:day});
  for(let i=0;i<3;i++)await go('insights');
  await assert.rejects(go('insights'),{status:429});
  for(let i=0;i<4;i++)await go('statement');
  await assert.rejects(go('statement'),{status:429});
  for(let i=0;i<5;i++)await go('ask'); // not capped here (shared DB cap applies separately)
  // a refused reservation does not count against the sub-cap
  gen.clearAiFeatureUse();
  for(let i=0;i<5;i++)await assert.rejects(go('insights',async()=>{throw new HttpError(429,'busy');}),{status:429});
  await go('insights');
  // cooldown only for 502/503
  service.clearAiCards();let n=0;const t=new Date('2026-12-04T09:00:00Z');
  const busy=async()=>{n++;throw new HttpError(429,'AI request already running');};
  await assert.rejects(service.aiInsights(owner,{},{generate:busy,now:()=>t}),{status:429});
  await assert.rejects(service.aiInsights(owner,{},{generate:busy,now:()=>t}),{status:429});assert.equal(n,2);
});
