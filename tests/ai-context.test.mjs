import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helpers/load-ts.mjs';
const calls=[];
const ctx=loadTs('lib/server/ai/context.ts',{
  '../db':{forOwner:async(owner,work)=>{calls.push(['forOwner',owner]);return work({query:async()=>({rows:[]})});}},
  '../accounts':{readAccountsWithin:async(c,owner)=>{calls.push(['accounts',owner]);return accounts;}},
  '../ledger-storage':{loadLedger:async(c,owner)=>{calls.push(['ledger',owner]);return {version:1,transactions:txs};}},
  '../planner-storage':{loadPlanner:async(c,owner)=>{calls.push(['planner',owner]);return {version:1,events:[],selectedAccounts:[]};}},
  '../budget-storage':{loadBudgets:async(c,owner)=>{calls.push(['budgets',owner]);return {version:1,budgets:[],duration:'Monthly',start:'2026-12-01'};}},
  '../tags':{loadTags:async(c,owner)=>{calls.push(['tags',owner]);return {version:1,tags:[],rules:[{secret:'RULE-SECRET'}]};}},
  '../preference-storage':{loadPreferences:async(c,owner)=>{calls.push(['prefs',owner]);return {version:1,data:{feedback:'PRIVATE-FEEDBACK-DRAFT'}};}},
  './generate':{AI_PAYLOAD_CAP_BYTES:32000},
});
const accounts=[{id:'ACCT-ID-1',name:'Main',provider:'Synthetic Bank',kind:'current',version:1,balanceMinor:'123456',signedMinor:'123456',currency:'GBP',payload:'LEAK',encrypted:'LEAK'}];
const txs=Array.from({length:400},(_,i)=>({id:'t'+String(i).padStart(4,'0'),name:'Shop '+i+' '+'x'.repeat(200),date:'2026-12-'+String(1+(i%3)).padStart(2,'0'),amountMinor:String(-(100+i)),account:'ACCT-ID-1',tagId:'tag-2',notes:'PRIVATE-NOTE',affectsBalance:true}));
const now=new Date('2026-12-04T10:00:00Z');
const input={accounts,transactions:txs,events:[{id:'e1',name:'Rent',amountMinor:'-50000',date:'2026-12-10',account:'ACCT-ID-1',paid:false}],budgets:{budgets:[],duration:'Monthly',start:'2026-12-01'},customTags:[],payday:null};
test('bounded to the byte cap and deterministic',()=>{
  const a=ctx.composeContext(input,now,6000),b=ctx.composeContext(input,now,6000);
  assert.ok(Buffer.byteLength(JSON.stringify(a))<=6000);
  assert.deepEqual(a,b);
  assert.ok(a.recentTransactions.length>0&&a.recentTransactions.length<200);
  const sorted=[...a.recentTransactions].sort((x,y)=>y.date.localeCompare(x.date));
  assert.deepEqual(a.recentTransactions.map(t=>t.date),sorted.map(t=>t.date));
  const full=ctx.composeContext(input,now);
  assert.deepEqual(full.recentTransactions.slice(0,a.recentTransactions.length),a.recentTransactions);
  assert.ok(Buffer.byteLength(JSON.stringify(full))<=32000);
});
test('whitelisted fields only: no secrets, notes, ids or rules',()=>{
  const text=JSON.stringify(ctx.composeContext(input,now));
  for(const leak of ['LEAK','PRIVATE-NOTE','RULE-SECRET','PRIVATE-FEEDBACK','ACCT-ID-1','sortCode','accountNumber'])assert.equal(text.includes(leak),false,leak);
  assert.match(text,/£1,234\.56/);
});
test('loads only the given owner\'s records',async()=>{
  calls.length=0;const owner='22222222-2222-4222-8222-222222222222';
  await ctx.buildAiContext(owner,now);
  assert.ok(calls.length>=7);
  for(const c of calls)assert.equal(c[1]??c.at(-1),owner,JSON.stringify(c));
});
test('Ask payload with a 500-char question and all routes stays under the cap',()=>{
  const big=Array.from({length:1000},(_,i)=>({...txs[0],id:'b'+i,date:'2026-12-0'+(1+(i%3)),name:'é'.repeat(80)+i}));
  const context=ctx.composeContext({...input,transactions:big},now);
  const routes=Array.from({length:16},(_,i)=>'#route'+i);
  const payload={question:'q'.repeat(500),screen:'#dashboard',allowedRoutes:routes,context};
  assert.ok(Buffer.byteLength(JSON.stringify(payload),'utf8')<=32000);
});
